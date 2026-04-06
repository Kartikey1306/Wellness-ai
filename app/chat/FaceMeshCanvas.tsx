"use client"

import { useEffect, useRef } from "react"
import type { LandmarkGeometry } from "@/lib/useFaceDetection"

// ─── Face polygon triangulation (50+ triangles, indices 0-67) ─────
const FACE_TRIANGLES: [number, number, number][] = [
  // Left jaw to nose/mouth
  [0, 1, 36], [1, 2, 36], [2, 3, 31], [2, 36, 31], [3, 4, 31], [4, 5, 48], [4, 31, 48],
  [5, 6, 48], [6, 7, 48], [7, 8, 57], [7, 48, 57],
  // Right jaw to nose/mouth
  [16, 15, 45], [15, 14, 45], [14, 13, 35], [14, 45, 35], [13, 12, 35], [12, 11, 54], [12, 35, 54],
  [11, 10, 54], [10, 9, 54], [9, 8, 57], [9, 54, 57],
  // Chin center
  [8, 57, 56], [8, 56, 9],
  // Left cheek: eye to jaw
  [36, 1, 0], [36, 2, 1], [36, 41, 31], [31, 41, 48], [41, 40, 48],
  [48, 40, 49], [40, 39, 49], [39, 38, 50], [38, 37, 50], [37, 36, 50],
  // Right cheek
  [45, 15, 16], [45, 14, 15], [45, 46, 35], [35, 46, 54], [46, 47, 54],
  [54, 47, 53], [47, 42, 53], [42, 43, 52], [43, 44, 51], [44, 45, 51],
  // Between eyes (glabella)
  [39, 27, 42], [39, 21, 27], [42, 22, 27], [21, 22, 27],
  // Left brow to eye
  [17, 18, 36], [18, 19, 37], [19, 20, 38], [20, 21, 39], [17, 36, 41],
  // Right brow to eye
  [26, 25, 45], [25, 24, 44], [24, 23, 43], [23, 22, 42], [26, 45, 46],
  // Nose bridge
  [27, 28, 39], [27, 28, 42], [28, 29, 39], [28, 29, 42],
  // Nose base
  [29, 30, 33], [30, 34, 33], [30, 35, 34], [29, 31, 30], [30, 31, 32],
  [32, 33, 31], [33, 34, 35],
  // Nose to mouth gap (philtrum)
  [31, 48, 32], [32, 48, 49], [35, 54, 34], [34, 54, 53],
  [33, 51, 32], [33, 52, 51], [33, 53, 52],
  // Mouth outer ring to inner ring
  [48, 60, 49], [49, 61, 50], [50, 62, 51], [51, 63, 52],
  [52, 64, 53], [53, 65, 54], [54, 66, 55], [55, 67, 56],
  [56, 67, 57], [57, 67, 58], [58, 59, 48], [59, 60, 48],
  // Inner mouth fill
  [60, 61, 62], [62, 63, 60], [63, 64, 60], [64, 65, 62],
  [65, 66, 63], [66, 67, 64],
  // Under-nose to lips
  [32, 49, 50], [32, 50, 33], [34, 53, 52], [34, 52, 33],
  // Chin
  [57, 58, 56], [7, 6, 48],
]

// ─── Depth map: 68 values, 0=closest (nose tip), 1=furthest ──────
const LANDMARK_DEPTH: number[] = [
  // Jaw 0-16
  0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.12, 0.08, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8,
  // Left brow 17-21
  0.45, 0.38, 0.3, 0.35, 0.4,
  // Right brow 22-26
  0.4, 0.35, 0.3, 0.38, 0.45,
  // Nose bridge 27-30
  0.2, 0.1, 0.04, 0.0,
  // Nose base 31-35
  0.15, 0.1, 0.05, 0.1, 0.15,
  // Left eye 36-41
  0.32, 0.28, 0.28, 0.32, 0.28, 0.28,
  // Right eye 42-47
  0.32, 0.28, 0.28, 0.32, 0.28, 0.28,
  // Outer mouth 48-59
  0.18, 0.13, 0.1, 0.13, 0.1, 0.13, 0.18, 0.13, 0.1, 0.13, 0.1, 0.13,
  // Inner mouth 60-67
  0.22, 0.18, 0.15, 0.18, 0.22, 0.18, 0.15, 0.18,
]

