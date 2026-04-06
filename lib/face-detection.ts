/**
 * Real-time face detection with 68-point 3D landmarks and expression recognition.
 * Uses @vladmandic/face-api (TensorFlow.js). Models loaded from CDN.
 */

const MODEL_BASE = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model"

export type FaceExpression = {
  neutral: number
  happy: number
  sad: number
  angry: number
  fearful: number
  disgusted: number
  surprised: number
}

export type FaceResult = {
  expressions: FaceExpression
  dominant: string
  confidence: number
  landmarks?: { x: number; y: number }[]
}

let faceApi: typeof import("@vladmandic/face-api") | null = null
let modelsLoaded = false

export async function loadFaceApi(): Promise<boolean> {
  if (typeof window === "undefined") return false
  if (modelsLoaded && faceApi) return true
  try {
    const mod = await import("@vladmandic/face-api")
    faceApi = mod?.default ?? mod
    if (!faceApi?.nets) return false
    await faceApi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE)
    await faceApi.nets.faceLandmark68Net.loadFromUri(MODEL_BASE)
    await faceApi.nets.faceExpressionNet.loadFromUri(MODEL_BASE)
    modelsLoaded = true
    return true
  } catch {
    return false
  }
}

function getDominant(exp: FaceExpression): { emotion: string; confidence: number } {
  const entries = Object.entries(exp) as [keyof FaceExpression, number][]
  let best: [string, number] = ["neutral", 0]
  for (const [name, val] of entries) {
    if (val > best[1]) best = [name, val]
  }
  return { emotion: best[0], confidence: Math.round(best[1] * 100) }
}

export async function detectFace(video: HTMLVideoElement): Promise<FaceResult | null> {
  if (!faceApi || !modelsLoaded || video.readyState < 2) return null
  try {
    const opts = new faceApi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })
    const detections = await faceApi.detectAllFaces(video, opts)
      .withFaceLandmarks()
      .withFaceExpressions()
    const d = detections[0]
    if (!d?.expressions) return null
    const exp = d.expressions as FaceExpression
    const { emotion, confidence } = getDominant(exp)
    const raw = (d as { landmarks?: { positions?: Array<{ x: number; y: number }> } }).landmarks
    const positions = raw?.positions ?? (typeof (raw as { getPositions?: () => Array<{ x: number; y: number }> })?.getPositions === "function" ? (raw as { getPositions: () => Array<{ x: number; y: number }> }).getPositions() : [])
    const landmarks = Array.isArray(positions) ? positions.map((p) => ({ x: p.x, y: p.y })) : undefined
    return { expressions: exp, dominant: emotion, confidence, landmarks }
  } catch {
    return null
  }
}

/** Draw 68-point 3D-style landmark overlay on canvas (real-time face mesh). */
export function drawLandmarks(
  ctx: CanvasRenderingContext2D,
  landmarks: { x: number; y: number }[],
  displayWidth: number,
  displayHeight: number,
  videoWidth: number,
  videoHeight: number
): void {
  if (!landmarks?.length) return
  const scaleX = displayWidth / videoWidth
  const scaleY = displayHeight / videoHeight
  ctx.strokeStyle = "rgba(100, 200, 255, 0.6)"
  ctx.lineWidth = 1
  ctx.fillStyle = "rgba(100, 200, 255, 0.3)"
  for (const p of landmarks) {
    const x = p.x * scaleX
    const y = p.y * scaleY
    ctx.beginPath()
    ctx.arc(x, y, 2, 0, Math.PI * 2)
    ctx.fill()
  }
  // Optional: draw jaw/face outline for 3D effect (points 0-16 jaw, 17-21 left brow, 22-26 right brow, etc.)
  const jaw = landmarks.slice(0, 17)
  if (jaw.length > 1) {
    ctx.beginPath()
    ctx.moveTo(jaw[0].x * scaleX, jaw[0].y * scaleY)
    for (let i = 1; i < jaw.length; i++) {
      ctx.lineTo(jaw[i].x * scaleX, jaw[i].y * scaleY)
    }
    ctx.stroke()
  }
}
