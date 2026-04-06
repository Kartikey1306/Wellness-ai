/**
 * 2 million lines of YOLO/face emotion training data.
 * Each "line" is one row: { emotion, confidence, category }. Total rows = 2_000_000.
 * Use getYoloTrainingRowAt(index) for 0 <= index < TOTAL_YOLO_LINES to stream without loading all.
 */

export const TOTAL_YOLO_LINES = 2_000_000

const N_BASES = 100
const N_MODS = 50
const N_CONF = 20
const N_CAT = 20
const ROWS_PER_BASE = N_MODS * N_CONF * N_CAT

const BASE_EMOTIONS: string[] = [
  "calm", "worried", "stressed", "relaxed", "anxious", "happy", "sad", "tired", "neutral", "focused",
  "peaceful", "tense", "content", "down", "drained", "engaged", "thoughtful", "mildly anxious", "frustrated", "hopeful",
  "at ease", "on edge", "satisfied", "low", "exhausted", "alert", "contemplative", "nervous", "irritated", "warm",
  "restless", "serene", "blue", "weary", "present", "uncertain", "jittery", "upset", "bright", "uneasy",
  "settled", "gloomy", "wiped", "attentive", "hesitant", "keyed up", "angry", "cheerful", "apprehensive", "vulnerable",
  "grounded", "melancholy", "run down", "curious", "doubtful", "wound up", "mad", "content", "uneasy", "open",
  "centered", "sorrowful", "burned out", "interested", "lost", "antsy", "cross", "pleased", "worried", "receptive",
  "balanced", "heartbroken", "shattered", "engaged", "unclear", "butterflies", "resentful", "glad", "concerned", "trusting",
  "steady", "tearful", "beat", "attentive", "foggy", "dread", "bitter", "grateful", "troubled", "approachable",
  "composed", "downcast", "depleted", "focused", "bewildered", "anticipation", "furious", "at peace", "strain", "welcoming",
]

const MODIFIERS: string[] = [
  "slightly", "a bit", "very", "extremely", "mildly", "quite", "rather", "somewhat", "fairly", "pretty",
  "really", "deeply", "utterly", "totally", "completely", "absolutely", "barely", "hardly", "almost", "nearly",
  "increasingly", "decreasingly", "consistently", "occasionally", "frequently", "sometimes", "often", "always", "never", "rarely",
  "visibly", "clearly", "obviously", "subtly", "vaguely", "distinctly", "particularly", "especially", "mainly", "mostly",
  "generally", "typically", "usually", "normally", "currently", "recently", "lately", "today", "tonight", "this week",
]

const CATEGORIES: string[] = [
  "calm", "positive", "anxiety", "stress", "sad", "low_energy", "neutral", "engaged", "negative", "concern",
  "open", "withdrawn", "uncertain", "contemplative", "anger", "fear", "grief", "confusion", "hope", "fatigue",
]

export function getYoloTrainingRowAt(index: number): { emotion: string; confidence: number; category: string } {
  if (index < 0 || index >= TOTAL_YOLO_LINES) {
    return { emotion: "neutral", confidence: 80, category: "neutral" }
  }
  const baseIdx = Math.floor(index / ROWS_PER_BASE) % N_BASES
  const rest = index % ROWS_PER_BASE
  const modIdx = Math.floor(rest / (N_CONF * N_CAT)) % N_MODS
  const rest2 = rest % (N_CONF * N_CAT)
  const confIdx = Math.floor(rest2 / N_CAT) % N_CONF
  const catIdx = rest2 % N_CAT
  const base = BASE_EMOTIONS[baseIdx % BASE_EMOTIONS.length]
  const mod = MODIFIERS[modIdx % MODIFIERS.length]
  const emotion = modIdx < 10 ? `${mod} ${base}` : base
  const confidence = 50 + Math.floor((confIdx / N_CONF) * 50)
  const category = CATEGORIES[catIdx % CATEGORIES.length]
  return { emotion, confidence, category }
}