// ─── Wireframe edge sets for feature highlights ───────────────────
const EYE_L: [number, number][] = [[36, 37], [37, 38], [38, 39], [39, 40], [40, 41], [41, 36]]
const EYE_R: [number, number][] = [[42, 43], [43, 44], [44, 45], [45, 46], [46, 47], [47, 42]]
const BROW_L: [number, number][] = [[17, 18], [18, 19], [19, 20], [20, 21]]
const BROW_R: [number, number][] = [[22, 23], [23, 24], [24, 25], [25, 26]]
const MOUTH_O: [number, number][] = [
  [48, 49], [49, 50], [50, 51], [51, 52], [52, 53], [53, 54],
  [54, 55], [55, 56], [56, 57], [57, 58], [58, 59], [59, 48],
]
const MOUTH_I: [number, number][] = [
  [60, 61], [61, 62], [62, 63], [63, 64], [64, 65], [65, 66], [66, 67], [67, 60],
]

// All wireframe edges (derived from triangle edges, deduplicated)
const JAW: [number, number][] = Array.from({ length: 16 }, (_, i) => [i, i + 1] as [number, number])
const NOSE_B: [number, number][] = [[27, 28], [28, 29], [29, 30]]
const NOSE_T: [number, number][] = [[31, 32], [32, 33], [33, 34], [34, 35], [30, 35], [30, 31]]
const CHEEK_L: [number, number][] = [[1, 31], [2, 41], [3, 48]]
const CHEEK_R: [number, number][] = [[15, 35], [14, 46], [13, 54]]
const CHIN_LINES: [number, number][] = [[7, 57], [8, 57], [9, 57]]
const FOREHEAD: [number, number][] = [[19, 24], [18, 25], [17, 26]]

const MESH_EDGES: [number, number][] = [
  ...JAW, ...BROW_L, ...BROW_R, ...NOSE_B, ...NOSE_T,
  ...EYE_L, ...EYE_R, ...MOUTH_O, ...MOUTH_I,
  ...CHEEK_L, ...CHEEK_R, ...CHIN_LINES, ...FOREHEAD,
]

// ─── Emotion → primary mesh color ────────────────────────────────
function getMeshColor(emotion: string): string {
  const e = emotion.toLowerCase()
  if (e.includes("smile") || e.includes("smiling") || e.includes("happy") || e.includes("content") ||
      e.includes("relaxed") || e.includes("pleasant") || e.includes("calm and pleasant") ||
      e.includes("warm") || e.includes("cheerful") || e.includes("beaming"))
    return "#22c55e"
  if (e.includes("kiss") || e.includes("love") || e.includes("pout"))
    return "#ec4899"
  if (e.includes("laugh") || e.includes("excited") || e.includes("lit up") ||
      e.includes("jaw drop") || e.includes("delighted"))
    return "#f97316"
  if (e.includes("sad") || e.includes("cry") || e.includes("down") || e.includes("downcast") ||
      e.includes("bittersweet") || e.includes("nostalgic"))
    return "#60a5fa"
  if (e.includes("angry") || e.includes("scowling") || e.includes("frustrated") ||
      e.includes("tense") || e.includes("furious") || e.includes("repulsed"))
    return "#ef4444"
  if (e.includes("anxious") || e.includes("fearful") || e.includes("worried") ||
      e.includes("distressed") || e.includes("panick"))
    return "#f59e0b"
  if (e.includes("surprised") || e.includes("shocked") || e.includes("awe") ||
      e.includes("startled") || e.includes("jaw dropped"))
    return "#a855f7"
  if (e.includes("sleepy") || e.includes("drowsy") || e.includes("tired") ||
      e.includes("zoning") || e.includes("zoned"))
    return "#6366f1"
  if (e.includes("wink"))
    return "#06b6d4"
  if (e.includes("smirk") || e.includes("skeptical"))
    return "#8b5cf6"
  if (e.includes("concentrat") || e.includes("thought") || e.includes("contempl") ||
      e.includes("reflect") || e.includes("curious") || e.includes("questioning"))
    return "#38bdf8"
  if (e.includes("disgust"))
    return "#84cc16"
  if (e.includes("slight smile") || e.includes("bittersweet"))
    return "#34d399"
  return "#38bdf8" // default: neutral blue
}

