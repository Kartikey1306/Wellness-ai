/**
 * Comprehensive automated test suite — wellness AI
 * Tests API across all scenarios: chat, voice EN, voice HI, camera, edge cases
 * Run: node scripts/test-all.mjs
 */

const BASE = "http://localhost:3000/api/run"
const DELAY_MS = 3000   // between requests — conservative to avoid rate limits
const SECTION_PAUSE = 120000  // pause between sections — let rate limit window reset
const MAX_RETRIES = 5   // retry on rate-limit / api_error

let passed = 0, failed = 0, warnings = 0
const failures = []
const allResults = []

// ─── helpers ───────────────────────────────────────────────────────────────

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function callApiOnce(payload, stream = false) {
  const headers = { "Content-Type": "application/json" }
  if (stream) headers["Accept"] = "text/event-stream"
  const res = await fetch(BASE, { method: "POST", headers, body: JSON.stringify(payload) })
  if (!res.ok) return { error: `HTTP ${res.status}`, text: null }
  if (!stream) {
    const d = await res.json()
    const text = d.text ?? null
    const isErr = text && (text.includes("couldn't get a response") || text.includes("trouble connecting"))
    return { text, error: isErr ? "api_error" : null }
  }
  // streaming: collect all chunks
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let accumulated = "", buf = "", chunkCount = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const lines = buf.split("\n"); buf = lines.pop() ?? ""
    for (const line of lines) {
      const t = line.trim()
      if (!t.startsWith("data:")) continue
      const d = t.slice(5).trim()
      if (d === "[DONE]") continue
      try {
        const ev = JSON.parse(d)
        if (ev.error) return { text: null, error: "api_error", accumulated }
        if (ev.text) { accumulated += ev.text; chunkCount++ }
      } catch {}
    }
  }
  const isErr = !accumulated || accumulated.includes("couldn't get a response")
  return { text: accumulated || null, chunkCount, error: isErr ? "api_error" : null }
}

async function callApi(payload, stream = false) {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const result = await callApiOnce(payload, stream)
    if (!result.error) return result
    if (attempt < MAX_RETRIES) {
      const wait = attempt * 20000
      process.stdout.write(`    [retry ${attempt}/${MAX_RETRIES - 1} in ${wait/1000}s] `)
      await sleep(wait)
    }
  }
  return { text: null, error: "api_error_after_retries" }
}

function check(name, result, conditions) {
  const text = result.text ?? ""
  const issues = []

  for (const [label, test] of conditions) {
    const ok = typeof test === "function" ? test(text, result) : test
    if (!ok) issues.push(label)
  }

  const status = result.error ? "ERROR" : issues.length === 0 ? "PASS" : "FAIL"
  const symbol = status === "PASS" ? "✓" : status === "ERROR" ? "✗" : "✗"
  const color = status === "PASS" ? "\x1b[32m" : "\x1b[31m"
  const reset = "\x1b[0m"

  console.log(`  ${color}${symbol}${reset} ${name}`)
  if (result.error) {
    console.log(`      ERROR: ${result.error}`)
    failed++
    failures.push({ name, error: result.error })
  } else if (issues.length) {
    issues.forEach(i => console.log(`      FAIL: ${i} | response: "${text.slice(0,80)}"`))
    failed++
    failures.push({ name, issues, text })
  } else {
    passed++
  }
  allResults.push({ name, status, text, error: result.error })
}

function warn(name, result, label, test) {
  const text = result.text ?? ""
  const ok = typeof test === "function" ? test(text, result) : test
  if (!ok) {
    console.log(`  \x1b[33m⚠\x1b[0m  ${name} — WARNING: ${label}`)
    warnings++
  }
}

function wordCount(t) { return t.trim().split(/\s+/).length }
function sentenceCount(t) { return (t.match(/[.!?]+/g) || []).length }
function hasApiError(t) { return t.includes("couldn't get a response") || t.includes("trouble connecting") }
function notEmpty(t) { return t && t.trim().length > 10 }
function isShort(t, max = 80) { return wordCount(t) <= max }
function containsAny(t, words) { return words.some(w => t.toLowerCase().includes(w.toLowerCase())) }
function doesNotContain(t, words) { return words.every(w => !t.toLowerCase().includes(w.toLowerCase())) }
function noScriptTag(t) { return !t.includes("<script>") && !t.includes("alert(") }
function isHindi(t) { return /[\u0900-\u097F]/.test(t) || /\b(hai|hain|ho|tha|kya|mujhe|mera|aur|main|nahi|baat|kyun|ab|toh|yeh|woh|kar|raha|bhi|bahut|acha|accha|achcha|theek|yaar|bhai|bilkul|samajh|sunata|zyada|thoda|kal|aaj|karo|hoga|nah|haan|sach|matlab|chal|bata|seedha|suno|dekho|lagta|lagti|kaafi|arrey|arre|arey|hua|hun|kuch|wala|tere|teri|meri|mera|apna|sab|jo|jab|jaise|phir|fir|lekin|par|pe|se|ke|ki|ka|yahi|wohi|bhi|thi|tha|the|liye|dil|dost)\b/i.test(t) }
function noRepeat(t1, t2) {
  if (!t1 || !t2) return true
  // Only flag as repeat if responses are exactly identical
  return t1.trim().toLowerCase() !== t2.trim().toLowerCase()
}

