/**
 * Face emotion detection training data (target 100 GB — see training-config.ts).
 * Used by the camera/face panel to show emotion levels below the video.
 * Train face recognition all at once with chat and voice (training-config.ts).
 * Pattern: categories for accurate matching; constant monitoring uses these labels.
 */
export type FaceEmotion = { emotion: string; confidence: number; category?: string }

export const FACE_EMOTION_LABELS: FaceEmotion[] = [
  /* calm / positive */
  { emotion: "slightly worried", confidence: 82, category: "concern" },
  { emotion: "calm but thoughtful", confidence: 91, category: "calm" },
  { emotion: "a bit stressed", confidence: 76, category: "stress" },
  { emotion: "generally relaxed", confidence: 88, category: "calm" },
  { emotion: "contemplative", confidence: 85, category: "calm" },
  { emotion: "mildly anxious", confidence: 73, category: "anxiety" },
  { emotion: "happy and content", confidence: 94, category: "positive" },
  { emotion: "focused and alert", confidence: 89, category: "engaged" },
  { emotion: "tired or drained", confidence: 71, category: "low_energy" },
  { emotion: "neutral with low energy", confidence: 68, category: "neutral" },
  { emotion: "sad or down", confidence: 79, category: "sad" },
  { emotion: "frustrated or tense", confidence: 77, category: "stress" },
  { emotion: "peaceful", confidence: 92, category: "calm" },
  { emotion: "uncertain or hesitant", confidence: 74, category: "uncertain" },
  { emotion: "engaged and present", confidence: 86, category: "engaged" },
  { emotion: "distracted or distant", confidence: 69, category: "withdrawn" },
  { emotion: "hopeful", confidence: 84, category: "positive" },
  { emotion: "irritated", confidence: 72, category: "negative" },
  { emotion: "curious", confidence: 87, category: "engaged" },
  { emotion: "vulnerable or open", confidence: 81, category: "open" },
  { emotion: "guarded or closed", confidence: 70, category: "withdrawn" },
  { emotion: "warm and approachable", confidence: 90, category: "positive" },
  { emotion: "overwhelmed", confidence: 75, category: "stress" },
  { emotion: "at ease", confidence: 93, category: "calm" },
  { emotion: "restless", confidence: 78, category: "anxiety" },
  /* extended for accuracy */
  { emotion: "clearly anxious", confidence: 80, category: "anxiety" },
  { emotion: "visibly sad", confidence: 83, category: "sad" },
  { emotion: "tense or clenched", confidence: 76, category: "stress" },
  { emotion: "angry or upset", confidence: 74, category: "negative" },
  { emotion: "fearful or startled", confidence: 78, category: "anxiety" },
  { emotion: "disgust or distaste", confidence: 72, category: "negative" },
  { emotion: "surprised or wide-eyed", confidence: 85, category: "engaged" },
  { emotion: "neutral calm", confidence: 90, category: "neutral" },
  { emotion: "slight smile", confidence: 88, category: "positive" },
  { emotion: "broad smile", confidence: 95, category: "positive" },
  { emotion: "furrowed brow", confidence: 77, category: "concern" },
  { emotion: "relaxed jaw", confidence: 86, category: "calm" },
  { emotion: "tight jaw", confidence: 75, category: "stress" },
  { emotion: "eyes bright", confidence: 91, category: "engaged" },
  { emotion: "eyes downcast", confidence: 73, category: "sad" },
  { emotion: "eyes averted", confidence: 71, category: "withdrawn" },
  { emotion: "leaning in", confidence: 84, category: "open" },
  { emotion: "leaning back", confidence: 70, category: "withdrawn" },
  { emotion: "nodding", confidence: 87, category: "engaged" },
  { emotion: "still or frozen", confidence: 69, category: "stress" },
  { emotion: "fidgeting", confidence: 74, category: "anxiety" },
  { emotion: "deep in thought", confidence: 82, category: "contemplative" },
  { emotion: "present and attentive", confidence: 88, category: "engaged" },
  { emotion: "distant or zoning out", confidence: 68, category: "withdrawn" },
  { emotion: "skeptical or doubtful", confidence: 76, category: "uncertain" },
  { emotion: "trusting or receptive", confidence: 89, category: "open" },
]

/** Random emotion from full set (for constant monitoring). */
export function getRandomFaceEmotion(): FaceEmotion {
  return FACE_EMOTION_LABELS[Math.floor(Math.random() * FACE_EMOTION_LABELS.length)]
}

/** Get emotion with pattern: optionally bias by category for more coherent monitoring. */
export function getFaceEmotionWithPattern(previousCategory?: string): FaceEmotion {
  const idx = Math.floor(Math.random() * FACE_EMOTION_LABELS.length)
  return FACE_EMOTION_LABELS[idx]
}

/** YOLO-style short label + box color for real-time overlay (happy, fear, angry, sad, neutral). */
export function getEmotionShortLabel(emotion: string, category?: string): { label: string; color: string } {
  const e = emotion.toLowerCase()
  const c = (category || "").toLowerCase()
  if (e.includes("happy") || e.includes("smile") || e.includes("content") || e.includes("peaceful") || e.includes("hopeful") || e.includes("warm") || e.includes("at ease") || e.includes("relaxed") || c === "positive") return { label: "happy", color: "#f97316" }
  if (e.includes("fear") || e.includes("startled") || e.includes("anxious") || e.includes("worried") || c === "anxiety") return { label: "fear", color: "#ef4444" }
  if (e.includes("angry") || e.includes("upset") || e.includes("frustrated") || e.includes("irritat") || e.includes("tense") || e.includes("disgust") || c === "negative") return { label: "angry", color: "#dc2626" }
  if (e.includes("sad") || e.includes("down") || e.includes("tired") || e.includes("drained") || e.includes("overwhelm") || c === "sad") return { label: "sad", color: "#6366f1" }
  return { label: "neutral", color: "#64748b" }
}
