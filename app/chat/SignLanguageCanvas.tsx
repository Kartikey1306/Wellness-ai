"use client"

import { useEffect, useRef } from "react"
import type { SLHand } from "@/lib/useSignLanguage"
import { HAND_SKELETON } from "@/lib/useSignLanguage"

type Props = {
  hands: SLHand[]
  sign: string
  confidence: number
  stableProgress: number
}

// Finger index ownership for colouring
const FINGER_TIPS = new Set([4, 8, 12, 16, 20])
const FINGER_PIPS = new Set([3, 7, 11, 15, 19])
const KNUCKLES    = new Set([2, 5, 9, 13, 17])

// Per-landmark accent colour (matches the five fingers)
const LM_COLOR: Record<number, string> = {
  // thumb
  1: "#f472b6", 2: "#f472b6", 3: "#f472b6", 4: "#f472b6",
  // index
  5: "#22d3ee", 6: "#22d3ee", 7: "#22d3ee", 8: "#22d3ee",
  // middle
  9: "#a78bfa", 10: "#a78bfa", 11: "#a78bfa", 12: "#a78bfa",
  // ring
  13: "#34d399", 14: "#34d399", 15: "#34d399", 16: "#34d399",
  // pinky
  17: "#fb923c", 18: "#fb923c", 19: "#fb923c", 20: "#fb923c",
  // wrist / palm
  0: "#94a3b8",
}

