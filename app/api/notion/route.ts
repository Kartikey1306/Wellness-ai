import { NextRequest, NextResponse } from "next/server"

const NOTION_API = "https://api.notion.com/v1"

type NotionTask = {
  id: string
  title: string
  done: boolean
  createdAt: string
  completedAt: string | null
}

function getTitleProp(properties: Record<string, unknown>): string {
  const name = (properties.Name as { title?: { plain_text?: string }[] })?.title?.[0]?.plain_text
  if (name) return name
  const task = (properties.Task as { title?: { plain_text?: string }[] })?.title?.[0]?.plain_text
  if (task) return task
  const firstTitle = Object.values(properties).find(
    (p): p is { type: string; title?: { plain_text?: string }[] } =>
      typeof p === "object" && p !== null && "title" in p && Array.isArray((p as { title?: unknown }).title)
  )
  return firstTitle?.title?.[0]?.plain_text ?? "Untitled"
}

function getDoneProp(properties: Record<string, unknown>): boolean {
  const done = (properties.Done as { checkbox?: boolean })?.checkbox
  if (typeof done === "boolean") return done
  const status = (properties.Status as { status?: { name?: string }; select?: { name?: string } })?.status?.name
    ?? (properties.Status as { select?: { name?: string } })?.select?.name
  if (status) return /done|yes|complete|checked/i.test(status)
  const firstCheckbox = Object.values(properties).find(
    (p): p is { type: string; checkbox?: boolean } =>
      typeof p === "object" && p !== null && "checkbox" in p && typeof (p as { checkbox?: unknown }).checkbox === "boolean"
  )
  return firstCheckbox?.checkbox ?? false
}

function getDateProp(properties: Record<string, unknown>, key: string): string | null {
  const d = (properties[key] as { date?: { start?: string } })?.date?.start
  return d ?? null
}