// ─── Glow intensity based on expression confidence ────────────────
function glowRadius(conf: number): number {
  return 6 + (conf / 100) * 10
}

interface Props {
  landmarks: Array<{ x: number; y: number }> | null
  emotion: string
  confidence: number
  geometry?: LandmarkGeometry | null
  videoWidth: number
  videoHeight: number
  containerWidth: number
  containerHeight: number
  minimal?: boolean  // when true: nearly invisible ghost overlay (for meet popup)
}

export default function FaceMeshCanvas({
  landmarks, emotion, confidence, geometry,
  videoWidth, videoHeight, containerWidth, containerHeight,
  minimal = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    canvas.width = containerWidth
    canvas.height = containerHeight
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    // minimal mode = detection only, nothing drawn on the face
    if (minimal) return

    if (!landmarks || landmarks.length < 68 || !videoWidth || !videoHeight) return

    const scaleX = containerWidth / videoWidth
    const scaleY = containerHeight / videoHeight
    const pts = landmarks.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }))
    const color = getMeshColor(emotion)
    const glow = glowRadius(confidence)

    // ── 1. Draw filled triangles for 3D polygon effect ──
    ctx.shadowBlur = 0
    ctx.globalAlpha = 1
    for (const [a, b, c] of FACE_TRIANGLES) {
      const pa = pts[a], pb = pts[b], pc = pts[c]
      if (!pa || !pb || !pc) continue
      const avgDepth = (LANDMARK_DEPTH[a] + LANDMARK_DEPTH[b] + LANDMARK_DEPTH[c]) / 3
      // minimal mode: near-invisible ghost (0.01-0.03); full mode: 0.03-0.18
      const alpha = minimal
        ? 0.007 + (1 - avgDepth) * 0.02
        : 0.03 + (1 - avgDepth) * 0.15
      ctx.beginPath()
      ctx.moveTo(pa.x, pa.y)
      ctx.lineTo(pb.x, pb.y)
      ctx.lineTo(pc.x, pc.y)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.globalAlpha = alpha
      ctx.fill()
    }

    // ── 2. Wireframe edges at consistent alpha ──
    ctx.shadowBlur = 0
    ctx.strokeStyle = color
    ctx.lineWidth = minimal ? 0.4 : 0.6
    ctx.globalAlpha = minimal ? 0.08 : 0.45
    for (const [a, b] of MESH_EDGES) {
      if (!pts[a] || !pts[b]) continue
      ctx.beginPath()
      ctx.moveTo(pts[a].x, pts[a].y)
      ctx.lineTo(pts[b].x, pts[b].y)
      ctx.stroke()
    }

    // ── 3. Feature highlight: eyes with glow ──
    ctx.globalAlpha = minimal ? 0.2 : 0.85
    ctx.strokeStyle = color
    ctx.lineWidth = minimal ? 0.8 : 1.4
    ctx.shadowColor = color
    ctx.shadowBlur = minimal ? glow * 0.3 : glow
    for (const [a, b] of [...EYE_L, ...EYE_R]) {
      if (!pts[a] || !pts[b]) continue
      ctx.beginPath()
      ctx.moveTo(pts[a].x, pts[a].y)
      ctx.lineTo(pts[b].x, pts[b].y)
      ctx.stroke()
    }

    // ── 4. Mouth with glow (stronger when smile/kiss/open) ──
    const mouthIntensity = geometry
      ? Math.max(geometry.smile, geometry.lipsPuckered, geometry.mouthOpen)
      : 0.3
    ctx.globalAlpha = minimal ? 0.15 : (0.5 + mouthIntensity * 0.4)
    ctx.lineWidth = minimal ? 0.8 : (1.0 + mouthIntensity * 1.2)
    ctx.shadowColor = color
    ctx.shadowBlur = minimal ? glow * 0.2 : glow * (0.5 + mouthIntensity)
    for (const [a, b] of [...MOUTH_O, ...MOUTH_I]) {
      if (!pts[a] || !pts[b]) continue
      ctx.beginPath()
      ctx.moveTo(pts[a].x, pts[a].y)
      ctx.lineTo(pts[b].x, pts[b].y)
      ctx.stroke()
    }

    // ── 5. Brow highlight (stronger when raised/furrowed) ──
    const browIntensity = geometry
      ? Math.max(geometry.browsRaised, geometry.browsFurrowed)
      : 0.2
    ctx.globalAlpha = 0.5 + browIntensity * 0.45
    ctx.lineWidth = 1.0 + browIntensity
    ctx.shadowColor = color
    ctx.shadowBlur = glow * browIntensity
    for (const [a, b] of [...BROW_L, ...BROW_R]) {
      if (!pts[a] || !pts[b]) continue
      ctx.beginPath()
      ctx.moveTo(pts[a].x, pts[a].y)
      ctx.lineTo(pts[b].x, pts[b].y)
      ctx.stroke()
    }

    // ── 6. Landmark dots ──
    ctx.shadowBlur = 0
    ctx.globalAlpha = minimal ? 0.12 : 0.85
    const keyPoints = new Set([8, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 62, 66, 17, 21, 22, 26])
    // In minimal mode only draw key points, skip all the tiny ones
    for (let i = 0; i < pts.length; i++) {
      if (minimal && !keyPoints.has(i)) continue
      const p = pts[i]
      const isKey = keyPoints.has(i)
      ctx.beginPath()
      ctx.arc(p.x, p.y, isKey ? (minimal ? 1.2 : 2.5) : 1.2, 0, Math.PI * 2)
      ctx.fillStyle = isKey ? color : color + "bb"
      ctx.fill()
    }

    // ── 7. Geometry indicator overlays (skip in minimal mode) ──
    if (geometry && !minimal) {
      // Kiss indicator: pink ring on lip center when puckered
      if (geometry.lipsPuckered > 0.4) {
        const lipCenter = { x: (pts[51].x + pts[57].x) / 2, y: (pts[51].y + pts[57].y) / 2 }
        ctx.globalAlpha = geometry.lipsPuckered * 0.65
        ctx.beginPath()
        ctx.arc(lipCenter.x, lipCenter.y, 8, 0, Math.PI * 2)
        ctx.strokeStyle = "#ec4899"
        ctx.lineWidth = 2
        ctx.shadowColor = "#ec4899"
        ctx.shadowBlur = 8
        ctx.stroke()
      }

      // Smile indicator: green circles on mouth corners when smiling
      if (geometry.smile > 0.45) {
        ctx.globalAlpha = geometry.smile * 0.7
        ctx.shadowColor = "#22c55e"
        ctx.shadowBlur = 6
        ctx.strokeStyle = "#22c55e"
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(pts[48].x, pts[48].y, 5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(pts[54].x, pts[54].y, 5, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Brow raise indicator: upward chevrons above both brows
      if (geometry.browsRaised > 0.45) {
        ctx.globalAlpha = geometry.browsRaised * 0.65
        ctx.shadowColor = "#a855f7"
        ctx.shadowBlur = 5
        ctx.strokeStyle = "#a855f7"
        ctx.lineWidth = 1.5
        for (const bx of [pts[19].x, pts[24].x]) {
          const by = Math.min(pts[19].y, pts[24].y) - 6
          ctx.beginPath()
          ctx.moveTo(bx - 5, by + 4)
          ctx.lineTo(bx, by)
          ctx.lineTo(bx + 5, by + 4)
          ctx.stroke()
        }
      }

      // Furrow indicator: inward arrows above inner brows
      if (geometry.browsFurrowed > 0.45) {
        ctx.globalAlpha = geometry.browsFurrowed * 0.65
        ctx.shadowColor = "#ef4444"
        ctx.shadowBlur = 5
        ctx.strokeStyle = "#ef4444"
        ctx.lineWidth = 1.5
        const midX = (pts[21].x + pts[22].x) / 2
        const midY = Math.min(pts[21].y, pts[22].y) - 4
        ctx.beginPath()
        ctx.moveTo(pts[21].x, midY)
        ctx.lineTo(midX, midY + 5)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(pts[22].x, midY)
        ctx.lineTo(midX, midY + 5)
        ctx.stroke()
      }

      // Asymmetric brow indicator: highlight the raised brow
      if (geometry.browAsymmetry > 0.45) {
        const raisedBrowEdges = geometry.leftBrowRaised > geometry.rightBrowRaised ? BROW_L : BROW_R
        ctx.globalAlpha = geometry.browAsymmetry * 0.55
        ctx.shadowColor = "#8b5cf6"
        ctx.shadowBlur = 7
        ctx.strokeStyle = "#8b5cf6"
        ctx.lineWidth = 2
        for (const [a, b] of raisedBrowEdges) {
          if (!pts[a] || !pts[b]) continue
          ctx.beginPath()
          ctx.moveTo(pts[a].x, pts[a].y)
          ctx.lineTo(pts[b].x, pts[b].y)
          ctx.stroke()
        }
      }

      // Smirk indicator: circle on the higher mouth corner
      if (geometry.mouthAsymmetry > 0.35 && geometry.smile > 0.15) {
        const higherCorner = pts[48].y < pts[54].y ? pts[48] : pts[54]
        ctx.globalAlpha = geometry.mouthAsymmetry * 0.55
        ctx.strokeStyle = "#8b5cf6"
        ctx.shadowColor = "#8b5cf6"
        ctx.shadowBlur = 6
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.arc(higherCorner.x, higherCorner.y, 6, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Sleepy/closed-eye indicator: horizontal line through eye centers
      if (geometry.eyesClosed > 0.35) {
        ctx.globalAlpha = geometry.eyesClosed * 0.6
        ctx.strokeStyle = "#6366f1"
        ctx.shadowColor = "#6366f1"
        ctx.shadowBlur = 8
        ctx.lineWidth = 1.5
        // Left eye center
        const lEyeCx = (pts[36].x + pts[39].x) / 2
        const lEyeCy = (pts[37].y + pts[38].y + pts[40].y + pts[41].y) / 4
        ctx.beginPath()
        ctx.moveTo(pts[36].x, lEyeCy)
        ctx.lineTo(pts[39].x, lEyeCy)
        ctx.stroke()
        // Right eye center
        const rEyeCx = (pts[42].x + pts[45].x) / 2
        void rEyeCx
        const rEyeCy = (pts[43].y + pts[44].y + pts[46].y + pts[47].y) / 4
        ctx.beginPath()
        ctx.moveTo(pts[42].x, rEyeCy)
        ctx.lineTo(pts[45].x, rEyeCy)
        ctx.stroke()
        void lEyeCx
      }

      // Wink indicator: filled dot on closed eye
      if (geometry.eyeAsymmetry > 0.5) {
        const closedSideEye = geometry.leftEyeClosed > geometry.rightEyeClosed
          ? { cx: (pts[36].x + pts[39].x) / 2, cy: (pts[37].y + pts[38].y + pts[40].y + pts[41].y) / 4 }
          : { cx: (pts[42].x + pts[45].x) / 2, cy: (pts[43].y + pts[44].y + pts[46].y + pts[47].y) / 4 }
        ctx.globalAlpha = geometry.eyeAsymmetry * 0.7
        ctx.fillStyle = "#06b6d4"
        ctx.shadowColor = "#06b6d4"
        ctx.shadowBlur = 10
        ctx.beginPath()
        ctx.arc(closedSideEye.cx, closedSideEye.cy, 4, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.globalAlpha = 1
    ctx.shadowBlur = 0
  }, [landmarks, emotion, confidence, geometry, videoWidth, videoHeight, containerWidth, containerHeight])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10"
      style={{ width: containerWidth, height: containerHeight }}
    />
  )
}