export default function SignLanguageCanvas({
  hands, sign, confidence, stableProgress,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Keep canvas BUFFER exactly matching its CSS display size
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const sync = () => {
      const w = canvas.offsetWidth
      const h = canvas.offsetHeight
      if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
        canvas.width  = w
        canvas.height = h
      }
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!hands.length) return

    const W = canvas.width
    const H = canvas.height
    if (!W || !H) return

    // Mirror X — video has CSS scaleX(-1) so we flip landmarks to match
    const MIRROR_X = true

    /*
     * Accurate 3D → 2D projection:
     *  - MediaPipe Z is depth normalised roughly to [-0.5, 0.5]
     *    negative Z  = landmark is CLOSER to the camera (in front of palm plane)
     *    positive Z  = landmark is FURTHER away (behind palm plane)
     *  - We apply a weak perspective: shift each landmark's x,y slightly
     *    toward/away from the palm centre proportional to Z depth.
     *  - Landmarks are already normalised [0,1] relative to the IMAGE, so we
     *    only need to scale to canvas pixels after projection.
     */
    const FOV    = 0.22   // perspective strength — tune up for more 3-D pop
    const ANCHOR = { x: 0.5, y: 0.5 }   // perspective convergence point

    // Find actual palm centre per hand for a more accurate anchor
    function project(
      lm: { x: number; y: number; z: number },
      palmCx: number, palmCy: number,
    ) {
      const z     = lm.z ?? 0
      const scale = 1 - z * FOV     // closer (z<0) → scale>1 → spreads out
      const xp    = palmCx + (lm.x - palmCx) * scale
      const yp    = palmCy + (lm.y - palmCy) * scale
      const sx    = MIRROR_X ? (1 - xp) * W : xp * W
      const sy    = yp * H
      const depth = -z              // depth > 0 → closer to camera
      return { sx, sy, depth, z }
    }

    for (const hand of hands) {
      const lm = hand.landmarks
      if (!lm || lm.length < 21) continue
      const isRight    = hand.handedness === "Right"
      const accentCol  = isRight ? "#22d3ee" : "#a78bfa"
      const accentGlow = isRight ? "#0ea5e9" : "#7c3aed"

      // Compute palm centre [wrist + 5 MCPs]
      const palmIdx = [0, 5, 9, 13, 17]
      const palmCx  = palmIdx.reduce((s, i) => s + lm[i].x, 0) / palmIdx.length
      const palmCy  = palmIdx.reduce((s, i) => s + lm[i].y, 0) / palmIdx.length

      // Project all 21 landmarks
      const pts = lm.map(p => project(p, palmCx, palmCy))

      // ── Depth-sorted bone rendering ────────────────────────────────────────
      ctx.lineCap  = "round"
      ctx.lineJoin = "round"

      // Sort bones by midpoint depth (farthest first so near bones overdraw)
      const bones = [...HAND_SKELETON].map(([a, b]) => ({
        a, b,
        mid: (pts[a].depth + pts[b].depth) / 2,
      })).sort((x, y) => x.mid - y.mid)

      for (const { a, b, mid } of bones) {
        const pa  = pts[a]
        const pb  = pts[b]
        const col = LM_COLOR[b] ?? accentCol

        // Line thickness scales with depth: near bones are thicker
        const depthNorm = Math.max(0, Math.min(1, mid * 1.5 + 0.5))
        const baseW     = 1.5 + depthNorm * 2.0

        // ── Glow pass (outer)
        ctx.strokeStyle  = col
        ctx.lineWidth    = baseW + 4
        ctx.globalAlpha  = 0.08 + depthNorm * 0.1
        ctx.shadowColor  = accentGlow
        ctx.shadowBlur   = 12 + depthNorm * 10
        ctx.beginPath()
        ctx.moveTo(pa.sx, pa.sy)
        ctx.lineTo(pb.sx, pb.sy)
        ctx.stroke()

        // ── Crisp inner pass
        ctx.strokeStyle  = col
        ctx.lineWidth    = baseW
        ctx.globalAlpha  = 0.7 + depthNorm * 0.28
        ctx.shadowBlur   = 2
        ctx.beginPath()
        ctx.moveTo(pa.sx, pa.sy)
        ctx.lineTo(pb.sx, pb.sy)
        ctx.stroke()
      }
      ctx.shadowBlur = 0

      // ── Depth-sorted landmark dots ─────────────────────────────────────────
      const sortedDots = pts.map((p, i) => ({ ...p, i }))
        .sort((a, b) => a.depth - b.depth)   // far → near

      for (const { sx, sy, depth, i } of sortedDots) {
        const col       = LM_COLOR[i] ?? accentCol
        const isTip     = FINGER_TIPS.has(i)
        const isPip     = FINGER_PIPS.has(i)
        const isKnuckle = KNUCKLES.has(i)
        const isWrist   = i === 0

        const dn    = Math.max(0, Math.min(1, depth * 1.5 + 0.5))
        const baseR = isTip ? 5.5 : isPip ? 3.2 : isKnuckle ? 3.0 : isWrist ? 4 : 2.0
        const r     = baseR * (0.6 + dn * 0.55)

        // Outer ring on tips and knuckles
        if (isTip || isKnuckle) {
          ctx.strokeStyle = col
          ctx.lineWidth   = 1.2
          ctx.globalAlpha = 0.4 + dn * 0.35
          ctx.shadowColor = col
          ctx.shadowBlur  = 8 + dn * 6
          ctx.beginPath()
          ctx.arc(sx, sy, r + (isTip ? 3.5 : 2), 0, Math.PI * 2)
          ctx.stroke()
        }

        ctx.fillStyle   = col
        ctx.globalAlpha = 0.75 + dn * 0.22
        ctx.shadowColor = col
        ctx.shadowBlur  = isTip ? (10 + dn * 8) : 4
        ctx.beginPath()
        ctx.arc(sx, sy, r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1

      // ── Palm mesh (translucent fill between MCPs) ──────────────────────────
      const meshIdx = [0, 1, 5, 9, 13, 17, 0]  // wrist → knuckle arc → wrist
      ctx.beginPath()
      ctx.moveTo(pts[meshIdx[0]].sx, pts[meshIdx[0]].sy)
      for (let k = 1; k < meshIdx.length; k++) {
        ctx.lineTo(pts[meshIdx[k]].sx, pts[meshIdx[k]].sy)
      }
      ctx.closePath()
      ctx.fillStyle   = `${accentCol}14`
      ctx.globalAlpha = 0.30
      ctx.fill()
      ctx.globalAlpha = 1

      // ── Wrist stable-progress arc ──────────────────────────────────────────
      const wx = pts[0].sx
      const wy = pts[0].sy
      const wr = 14

      ctx.strokeStyle = `${accentCol}28`
      ctx.lineWidth   = 2
      ctx.beginPath()
      ctx.arc(wx, wy, wr, 0, Math.PI * 2)
      ctx.stroke()

      if (stableProgress > 0.04 && sign) {
        const sweep = Math.PI * 2 * stableProgress
        // Background ring
        ctx.strokeStyle = `${accentCol}30`
        ctx.lineWidth   = 3.5
        ctx.beginPath()
        ctx.arc(wx, wy, wr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2)
        ctx.stroke()
        // Fill arc
        ctx.strokeStyle = accentCol
        ctx.lineWidth   = 3.5
        ctx.lineCap     = "round"
        ctx.shadowColor = accentCol
        ctx.shadowBlur  = 14
        ctx.globalAlpha = 0.95
        ctx.beginPath()
        ctx.arc(wx, wy, wr, -Math.PI / 2, -Math.PI / 2 + sweep)
        ctx.stroke()
        ctx.shadowBlur  = 0
        ctx.globalAlpha = 1
        ctx.lineCap     = "butt"
      }
    }

    // ── Sign label (outside the hand loop — per result, not per hand) ─────────
    if (sign && confidence > 50 && hands.length > 0) {
      const wrist    = (() => {
        const p = hands[0].landmarks[0]
        const palmIdx = [0, 5, 9, 13, 17]
        const cx = palmIdx.reduce((s, i) => s + hands[0].landmarks[i].x, 0) / palmIdx.length
        const cy = palmIdx.reduce((s, i) => s + hands[0].landmarks[i].y, 0) / palmIdx.length
        return project(p, cx, cy)
      })()
      const accentCol = hands[0].handedness === "Right" ? "#22d3ee" : "#a78bfa"

      ctx.font = "bold 14px -apple-system, system-ui, sans-serif"
      const tw  = ctx.measureText(sign).width
      const pad = 10
      const ph  = 26
      const lx  = Math.min(W - tw - pad * 2 - 8, Math.max(8, wrist.sx - tw / 2 - pad))
      const ly  = wrist.sy - 34

      // Pill background
      ctx.globalAlpha = 0.9
      ctx.fillStyle   = "rgba(5,10,20,0.85)"
      ctx.beginPath()
      ctx.roundRect(lx, ly - ph + 5, tw + pad * 2, ph, 9)
      ctx.fill()

      // Pill border
      ctx.strokeStyle = accentCol
      ctx.lineWidth   = 1.2
      ctx.globalAlpha = 0.7
      ctx.stroke()

      // Sign text
      ctx.globalAlpha = 1
      ctx.fillStyle   = "#ffffff"
      ctx.font        = "bold 14px -apple-system, system-ui, sans-serif"
      ctx.fillText(sign, lx + pad, ly)

      // Confidence badge
      ctx.font      = "10px ui-monospace, monospace"
      ctx.fillStyle = accentCol
      ctx.globalAlpha = 0.85
      ctx.fillText(`${confidence}%`, lx + pad + tw + 4, ly)
      ctx.globalAlpha = 1
    }
  }, [hands, sign, confidence, stableProgress])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full rounded-xl"
      style={{ mixBlendMode: "screen" }}
    />
  )
}