// Fetch database schema — returns property name→type map
async function fetchSchema(
  databaseId: string,
  headers: Record<string, string>
): Promise<Record<string, { type: string }> | null> {
  try {
    const res = await fetch(`${NOTION_API}/databases/${databaseId}`, { headers })
    if (!res.ok) return null
    const db = await res.json() as { properties?: Record<string, { type: string }> }
    return db.properties ?? null
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const token = typeof body.token === "string" ? body.token.trim() : ""
    const databaseId = typeof body.databaseId === "string" ? body.databaseId.trim().replace(/-/g, "") : ""
    const action = body.action as string

    if (!token || !databaseId) {
      return NextResponse.json({ error: "token and databaseId required" }, { status: 400 })
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "Notion-Version": "2022-06-28",
    }

    // ── LIST ──────────────────────────────────────────────────────────────────
    if (action === "list") {
      const res = await fetch(`${NOTION_API}/databases/${databaseId}/query`, {
        method: "POST",
        headers,
        body: JSON.stringify({ page_size: 100, sorts: [{ timestamp: "created_time", direction: "descending" }] }),
      })
      if (!res.ok) {
        const err = await res.text()
        return NextResponse.json({ error: "notion_query_failed", detail: err }, { status: 502 })
      }
      const data = (await res.json()) as { results?: { id: string; created_time: string; properties: Record<string, unknown> }[] }
      const tasks: NotionTask[] = (data.results ?? []).map((p) => ({
        id: p.id,
        title: getTitleProp(p.properties),
        done: getDoneProp(p.properties),
        createdAt: p.created_time,
        completedAt: getDateProp(p.properties, "Completed at") ?? getDateProp(p.properties, "Completed") ?? null,
      }))
      return NextResponse.json({ tasks })
    }

    // ── CREATE ────────────────────────────────────────────────────────────────
    if (action === "create") {
      const title = typeof body.title === "string" ? body.title.trim() : ""
      if (!title) return NextResponse.json({ error: "title required" }, { status: 400 })

      // Auto-detect the title property name from the database schema
      const schema = await fetchSchema(databaseId, headers)
      let titlePropName = "Name"
      if (schema) {
        const found = Object.entries(schema).find(([, v]) => v.type === "title")
        if (found) titlePropName = found[0]
      }

      // Build properties — title + find a "done" checkbox if it exists
      const createProps: Record<string, unknown> = {
        [titlePropName]: { title: [{ text: { content: title } }] },
      }
      if (schema) {
        const checkboxEntry = Object.entries(schema).find(([, v]) => v.type === "checkbox")
        if (checkboxEntry) createProps[checkboxEntry[0]] = { checkbox: false }
        // If database has a status property, set it to the first "not started" option
        const statusEntry = Object.entries(schema).find(([, v]) => v.type === "status")
        if (statusEntry) createProps[statusEntry[0]] = { status: { name: "Not started" } }
      }

      const res = await fetch(`${NOTION_API}/pages`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          parent: { database_id: databaseId },
          properties: createProps,
        }),
      })
      if (!res.ok) {
        const err = await res.text()
        return NextResponse.json({ error: "notion_create_failed", detail: err }, { status: 502 })
      }
      const page = (await res.json()) as { id: string; created_time: string; properties: Record<string, unknown> }
      const task: NotionTask = {
        id: page.id,
        title: getTitleProp(page.properties),
        done: false,
        createdAt: page.created_time,
        completedAt: null,
      }
      return NextResponse.json({ task })
    }

    // ── UPDATE ────────────────────────────────────────────────────────────────
    if (action === "update") {
      const pageId = typeof body.pageId === "string" ? body.pageId.trim().replace(/-/g, "") : ""
      const done = body.done === true
      if (!pageId) return NextResponse.json({ error: "pageId required" }, { status: 400 })

      // Fetch the page first to know which properties actually exist
      const pageRes = await fetch(`${NOTION_API}/pages/${pageId}`, { headers })
      const updateProps: Record<string, unknown> = {}

      if (pageRes.ok) {
        const pageData = await pageRes.json() as { properties: Record<string, { type: string }> }
        const props = pageData.properties

        // Find checkbox property (Done, Completed, etc.)
        const checkboxEntry = Object.entries(props).find(([, v]) => v.type === "checkbox")
        if (checkboxEntry) updateProps[checkboxEntry[0]] = { checkbox: done }

        // Find status property (Notion's native status type)
        const statusEntry = Object.entries(props).find(([, v]) => v.type === "status")
        if (statusEntry) updateProps[statusEntry[0]] = { status: { name: done ? "Done" : "Not started" } }

        // Find select property named "Status" as fallback
        if (!checkboxEntry && !statusEntry) {
          const selectEntry = Object.entries(props).find(([key, v]) => v.type === "select" && /status/i.test(key))
          if (selectEntry) updateProps[selectEntry[0]] = { select: { name: done ? "Done" : "To Do" } }
        }
      } else {
        // Fallback: just try Done checkbox
        updateProps.Done = { checkbox: done }
      }

      const res = await fetch(`${NOTION_API}/pages/${pageId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ properties: updateProps }),
      })
      if (!res.ok) {
        const err = await res.text()
        return NextResponse.json({ error: "notion_update_failed", detail: err }, { status: 502 })
      }
      const page = (await res.json()) as { id: string; created_time: string; properties: Record<string, unknown> }
      const task: NotionTask = {
        id: page.id,
        title: getTitleProp(page.properties),
        done: getDoneProp(page.properties),
        createdAt: page.created_time,
        completedAt: getDateProp(page.properties, "Completed at") ?? getDateProp(page.properties, "Completed") ?? null,
      }
      return NextResponse.json({ task })
    }

    // ── DELETE (archive) ──────────────────────────────────────────────────────
    if (action === "delete") {
      const pageId = typeof body.pageId === "string" ? body.pageId.trim().replace(/-/g, "") : ""
      if (!pageId) return NextResponse.json({ error: "pageId required" }, { status: 400 })
      const res = await fetch(`${NOTION_API}/pages/${pageId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ archived: true }),
      })
      if (!res.ok) {
        const err = await res.text()
        return NextResponse.json({ error: "notion_delete_failed", detail: err }, { status: 502 })
      }
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: "invalid action" }, { status: 400 })
  } catch (e) {
    console.error(e)
    return NextResponse.json({ error: "notion_error" }, { status: 500 })
  }
}