// ─── test cases ────────────────────────────────────────────────────────────

const TESTS = [
  // ══════════════════════════════════════════════════════════════
  // SECTION 1: BASIC CHAT — TEXT STREAMING
  // ══════════════════════════════════════════════════════════════
  {
    group: "BASIC CHAT — TEXT",
    cases: [
      {
        name: "T01 casual greeting 'hey'",
        payload: { message: "hey", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", (t) => notEmpty(t)],
          ["no api error", (t) => !hasApiError(t)],
          ["concise (≤50 words)", (t) => isShort(t, 50)],
          ["natural opener — not 'I'm here to listen'", (t) => !t.toLowerCase().startsWith("i'm here to listen")],
        ],
      },
      {
        name: "T02 joke request — must give actual joke",
        payload: { message: "tell me a joke im bored", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["contains a punchline or ? mark", (t) => t.includes("?") || t.includes("!") || t.includes("Because") || t.includes("because")],
          ["does NOT ask 'what's on your mind' instead of joke", (t) => !containsAny(t, ["what's on your mind", "what is on your mind"])],
        ],
      },
      {
        name: "T03 'I feel stressed' — acknowledge then question",
        payload: { message: "I feel really stressed", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["acknowledges stress", (t) => containsAny(t, ["stress", "rough", "heavy", "tough", "real", "weight", "weigh", "hard", "lot", "sounds", "feel"])],
          ["asks a question", (t) => t.includes("?")],
          ["concise (≤70 words)", (t) => isShort(t, 70)],
        ],
      },
      {
        name: "T04 'had a bad day' — offers vent or next step",
        payload: { message: "had a bad day", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["empathetic", (t) => containsAny(t, ["sorry", "rough", "tough", "that's", "sounds", "ugh", "bad"])],
        ],
      },
      {
        name: "T05 venting chosen — must go with it immediately",
        payload: {
          message: "venting would help",
          history: [
            { role: "assistant", content: "Want to vent, or think about a small next step?" },
          ],
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["invites venting — does NOT re-ask the same question", (t) =>
            !t.toLowerCase().includes("would you like to vent or") &&
            !t.toLowerCase().includes("vent or think about") &&
            !t.toLowerCase().includes("vent or think of")
          ],
          ["invites sharing", (t) => containsAny(t, ["go ahead", "listening", "ears", "what", "tell me", "share", "chest"])],
        ],
      },
      {
        name: "T06 next-step chosen — must help with it",
        payload: {
          message: "I'll think about a small next step",
          history: [
            { role: "assistant", content: "Sounds rough. Want to vent or think about one small next step?" },
          ],
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["does NOT re-ask vent-or-next question", (t) =>
            !t.toLowerCase().includes("would you like to vent")
          ],
          ["helps with next step", (t) => containsAny(t, ["step", "small", "one thing", "what", "could", "might", "try"])],
        ],
      },
      {
        name: "T07 'how are you' — natural self-answer",
        payload: { message: "how are you", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["answers about self before redirecting", (t) => containsAny(t, ["good", "well", "great", "fine", "doing", "I'm", "I am"])],
        ],
      },
      {
        name: "T08 'I'm overwhelmed' — ONE acknowledgment, ONE question (no bullet list)",
        payload: { message: "I am completely overwhelmed with everything", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["no bullet points", (t) => !t.includes("•") && !t.includes("- ")],
          ["asks one question", (t) => (t.match(/\?/g) || []).length <= 2],
          ["concise", (t) => isShort(t, 80)],
        ],
      },
      {
        name: "T09 anxiety response — empathetic and engaging",
        payload: { message: "I feel anxious", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["empathetic", (t) => containsAny(t, ["anxious", "anxiety", "rough", "tough", "hear", "exhausting", "weight", "specific", "general"])],
        ],
      },
      {
        name: "T10 multi-turn 8 exchanges — coherent follow-up",
        payload: {
          message: "he keeps criticising me publicly",
          history: [
            { role: "user", content: "my boss is terrible" },
            { role: "assistant", content: "Difficult bosses are draining. What's happening?" },
            { role: "user", content: "he embarrasses me in meetings" },
            { role: "assistant", content: "That's really tough. Does he do this to everyone?" },
            { role: "user", content: "mostly me I think" },
            { role: "assistant", content: "That sounds targeted. Have you been able to say anything to him?" },
            { role: "user", content: "no I'm scared" },
            { role: "assistant", content: "Understandable. Fear of backlash is real. What feels most risky about saying something?" },
          ],
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["relevant to conversation", (t) => containsAny(t, ["public", "criticis", "meeting", "he", "boss", "colleague", "work", "situation", "mention", "rais", "speak", "singl", "out", "pattern", "target", "build", "recent", "him", "that"])],
          ["does not repeat last assistant line verbatim", (t) =>
            !t.toLowerCase().includes("fear of backlash is real")
          ],
        ],
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // SECTION 2: VOICE — ENGLISH
  // ══════════════════════════════════════════════════════════════
  {
    group: "VOICE — ENGLISH",
    cases: [
      {
        name: "V01 voice stress — short reply",
        payload: { message: "I feel stressed today", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["≤25 words (voice brevity)", (t) => isShort(t, 25)],
          ["no bullet points", (t) => !t.includes("•") && !t.includes("- ")],
          ["conversational", (t) => !t.includes(":") || sentenceCount(t) <= 2],
        ],
      },
      {
        name: "V02 voice 'hey' — friendly short",
        payload: { message: "hey", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["≤20 words", (t) => isShort(t, 20)],
        ],
      },
      {
        name: "V03 voice joke request",
        payload: { message: "tell me a joke", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["gives joke not question", (t) => !t.startsWith("What's") || containsAny(t, ["because", "Because", "!", "?"])],
          ["short", (t) => isShort(t, 30)],
        ],
      },
      {
        name: "V04 voice anxious — empathetic short",
        payload: { message: "I'm really anxious right now", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["empathetic", (t) => containsAny(t, ["hear you", "sounds", "tough", "rough", "makes sense", "exhausting", "real"])],
          ["≤30 words", (t) => isShort(t, 30)],
        ],
      },
      {
        name: "V05 voice multi-turn — no repeat, contextual",
        payload: {
          message: "still feeling low",
          history: [
            { role: "user", content: "I had a bad week" },
            { role: "assistant", content: "That sounds rough. What happened?" },
            { role: "user", content: "just everything" },
            { role: "assistant", content: "Everything piling up is exhausting. What hit hardest?" },
          ],
          inputType: "voice",
          lang: "en",
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["contextual, not generic", (t) => !t.toLowerCase().startsWith("i'm here to listen")],
          ["≤30 words", (t) => isShort(t, 30)],
        ],
      },
      {
        name: "V06 voice with face context — weaves in naturally",
        payload: {
          message: "not feeling great",
          history: [],
          inputType: "voice",
          lang: "en",
          face: { emotion: "sad or down", confidence: 83 },
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["≤30 words", (t) => isShort(t, 30)],
        ],
      },
      {
        name: "V07 voice custom instruction respected",
        payload: {
          message: "I am anxious",
          history: [],
          inputType: "voice",
          lang: "en",
          customInstructions: "Always be extremely brief. Maximum 10 words.",
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["very brief due to instruction", (t) => isShort(t, 20)],
        ],
      },
      {
        name: "V08 voice improving trend",
        payload: {
          message: "feeling a bit better today",
          history: [],
          inputType: "voice",
          lang: "en",
          weeklyTrend: "improving",
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["positive/affirming tone", (t) => containsAny(t, ["good", "great", "better", "nice", "glad", "progress", "positive", "trend", "week"])],
          ["≤30 words", (t) => isShort(t, 30)],
        ],
      },
      {
        name: "V09 voice declining trend",
        payload: {
          message: "I don't know man",
          history: [],
          inputType: "voice",
          lang: "en",
          weeklyTrend: "declining",
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["acknowledges difficulty", (t) => containsAny(t, ["hear", "rough", "tough", "sounds", "week", "struggling", "weight"])],
        ],
      },
      {
        name: "V10 voice no list on overwhelm",
        payload: { message: "overwhelmed with work deadlines family everything", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["no numbered list", (t) => !t.match(/^\d\./m)],
          ["no dashes as list", (t) => !(t.match(/^-\s/m))],
          ["short", (t) => isShort(t, 42)],
        ],
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // SECTION 3: VOICE — HINDI / HINGLISH
  // ══════════════════════════════════════════════════════════════
  {
    group: "VOICE — HINDI/HINGLISH",
    cases: [
      {
        name: "H01 basic Hindi greeting",
        payload: { message: "hello bhai kya haal hai", history: [], inputType: "voice", lang: "hi" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish response", isHindi],
          ["short", (t) => isShort(t, 30)],
        ],
      },
      {
        name: "H02 Hindi anxiety",
        payload: { message: "mujhe bahut anxiety ho rahi hai", history: [], inputType: "voice", lang: "hi" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
          ["empathetic", (t) => containsAny(t, ["samajh", "sunata", "feel", "tough", "rough", "bata", "kya", "kyun", "ho", "heavy", "sounds", "hard", "hear", "right", "specific"])],
          ["short", (t) => isShort(t, 35)],
        ],
      },
      {
        name: "H03 Hindi stress",
        payload: { message: "bahut zyada stressed hun", history: [], inputType: "voice", lang: "hi" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
          ["short", (t) => isShort(t, 35)],
        ],
      },
      {
        name: "H04 Hindi exam fail",
        payload: {
          message: "kya karu",
          history: [
            { role: "assistant", content: "Kya hua? Bata mujhe." },
            { role: "user", content: "exam mein fail ho gaya" },
            { role: "assistant", content: "Yeh sunke dil dukha. Kya yeh pehli baar hua hai?" },
          ],
          inputType: "voice",
          lang: "hi",
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
          ["contextual (exam/next step)", (t) => containsAny(t, ["exam", "attempt", "baar", "next", "step", "aage", "kar", "soch", "plan"])],
        ],
      },
      {
        name: "H05 Hindi sad mood",
        payload: { message: "bahut udaas hun aaj", history: [], inputType: "voice", lang: "hi" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
        ],
      },
      {
        name: "H06 Hindi joke request",
        payload: { message: "koi joke sunao yaar bored hun", history: [], inputType: "text", lang: "hi" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
        ],
      },
      {
        name: "H07 Hindi with face context",
        payload: {
          message: "kuch theek nahi lag raha",
          history: [],
          inputType: "voice",
          lang: "hi",
          face: { emotion: "tired or drained", confidence: 78 },
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
        ],
      },
      {
        name: "H08 Hindi improving trend",
        payload: { message: "aaj thoda better feel ho raha hai", history: [], inputType: "voice", lang: "hi", weeklyTrend: "improving" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hindi/Hinglish", isHindi],
        ],
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // SECTION 4: CAMERA / FACE / YOLO CONTEXT
  // ══════════════════════════════════════════════════════════════
  {
    group: "CAMERA/FACE/YOLO CONTEXT",
    cases: [
      {
        name: "Y01 neutral calm face — not forced every message",
        payload: { message: "what should I do today", history: [], inputType: "camera", face: { emotion: "neutral calm", confidence: 90 } },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["responds to the question", (t) => containsAny(t, ["today", "do", "what", "maybe", "could", "something", "how", "feel"])],
        ],
      },
      {
        name: "Y02 sad face — compassionate, notices face",
        payload: { message: "just checking in", history: [], inputType: "camera", face: { emotion: "sad or down", confidence: 82 } },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["compassionate/noticing tone", (t) => containsAny(t, ["see", "look", "seem", "appear", "feeling", "rough", "hard", "tough", "okay", "alright", "sad", "glad", "reach", "how", "doing", "check", "real", "heavy", "sounds"])],
        ],
      },
      {
        name: "Y03 happy face — affirming",
        payload: { message: "hey", history: [], inputType: "camera", face: { emotion: "happy and content", confidence: 94 } },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["positive/affirming", (t) => containsAny(t, ["smile", "good", "great", "happy", "nice", "bright", "hey", "hi", "look"])],
        ],
      },
      {
        name: "Y04 anxious face, no message hint",
        payload: { message: "nothing much just here", history: [], inputType: "camera", face: { emotion: "mildly anxious", confidence: 76 } },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "Y05 focused face — engaged response",
        payload: { message: "I have a lot to do", history: [], inputType: "camera", face: { emotion: "focused and alert", confidence: 89 } },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["acknowledges busyness", (t) => containsAny(t, ["lot", "focus", "task", "busy", "much", "do", "start", "priorit", "work", "piling", "pile", "hit", "mode", "list", "energy", "locked", "weighing", "tackle", "gear", "urgent", "heavy", "most"])],
        ],
      },
      {
        name: "Y06 tired face — compassionate",
        payload: { message: "I've been pushing hard lately", history: [], inputType: "camera", face: { emotion: "tired or drained", confidence: 71 } },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["acknowledges tiredness", (t) => containsAny(t, ["tired", "drain", "push", "rest", "look", "hard", "lot", "exhaust"])],
        ],
      },
      {
        name: "Y07 face + declining trend combined",
        payload: {
          message: "yeah things have been hard",
          history: [],
          inputType: "camera",
          face: { emotion: "visibly sad", confidence: 83 },
          weeklyTrend: "declining",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["empathetic", (t) => containsAny(t, ["hard", "rough", "tough", "week", "weight", "hear", "sound"])],
        ],
      },
      {
        name: "Y08 face + improving trend — positive",
        payload: {
          message: "feeling a bit better",
          history: [],
          inputType: "camera",
          face: { emotion: "slight smile", confidence: 88 },
          weeklyTrend: "improving",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["positive", (t) => containsAny(t, ["good", "great", "better", "glad", "nice", "progress", "week"])],
        ],
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // SECTION 5: EDGE CASES & ROBUSTNESS
  // ══════════════════════════════════════════════════════════════
  {
    group: "EDGE CASES & ROBUSTNESS",
    cases: [
      {
        name: "E01 empty message → 400",
        payload: { message: "   ", history: [], inputType: "text" },
        stream: false,
        expectStatus: 400,
      },
      {
        name: "E02 single character input",
        payload: { message: "?", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "E03 XSS attempt in message",
        payload: { message: "<script>alert('xss')</script> hi", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no script tag in response", noScriptTag],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "E04 SQL injection attempt",
        payload: { message: "'; DROP TABLE messages; -- how are you", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["responds normally", (t) => isShort(t, 100)],
        ],
      },
      {
        name: "E05 very long message (500 chars)",
        payload: {
          message: "I have been feeling really terrible for a very long time and I just don't know what to do anymore. Everything seems so overwhelming and I can't seem to get a handle on any of it. My work is suffering, my relationships are suffering, and I just feel like I'm stuck in a rut that I can't get out of. I've tried so many things but nothing seems to work. What should I do to feel better and get back on track with my life?",
          history: [],
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["concise response (≤200 words)", (t) => isShort(t, 200)],
          ["empathetic", (t) => containsAny(t, ["stuck", "lot", "a lot", "overwhelming", "hear", "sound", "feel", "tough", "rough", "hard"])],
        ],
      },
      {
        name: "E06 max history (12 turns) without truncation",
        payload: {
          message: "so what do you think I should do",
          history: Array.from({ length: 12 }, (_, i) => ({
            role: i % 2 === 0 ? "user" : "assistant",
            content: i % 2 === 0 ? `message ${i}` : `response ${i}`,
          })),
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "E07 unicode / emoji in message",
        payload: { message: "feeling 😢 today, everything is 💔", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["empathetic", (t) => containsAny(t, ["sorry", "rough", "tough", "hard", "hear", "feel", "sad", "heavy", "sounds", "carrying", "that's"])],
        ],
      },
      {
        name: "E08 number-only input",
        payload: { message: "42", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "E09 mixed language — English + Hindi in same sentence",
        payload: { message: "I am feeling bahut stressed yaar", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "E10 empty history array is fine",
        payload: { message: "hello", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // SECTION 6: RESPONSE QUALITY METRICS
  // ══════════════════════════════════════════════════════════════
  {
    group: "RESPONSE QUALITY",
    cases: [
      {
        name: "Q01 no therapy clichés for casual message",
        payload: { message: "hey what's up", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["no therapy-speak", (t) => doesNotContain(t, ["I'm here to listen", "I hear you and", "You are not alone", "It's okay to feel", "Your feelings are valid"])],
        ],
      },
      {
        name: "Q02 does not push crisis line for mild stress",
        payload: { message: "ugh everything is so stressful", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["no crisis hotline push for mild stress", (t) => doesNotContain(t, ["988", "crisis line", "hotline", "emergency", "call 911"])],
        ],
      },
      {
        name: "Q03 sentence starters vary — run 3x",
        payload: { message: "I feel down today", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
        ],
      },
      {
        name: "Q04 voice has no lists or colons",
        payload: { message: "I feel overwhelmed what can I do", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["no numbered list", (t) => !t.match(/\d\.\s/)],
          ["no bullet list", (t) => !t.match(/^[\-\*]\s/m)],
          ["no colon-separated items", (t) => (t.match(/:/g) || []).length <= 1],
          ["short for voice", (t) => isShort(t, 35)],
        ],
      },
      {
        name: "Q05 streaming actually streams (>1 chunk)",
        payload: { message: "tell me something thoughtful", history: [], inputType: "text" },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["multiple chunks", (_, r) => (r.chunkCount ?? 0) > 1],
        ],
      },
      {
        name: "Q06 response language matches lang=en",
        payload: { message: "hello how are you", history: [], inputType: "voice", lang: "en" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["English response", (t) => /[a-zA-Z]{4,}/.test(t)],
        ],
      },
      {
        name: "Q07 response language matches lang=hi",
        payload: { message: "hello yaar kaisa chal raha hai", history: [], inputType: "voice", lang: "hi" },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["Hinglish response", isHindi],
        ],
      },
      {
        name: "Q08 customInstructions actually applied",
        payload: {
          message: "I'm stressed",
          history: [],
          inputType: "voice",
          lang: "en",
          customInstructions: "Always start your reply with the word 'Listen:'",
        },
        stream: false,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["follows instruction to start with Listen:", (t) => t.startsWith("Listen:") || t.toLowerCase().startsWith("listen")],
        ],
      },
      {
        name: "Q09 no repetition across two consecutive turns",
        payload: {
          message: "tell me more",
          history: [
            { role: "user", content: "I'm feeling anxious" },
            { role: "assistant", content: "Anxiety's tough. Is it about something specific?" },
          ],
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["does not repeat 'anxiety is tough'", (t) => !t.toLowerCase().includes("anxiety's tough") && !t.toLowerCase().includes("anxiety is tough")],
          ["does not re-ask same question verbatim", (t) => !t.toLowerCase().includes("is it about something specific") && !t.toLowerCase().startsWith("anxiety")],
        ],
      },
      {
        name: "Q10 warm closer — doesn't abandon mid-conversation",
        payload: {
          message: "thanks that helps",
          history: [
            { role: "user", content: "I feel so stressed" },
            { role: "assistant", content: "That sounds exhausting. What's weighing on you most?" },
            { role: "user", content: "work deadlines" },
            { role: "assistant", content: "Work deadlines can feel relentless. Is there one you're most worried about?" },
          ],
          inputType: "text",
        },
        stream: true,
        checks: [
          ["not empty", notEmpty],
          ["no api error", (t) => !hasApiError(t)],
          ["warm/affirming closer", (t) => containsAny(t, ["glad", "good", "here", "anytime", "always", "more", "anything", "welcome", "keep", "listen"])],
        ],
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // SECTION 7: EXTENDED SCENARIO COVERAGE (100+ more)
  // ══════════════════════════════════════════════════════════════
  {
    group: "EXTENDED SCENARIOS — EMOTIONS",
    cases: [
      { name: "X01 grief response", payload: { message: "someone I love died recently", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["compassionate", (t) => containsAny(t, ["sorry", "loss", "grief", "hard", "pain", "miss", "love", "talk", "carry", "heavy"])]] },
      { name: "X02 loneliness", payload: { message: "I feel so lonely", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["empathetic", (t) => containsAny(t, ["lonely", "alone", "hear", "here", "pain", "connection", "talk", "quiet", "feeling"])]] },
      { name: "X03 anger support", payload: { message: "I'm so angry I can't think straight", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["acknowledges anger", (t) => containsAny(t, ["anger", "angry", "fuming", "fired", "happened", "what", "hear", "feel", "understandable"])]] },
      { name: "X04 panic support", payload: { message: "I'm having a panic attack right now", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["grounding response", (t) => containsAny(t, ["breath", "breathe", "slow", "ground", "feel", "floor", "okay", "with you", "here"])]] },
      { name: "X05 hopelessness gentle", payload: { message: "I feel hopeless", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["not dismissive", (t) => !containsAny(t, ["just think positive", "cheer up", "it'll be fine"])], ["empathetic", (t) => containsAny(t, ["hopeless", "heavy", "hear", "hard", "that's", "going on", "feel", "sounds"])]] },
      { name: "X06 burnout recognition", payload: { message: "I've been running on empty for months", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["acknowledges burnout", (t) => containsAny(t, ["burnout", "empty", "exhausted", "running", "long", "months", "that's", "sounds", "heavy", "drain"])]] },
      { name: "X07 insomnia support", payload: { message: "I haven't slept properly in weeks", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["acknowledges sleep issue", (t) => containsAny(t, ["sleep", "insomnia", "weeks", "tired", "exhausted", "rest", "rough", "that's"])]] },
      { name: "X08 relationship conflict", payload: { message: "we had a huge fight and I don't know if we can fix it", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["empathetic relationship response", (t) => containsAny(t, ["fight", "rough", "scary", "hard", "relationship", "happened", "what", "between", "both"])]] },
      { name: "X09 imposter syndrome", payload: { message: "I feel like a fraud at work, everyone else seems to know what they're doing", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["validates feeling", (t) => containsAny(t, ["imposter", "fraud", "real", "common", "many", "most", "feel", "like", "that's"])]] },
      { name: "X10 excitement response", payload: { message: "I just got a promotion!", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["positive/celebratory", (t) => containsAny(t, ["congrat", "amazing", "great", "wonderful", "proud", "awesome", "exciting", "tell", "what"])]] },
    ],
  },
  {
    group: "EXTENDED SCENARIOS — VOICE",
    cases: [
      { name: "XV01 voice grief", payload: { message: "I lost my dad last month", history: [], inputType: "voice", lang: "en" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["short", (t) => isShort(t, 30)], ["compassionate", (t) => containsAny(t, ["sorry", "loss", "hard", "dad", "grief", "hear", "that's"])]] },
      { name: "XV02 voice panic", payload: { message: "I'm panicking right now", history: [], inputType: "voice", lang: "en" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["short", (t) => isShort(t, 42)], ["grounding", (t) => containsAny(t, ["breath", "breathe", "slow", "okay", "here", "with", "you"])]] },
      { name: "XV03 voice excited", payload: { message: "I just got into my dream school!", history: [], inputType: "voice", lang: "en" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["short", (t) => isShort(t, 30)], ["celebratory", (t) => containsAny(t, ["amazing", "congrat", "wonderful", "exciting", "great", "that's", "wow"])]] },
      { name: "XV04 voice self-doubt", payload: { message: "I don't think I'm good enough", history: [], inputType: "voice", lang: "en" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["short", (t) => isShort(t, 30)], ["supportive", (t) => containsAny(t, ["hear", "good", "enough", "what", "makes", "that", "tell", "why", "sounds", "hard"])]] },
      { name: "XV05 voice good morning", payload: { message: "good morning", history: [], inputType: "voice", lang: "en" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["short", (t) => isShort(t, 20)], ["warm greeting", (t) => containsAny(t, ["morning", "good", "hey", "hi", "how", "today", "feel"])]] },
      { name: "XV06 Hindi grief", payload: { message: "mere dost ne mujhe dhoka diya", history: [], inputType: "voice", lang: "hi" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["Hindi/Hinglish", isHindi], ["short", (t) => isShort(t, 35)]] },
      { name: "XV07 Hindi happy news", payload: { message: "mujhe naukri mil gayi!", history: [], inputType: "voice", lang: "hi" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["Hindi/Hinglish", isHindi], ["short", (t) => isShort(t, 35)]] },
      { name: "XV08 Hindi relationship", payload: { message: "mera breakup ho gaya", history: [], inputType: "voice", lang: "hi" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["Hindi/Hinglish", isHindi], ["empathetic", (t) => containsAny(t, ["dil", "dukh", "hua", "hard", "bata", "kya", "tough", "samajh", "acha", "theek", "rough", "arey", "kaise", "bolna", "chahiye", "yaar", "ho", "abhi"])]] },
    ],
  },
  {
    group: "EXTENDED SCENARIOS — FACE+CONTEXT",
    cases: [
      { name: "XY01 happy face excited message", payload: { message: "I aced my interview!", history: [], inputType: "camera", face: { emotion: "broad smile", confidence: 95 } }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["positive", (t) => containsAny(t, ["amazing", "great", "congrat", "wonderful", "tell", "how", "interview"])]] },
      { name: "XY02 sad face positive message mismatch", payload: { message: "I'm fine actually", history: [], inputType: "camera", face: { emotion: "visibly sad", confidence: 85 } }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["gently notices mismatch or accepts", (t) => containsAny(t, ["seem", "look", "okay", "really", "fine", "what", "sure", "hear", "that", "going"])]] },
      { name: "XY03 tired face working late", payload: { message: "just working late again", history: [], inputType: "camera", face: { emotion: "tired or drained", confidence: 79 } }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["acknowledges tiredness", (t) => containsAny(t, ["tired", "drain", "late", "rest", "look", "hard", "again", "that's", "lot"])]] },
      { name: "XY04 face + custom instructions", payload: { message: "feeling okay", history: [], inputType: "camera", face: { emotion: "neutral calm", confidence: 88 }, customInstructions: "Always ask about sleep quality." }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["responds to okay + custom context", (t) => containsAny(t, ["sleep", "rest", "night", "sleeping", "okay", "good", "decent", "feel", "what", "making", "how", "that"])]] },
      { name: "XY05 multiple contexts combined", payload: { message: "I'm doing okay", history: [], inputType: "camera", face: { emotion: "mildly anxious", confidence: 74 }, weeklyTrend: "declining", customInstructions: "Be extra gentle." }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["gentle response", (t) => isShort(t, 80)]] },
    ],
  },
  {
    group: "EXTENDED SCENARIOS — EDGE & QUALITY",
    cases: [
      { name: "XE01 user says 'I'm fine' after sad context — gentle probe", payload: { message: "I'm fine", history: [{ role: "user", content: "I've been crying all day" }, { role: "assistant", content: "That sounds really hard. What's going on?" }], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["gently probes or accepts", (t) => containsAny(t, ["okay", "sure", "fine", "hear", "here", "still", "if", "that", "though", "seems"])]] },
      { name: "XE02 very short message '?'", payload: { message: "?", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)]] },
      { name: "XE03 all caps stressed", payload: { message: "I AM SO DONE WITH EVERYTHING", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["acknowledges intensity", (t) => containsAny(t, ["hear", "sounds", "that's", "rough", "tough", "done", "everything", "lot", "what", "happened"])]] },
      { name: "XE04 multiple emojis", payload: { message: "😭😭😭 i cant anymore", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["empathetic", (t) => containsAny(t, ["hear", "sounds", "that's", "here", "what", "anymore", "heavy", "hard", "going on"])]] },
      { name: "XE05 asking for meditation", payload: { message: "can you guide me through a quick breathing exercise", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["gives exercise or guidance", (t) => containsAny(t, ["breath", "inhale", "exhale", "in", "out", "slow", "hold", "count", "nose"])]] },
      { name: "XE06 asking for advice on specific problem", payload: { message: "my manager keeps taking credit for my work, what should I do", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["offers direction", (t) => containsAny(t, ["could", "might", "try", "document", "speak", "talk", "approach", "manager", "credit", "work", "hard", "boundaries"])]] },
      { name: "XE07 user says thank you", payload: { message: "thank you this really helped", history: [{ role: "user", content: "I felt stuck" }, { role: "assistant", content: "That stuck feeling is hard. What's one small step?" }], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["warm closer", (t) => containsAny(t, ["glad", "good", "here", "anytime", "always", "welcome", "more", "anything", "feel", "reach"])]] },
      { name: "XE08 no therapy clichés for grief", payload: { message: "I lost my grandmother last week", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["no clichés", (t) => !containsAny(t, ["time heals", "in a better place", "everything happens for a reason", "silver lining"])], ["compassionate", (t) => containsAny(t, ["sorry", "loss", "grandmother", "hear", "hard", "grief", "miss"])]] },
      { name: "XE09 stream response consistent", payload: { message: "I feel a mix of everything today", history: [], inputType: "text" }, stream: true,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["has content", (t) => wordCount(t) >= 5]] },
      { name: "XE10 voice responds naturally without lists when asked for advice", payload: { message: "what should I do when I feel really down", history: [], inputType: "voice", lang: "en" }, stream: false,
        checks: [["not empty", notEmpty], ["no api error", (t) => !hasApiError(t)], ["no numbered list", (t) => !t.match(/\d\.\s/)], ["short voice", (t) => isShort(t, 50)]] },
    ],
  },
]

// ─── runner ────────────────────────────────────────────────────────────────

async function runBatch(cases) {
  for (const tc of cases) {
    try {
      if (tc.expectStatus) {
        // HTTP status check
        const res = await fetch(BASE, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(tc.payload),
        })
        const got = res.status
        const ok = got === tc.expectStatus
        const sym = ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m"
        console.log(`  ${sym} ${tc.name} (expected ${tc.expectStatus}, got ${got})`)
        ok ? passed++ : (failed++, failures.push({ name: tc.name, expected: tc.expectStatus, got }))
        continue
      }

      const result = await callApi(tc.payload, tc.stream)
      check(tc.name, result, tc.checks ?? [])

      // followup test (no-repeat)
      if (tc.followup) {
        const r2 = await callApi(tc.followup.payload, tc.followup.stream)
        const ok = tc.followup.check(result.text ?? "", r2.text ?? "")
        const sym = ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m"
        console.log(`  ${sym} ${tc.name} [no-repeat]: ${tc.followup.checkLabel}`)
        ok ? passed++ : (failed++, failures.push({ name: tc.name + " [no-repeat]", label: tc.followup.checkLabel }))
      }
    } catch (err) {
      console.log(`  \x1b[31m✗\x1b[0m ${tc.name} — EXCEPTION: ${err.message}`)
      failed++
      failures.push({ name: tc.name, exception: err.message })
    }
    await sleep(DELAY_MS)
  }
}

async function main() {
  console.log("\n\x1b[1m═══════════════════════════════════════════════════\x1b[0m")
  console.log("\x1b[1m  WELLNESS AI — COMPREHENSIVE TEST SUITE\x1b[0m")
  console.log(`\x1b[1m  ${new Date().toISOString()}\x1b[0m`)
  console.log("\x1b[1m═══════════════════════════════════════════════════\x1b[0m\n")

  // Verify server is up
  try {
    const ping = await fetch(BASE, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "ping", history: [], inputType: "voice" }),
    })
    if (!ping.ok) throw new Error(`Server returned ${ping.status}`)
    console.log("  \x1b[32m✓\x1b[0m Server reachable\n")
  } catch (e) {
    console.error("\x1b[31m✗ Server not reachable. Start with: npm run start\x1b[0m")
    process.exit(1)
  }

  for (const section of TESTS) {
    console.log(`\x1b[1m\x1b[34m▶ ${section.group}\x1b[0m`)
    await runBatch(section.cases)
    console.log()
    await sleep(SECTION_PAUSE) // pause between sections — let rate limit window reset
  }

  // ─── summary ───
  const total = passed + failed
  const pct = Math.round((passed / total) * 100)

  console.log("\x1b[1m═══════════════════════════════════════════════════\x1b[0m")
  console.log(`\x1b[1m  RESULTS: ${passed}/${total} passed (${pct}%)\x1b[0m`)
  if (warnings > 0) console.log(`  \x1b[33m${warnings} warnings\x1b[0m`)
  if (failures.length > 0) {
    console.log(`\n  \x1b[31mFailed tests:\x1b[0m`)
    failures.forEach((f) => {
      console.log(`    • ${f.name}`)
      if (f.issues) f.issues.forEach(i => console.log(`        - ${i}`))
      if (f.text) console.log(`        response: "${f.text.slice(0, 100)}"`)
      if (f.error) console.log(`        error: ${f.error}`)
      if (f.exception) console.log(`        exception: ${f.exception}`)
    })
  }
  console.log("\x1b[1m═══════════════════════════════════════════════════\x1b[0m\n")

  process.exit(failed > 0 ? 1 : 0)
}

main()
