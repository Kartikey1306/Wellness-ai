/**
 * Emotion log and mood target — all data in localStorage only.
 * Used for weekly/monthly graphs and mood target in the face panel.
 */

const STORAGE_KEY = "wellness-emotion-log"
const MOOD_TARGET_KEY = "wellness-mood-target"
const MAX_ENTRIES = 2000
const MS_PER_DAY = 86400000

export type EmotionEntry = { ts: number; emotion: string; confidence: number }

function positiveScore(emotion: string): number {
  const e = emotion.toLowerCase()
  // Strong positive
  if (e.includes("broad smile") || e.includes("excited") || e.includes("lit up")) return 1.0
  if (e.includes("happy") || e.includes("content") || e.includes("hopeful") || e.includes("peaceful") || e.includes("at ease") || e.includes("warm") || e.includes("engaged")) return 0.85
  // Mild positive
  if (e.includes("slight smile") || e.includes("pleasant") || e.includes("bittersweet") || e.includes("relaxed") || e.includes("curious") || e.includes("bright")) return 0.5
  // Neutral / mixed
  if (e.includes("generally relaxed") || e.includes("calm") || e.includes("neutral") || e.includes("contemplative") || e.includes("reflective") || e.includes("blank")) return 0.1
  // Mild negative
  if (e.includes("eyes downcast") || e.includes("slightly worried") || e.includes("mildly anxious") || e.includes("slightly on edge") || e.includes("furrowed") || e.includes("mild irritation") || e.includes("unimpressed") || e.includes("tense or clenched") || e.includes("uneasy") || e.includes("low mood")) return -0.4
  // Moderate negative
  if (e.includes("sad or down") || e.includes("clearly anxious") || e.includes("frustrated") || e.includes("tired") || e.includes("drained") || e.includes("worried") || e.includes("stressed") || e.includes("irritated") || e.includes("low")) return -0.65
  // Strong negative
  if (e.includes("visibly sad") || e.includes("fearful") || e.includes("angry") || e.includes("distressed") || e.includes("overwhelmed") || e.includes("repulsed") || e.includes("shocked") || e.includes("startled") || e.includes("anxious and low") || e.includes("down")) return -0.85
  return 0
}

export function getEmotionLog(): EmotionEntry[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw) as EmotionEntry[]
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

/** Emotions recorded since a given timestamp (e.g. current session). */
export function getSessionEmotions(sinceTs: number): EmotionEntry[] {
  return getEmotionLog().filter((e) => e.ts >= sinceTs)
}

/** Session mood summary: counts by short label (happy, sad, calm, etc.) for graph. */
export function getSessionMoodSummary(sinceTs: number): { label: string; count: number; score: number }[] {
  const entries = getSessionEmotions(sinceTs)
  const byLabel: Record<string, { count: number; score: number }> = {}
  for (const e of entries) {
    const label = positiveScore(e.emotion) > 0 ? "positive" : positiveScore(e.emotion) < 0 ? "negative" : "neutral"
    if (!byLabel[label]) byLabel[label] = { count: 0, score: 0 }
    byLabel[label].count++
    byLabel[label].score += positiveScore(e.emotion)
  }
  return ["positive", "neutral", "negative"].map((label) => ({
    label: label.charAt(0).toUpperCase() + label.slice(1),
    count: byLabel[label]?.count ?? 0,
    score: byLabel[label]?.score ?? 0,
  }))
}

export function appendEmotion(emotion: string, confidence: number): void {
  if (typeof window === "undefined") return
  try {
    const log = getEmotionLog()
    log.push({ ts: Date.now(), emotion, confidence })
    const cut = log.length > MAX_ENTRIES ? log.slice(-MAX_ENTRIES) : log
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cut))
  } catch {
    /* ignore */
  }
}

export type DaySummary = { dateKey: string; label: string; score: number; count: number }

export function getWeeklySummary(): DaySummary[] {
  const log = getEmotionLog()
  const now = Date.now()
  const out: DaySummary[] = []
  for (let i = 6; i >= 0; i--) {
    const dayStart = new Date(now - i * MS_PER_DAY)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = dayStart.getTime() + MS_PER_DAY
    const dayEntries = log.filter((e) => e.ts >= dayStart.getTime() && e.ts < dayEnd)
    const score = dayEntries.length ? dayEntries.reduce((s, e) => s + positiveScore(e.emotion), 0) / dayEntries.length : 0
    out.push({
      dateKey: dayStart.toISOString().slice(0, 10),
      label: i === 0 ? "Today" : i === 1 ? "Yesterday" : dayStart.toLocaleDateString("en-US", { weekday: "short" }),
      score,
      count: dayEntries.length,
    })
  }
  return out
}

export function getWeeklyTrend(): "improving" | "declining" | "stable" {
  const days = getWeeklySummary()
  const withData = days.filter((d) => d.count > 0)
  if (withData.length < 2) return "stable"
  const mid = Math.floor(withData.length / 2)
  const firstHalf = withData.slice(0, mid).reduce((s, d) => s + d.score * d.count, 0) / Math.max(1, withData.slice(0, mid).reduce((s, d) => s + d.count, 0))
  const secondHalf = withData.slice(mid).reduce((s, d) => s + d.score * d.count, 0) / Math.max(1, withData.slice(mid).reduce((s, d) => s + d.count, 0))
  const diff = secondHalf - firstHalf
  if (diff > 0.2) return "improving"
  if (diff < -0.2) return "declining"
  return "stable"
}

export function getMonthlyMoodTarget(): { monthId: string; target: string } | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(MOOD_TARGET_KEY)
    if (!raw) return null
    const obj = JSON.parse(raw) as { monthId: string; target: string }
    const thisMonth = new Date().toISOString().slice(0, 7)
    if (obj.monthId !== thisMonth) return null
    return obj.target ? obj : null
  } catch {
    return null
  }
}

export function setMonthlyMoodTarget(target: string): void {
  if (typeof window === "undefined") return
  try {
    const monthId = new Date().toISOString().slice(0, 7)
    localStorage.setItem(MOOD_TARGET_KEY, JSON.stringify({ monthId, target: target.trim() }))
  } catch {
    /* ignore */
  }
}

export function getMonthlyTargetProgress(): { target: string; matchDays: number; totalDays: number } | null {
  const current = getMonthlyMoodTarget()
  if (!current?.target) return null
  const log = getEmotionLog()
  const now = Date.now()
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const startTs = monthStart.getTime()
  const targetLower = current.target.toLowerCase()
  let matchDays = 0
  const seenDays = new Set<string>()
  for (const e of log) {
    if (e.ts < startTs || e.ts > now) continue
    const dayKey = new Date(e.ts).toISOString().slice(0, 10)
    if (seenDays.has(dayKey)) continue
    seenDays.add(dayKey)
    const emotionLower = e.emotion.toLowerCase()
    if (emotionLower.includes(targetLower) || targetLower.includes(emotionLower) || (targetLower === "calm" && positiveScore(e.emotion) >= 0.5) || (targetLower === "positive" && positiveScore(e.emotion) > 0)) {
      matchDays++
    }
  }
  const totalDays = Math.min(31, Math.ceil((now - startTs) / MS_PER_DAY))
  return { target: current.target, matchDays, totalDays: Math.max(1, totalDays) }
}
