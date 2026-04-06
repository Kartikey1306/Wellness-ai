"use client"

import { useEffect, useRef, useState, useCallback } from "react"

// ─── Types ────────────────────────────────────────────────────────────────────

export type SLPoint = { x: number; y: number; z: number }

export type SLHand = {
  landmarks: SLPoint[]
  handedness: "Left" | "Right"
  score: number
}

export type SignLanguageResult = {
  sign: string           // current detected sign label (with emoji)
  signText: string       // clean English word/phrase mapped from sign
  confidence: number     // 0-100
  hands: SLHand[]
  currentWord: string    // signs in current word (since last short pause)
  transcript: string     // full readable transcript so far
  stableProgress: number // 0-1: arc fill showing hold progress
}

// ─── Hand skeleton ────────────────────────────────────────────────────────────

export const HAND_SKELETON: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
]

// ─── Sign → clean text map ────────────────────────────────────────────────────

export const SIGN_TEXT: Record<string, string> = {
  // ── Core greeting / social ──
  "👋 Hello":          "Hello",
  "👋 Goodbye":        "Goodbye",
  "🙏 Thank You":      "Thank you",
  "🙏 Please":         "Please",
  "🙏 Sorry":          "Sorry",
  "👍 Yes":            "Yes",
  "👎 No":             "No",
  "👌 OK":             "OK",
  "✌️ Peace":          "Peace",
  "✋ Stop":           "Stop",
  "✊ Power":          "Power",
  // ── Emotional / expressive ──
  "🤟 I Love You":     "I love you",
  // ── Requests / actions ──
  "🤙 Call Me":        "Call me",
  "🤘 Rock On":        "Rock on",
  "🖐️ Wait":           "Wait",
  // ── Numbers 0–10 ──
  "0️⃣ Zero":           "0",
  "1️⃣ One":            "1",
  "2️⃣ Two":            "2",
  "3️⃣ Three":          "3",
  "4️⃣ Four":           "4",
  "5️⃣ Five":           "5",
  "6️⃣ Six":            "6",
  "7️⃣ Seven":          "7",
  "8️⃣ Eight":          "8",
  "9️⃣ Nine":           "9",
  "🔟 Ten":            "10",
  // ── ASL Letters A–Y (J, P, Q, Z require motion) ──
  "A": "A", "B": "B", "C": "C", "D": "D", "E": "E",
  "F": "F", "G": "G", "H": "H", "I": "I",
  "K": "K", "L": "L", "M": "M", "N": "N",
  "O": "O", "R": "R", "S": "S", "T": "T",
  "U": "U", "V": "V", "W": "W", "X": "X",
  "Y": "Y",
}

// ─── Calibration ──────────────────────────────────────────────────────────────
import type { UserCalibration, FrameFeatures } from "./signCalibration"
import { DEFAULT_CALIBRATION, avgFeatures, matchSignProfile } from "./signCalibration"

// Active calibration — updated externally via setActiveCalibration()
let _cal: UserCalibration = { ...DEFAULT_CALIBRATION }
export function setActiveCalibration(c: UserCalibration) { _cal = { ...DEFAULT_CALIBRATION, ...c } }
export function getActiveCalibration(): UserCalibration { return _cal }

// ─── Geometry helpers ──────────────────────────────────────────────────────────

function d2(a: SLPoint, b: SLPoint) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
}

// 3D angle at vertex b (using all 3 axes for accuracy)
function vecAngle3D(a: SLPoint, b: SLPoint, c: SLPoint): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) }
  const v2 = { x: c.x - b.x, y: c.y - b.y, z: (c.z ?? 0) - (b.z ?? 0) }
  const dot = v1.x * v2.x + v1.y * v2.y + v1.z * v2.z
  const mag = Math.sqrt((v1.x ** 2 + v1.y ** 2 + v1.z ** 2) * (v2.x ** 2 + v2.y ** 2 + v2.z ** 2))
  if (mag < 1e-7) return 180
  return Math.acos(Math.max(-1, Math.min(1, dot / mag))) * (180 / Math.PI)
}

// Hand size: wrist to middle MCP
export function handSize(lm: SLPoint[]): number {
  return d2(lm[0], lm[9])
}

// Curl score for a finger: 0 = fully straight, 1 = fully curled
// Uses both MCP-PIP and PIP-DIP angles for robustness
export function curl(lm: SLPoint[], tip: number, dip: number, pip: number, mcp: number): number {
  const ang1 = vecAngle3D(lm[mcp], lm[pip], lm[dip])  // MCP→PIP→DIP
  const ang2 = vecAngle3D(lm[pip], lm[dip], lm[tip])   // PIP→DIP→TIP
  const avg = (ang1 + ang2) / 2
  return 1 - Math.min(1, Math.max(0, (avg - 90) / 90))  // 180° = 0 (straight), 90° = 1 (curled)
}

// Discrete states based on curl score — uses personal calibration thresholds
function isExt(lm: SLPoint[], tip: number, dip: number, pip: number, mcp: number): boolean {
  return curl(lm, tip, dip, pip, mcp) < _cal.extThreshold
}
function isHalf(lm: SLPoint[], tip: number, dip: number, pip: number, mcp: number): boolean {
  const c = curl(lm, tip, dip, pip, mcp)
  return c >= _cal.halfLow && c < _cal.halfHigh
}
function isCurled(lm: SLPoint[], tip: number, dip: number, pip: number, mcp: number): boolean {
  return curl(lm, tip, dip, pip, mcp) >= _cal.curlThreshold
}

// Thumb: abducted (extended away from palm)
function thumbOut(lm: SLPoint[]): boolean {
  const hs = handSize(lm)
  return d2(lm[4], lm[5]) > hs * 0.30  // slightly more lenient threshold
}

// Thumb direction — uses both MCP (lm[2]) and tip (lm[4]) for robustness
function thumbDir(lm: SLPoint[]): "up" | "down" | "side" {
  const hs = handSize(lm)
  const dy = lm[2].y - lm[4].y // positive = tip above base = up
  if (dy > hs * 0.06) return "up"
  if (dy < -hs * 0.06) return "down"
  return "side"
}

// Thumb tip touching a finger tip (with slightly more tolerance)
function thumbTouches(lm: SLPoint[], fingerTip: number): boolean {
  return d2(lm[4], lm[fingerTip]) < handSize(lm) * 0.25
}

// Spread between two finger tips (normalized by hand size + calibration scale)
export function spread(lm: SLPoint[], a: number, b: number): number {
  return (d2(lm[a], lm[b]) / handSize(lm)) * _cal.spreadScale
}

// Palm facing toward camera (positive) or away (negative)
// Uses cross product of wrist→index_mcp and wrist→pinky_mcp
function palmFacingCamera(lm: SLPoint[]): boolean {
  const v1x = lm[5].x - lm[0].x
  const v1y = lm[5].y - lm[0].y
  const v2x = lm[17].x - lm[0].x
  const v2y = lm[17].y - lm[0].y
  const cross = v1x * v2y - v1y * v2x
  return cross > 0  // for mirrored camera: positive = palm toward camera
}

// Is the hand tilted sideways (finger axis mostly horizontal)?
function handSideways(lm: SLPoint[]): boolean {
  const dx = Math.abs(lm[8].x - lm[5].x)
  const dy = Math.abs(lm[8].y - lm[5].y)
  return dx > dy * 0.85  // slightly more permissive
}

// Are index and middle crossed (for R sign)?
function fingersCrossed(lm: SLPoint[]): boolean {
  return Math.abs(lm[8].x - lm[12].x) < handSize(lm) * 0.09  // slightly more lenient
}


// O shape: all finger tips close to each other in a ring (landmark version for classifySign)
function isOLm(lm: SLPoint[]): boolean {
  const hs = handSize(lm)
  const tipDist = (d2(lm[4], lm[8]) + d2(lm[4], lm[12]) + d2(lm[8], lm[12])) / 3
  return tipDist < hs * 0.28 && !isExt(lm, 8, 7, 6, 5) && !isExt(lm, 12, 11, 10, 9)
}

// ─── Feature extraction (continuous, calibration-independent) ─────────────────
export function extractFeatures(lm: SLPoint[]): FrameFeatures {
  const hs = handSize(lm)
  if (hs < 0.001) return { curlI:0,curlM:0,curlR:0,curlP:0,sIM:0,sIP:0,sMR:0,thumbDist:0,thumbDy:0,t04:1,t08:1,t12:1,t16:1,palmCross:0,swScore:0 }
  const curlI = curl(lm, 8, 7, 6, 5)
  const curlM = curl(lm, 12, 11, 10, 9)
  const curlR = curl(lm, 16, 15, 14, 13)
  const curlP = curl(lm, 20, 19, 18, 17)
  const sIM = d2(lm[8], lm[12]) / hs
  const sIP = d2(lm[8], lm[20]) / hs
  const sMR = d2(lm[12], lm[16]) / hs
  const thumbDist = d2(lm[4], lm[5]) / hs
  const thumbDy = (lm[2].y - lm[4].y) / hs
  const t04 = d2(lm[4], lm[8]) / hs
  const t08 = d2(lm[4], lm[12]) / hs
  const t12 = d2(lm[4], lm[16]) / hs   // thumb to ring tip
  const t16 = d2(lm[4], lm[20]) / hs
  const v1x = lm[5].x - lm[0].x, v1y = lm[5].y - lm[0].y
  const v2x = lm[17].x - lm[0].x, v2y = lm[17].y - lm[0].y
  const cross = v1x * v2y - v1y * v2x
  const mag = Math.sqrt((v1x**2 + v1y**2) * (v2x**2 + v2y**2))
  const palmCross = mag > 0.001 ? cross / mag : 0
  const dx = Math.abs(lm[8].x - lm[5].x), dy = Math.abs(lm[8].y - lm[5].y)
  const swScore = dx / Math.max(dx + dy, 0.001)
  return { curlI, curlM, curlR, curlP, sIM, sIP, sMR, thumbDist, thumbDy, t04, t08, t12, t16, palmCross, swScore }
}

// Classify from already-averaged FrameFeatures (more stable than per-frame classification)
function classifyFromAvg(f: FrameFeatures): SignMatch {
  const ext = _cal.extThreshold
  const crld = _cal.curlThreshold
  const hL = _cal.halfLow
  const hH = _cal.halfHigh
  const ss = _cal.spreadScale

  // Derive boolean states from averaged continuous features
  const T = f.thumbDist > (0.30 / ss)
  const I = f.curlI < ext
  const M = f.curlM < ext
  const R = f.curlR < ext
  const P = f.curlP < ext

  const Ih = f.curlI >= hL && f.curlI < hH
  const Mh = f.curlM >= hL && f.curlM < hH
  const Rh = f.curlR >= hL && f.curlR < hH

  const Ics = f.curlI >= crld
  const Mcs = f.curlM >= crld
  const Rcs = f.curlR >= crld
  const Pcs = f.curlP >= crld

  const Ic = !I; const Mc = !M; const Rc = !R; const Pc = !P

  const td: "up" | "down" | "side" = f.thumbDy > 0.06 ? "up" : f.thumbDy < -0.06 ? "down" : "side"
  const pf = f.palmCross > 0.04
  const sw = f.swScore > 0.45

  // Use per-user spread scale
  const sIM = f.sIM * ss
  const sIP = f.sIP * ss

  const t04 = f.t04 < (0.25 / ss)
  const t08 = f.t08 < (0.25 / ss)
  const t12 = f.t12 < (0.25 / ss)   // thumb ≈ ring tip
  const t16 = f.t16 < (0.25 / ss)
  const t06 = f.t04 < (0.30 / ss)  // slightly larger radius for T sign check

  // Ambiguity guard: require at least 1 finger clearly definitive
  // (< 2 was incorrectly filtering out half-curled signs like C, E, M, N, X)
  const definitiveCount =
    (f.curlI < ext * 0.7 || f.curlI > crld * 0.85 || (f.curlI > hL + 0.04 && f.curlI < hH - 0.04) ? 1 : 0) +
    (f.curlM < ext * 0.7 || f.curlM > crld * 0.85 || (f.curlM > hL + 0.04 && f.curlM < hH - 0.04) ? 1 : 0) +
    (f.curlR < ext * 0.7 || f.curlR > crld * 0.85 || (f.curlR > hL + 0.04 && f.curlR < hH - 0.04) ? 1 : 0) +
    (f.curlP < ext * 0.7 || f.curlP > crld * 0.85 || (f.curlP > hL + 0.04 && f.curlP < hH - 0.04) ? 1 : 0)
  if (definitiveCount < 1) return { sign: "", signText: "", confidence: 0, category: "none" }

  void t06  // used implicitly for T-sign thumb-under-index check
  void Ic; void Mc; void Rc; void Pc

  // ── TIER 1: HIGHLY DISTINCTIVE PHRASES ──
  if (T && I && Mcs && Rcs && P && sIP > 0.25)
    return { sign: "🤟 I Love You", signText: "I love you", confidence: 95, category: "phrase" }
  if (T && Ics && Mcs && Rcs && P && sIP > 0.30)
    return { sign: "🤙 Call Me", signText: "Call me", confidence: 93, category: "phrase" }
  if (!T && I && Mcs && Rcs && P && sIP > 0.25)
    return { sign: "🤘 Rock On", signText: "Rock on", confidence: 91, category: "phrase" }
  if (t04 && !I && M && R && P && f.curlI > ext)
    return { sign: "👌 OK", signText: "OK", confidence: 93, category: "phrase" }
  if (T && Ics && Mcs && Rcs && Pcs && td === "up")
    return { sign: "👍 Yes", signText: "Yes", confidence: 96, category: "phrase" }
  if (T && Ics && Mcs && Rcs && Pcs && td === "down")
    return { sign: "👎 No", signText: "No", confidence: 95, category: "phrase" }

  // ── TIER 2: FULL-HAND OPEN SIGNS ──
  if (!T && I && M && Rcs && Pcs && sIM > 0.22 && !sw)
    return { sign: "✌️ Peace", signText: "Peace", confidence: 92, category: "phrase" }
  // Hello — all spread wide (big sIP)
  if (T && I && M && R && P && sIM >= 0.22 && sIP > 0.35)
    return { sign: "👋 Hello", signText: "Hello", confidence: 91, category: "phrase" }
  // Thank You — all together flat, palm camera-facing, thumb up
  if (T && I && M && R && P && pf && sIM < 0.14 && f.thumbDy > 0.05)
    return { sign: "🙏 Thank You", signText: "Thank you", confidence: 88, category: "phrase" }
  // Stop — palm facing, moderate spread
  if (T && I && M && R && P && pf && sIM >= 0.14)
    return { sign: "✋ Stop", signText: "Stop", confidence: 89, category: "phrase" }
  // Wait — flat open palm facing away
  if (T && I && M && R && P && !pf && sIM < 0.20)
    return { sign: "🖐️ Wait", signText: "Wait", confidence: 82, category: "phrase" }

  // ── TIER 3: NUMBERS ──
  // 0 — O shape formed by all fingers meeting thumb tip
  if (f.t04 < 0.20 / ss && Ics && Mcs && Rcs && Pcs && f.curlI > crld * 0.7)
    return { sign: "0️⃣ Zero", signText: "0", confidence: 85, category: "number" }
  if (!T && I && Mcs && Rcs && Pcs && !sw && f.curlI < ext * 0.8)
    return { sign: "1️⃣ One", signText: "1", confidence: 90, category: "number" }
  if (T && I && M && R && P && sIM > 0.20 && sIP > 0.35)
    return { sign: "5️⃣ Five", signText: "5", confidence: 88, category: "number" }
  // 10 — thumb up, hand shakes (we detect the static pose: thumb up open)
  if (T && I && M && R && P && pf && sIM > 0.15 && td === "up")
    return { sign: "🔟 Ten", signText: "10", confidence: 80, category: "number" }
  if (!T && I && M && R && P && pf && sIM < 0.28)
    return { sign: "4️⃣ Four", signText: "4", confidence: 86, category: "number" }
  if (!T && I && M && R && Pcs && !sw)
    return { sign: "3️⃣ Three", signText: "3", confidence: 84, category: "number" }
  if (t16 && I && M && R && f.curlP > ext)
    return { sign: "6️⃣ Six", signText: "6", confidence: 82, category: "number" }
  if (t12 && I && M && !R && P && f.curlR > ext)
    return { sign: "7️⃣ Seven", signText: "7", confidence: 81, category: "number" }
  if (t08 && I && !M && R && P && f.curlM > ext)
    return { sign: "8️⃣ Eight", signText: "8", confidence: 80, category: "number" }
  if (t04 && !I && !M && R && P && f.curlI > ext && f.curlM > ext)
    return { sign: "9️⃣ Nine", signText: "9", confidence: 79, category: "number" }
  if (!T && I && M && Rcs && Pcs && sIM < 0.18 && !sw)
    return { sign: "2️⃣ Two", signText: "2", confidence: 86, category: "number" }

  // ── TIER 4: DISTINCTIVE LETTERS ──
  if (T && I && Mcs && Rcs && Pcs && td === "side" && !sw && f.curlI < ext * 0.8)
    return { sign: "L", signText: "L", confidence: 87, category: "letter" }
  if (T && Ics && Mcs && Rcs && P && f.curlI > crld * 0.85 && f.curlM > crld * 0.85 && f.curlR > crld * 0.85)
    return { sign: "Y", signText: "Y", confidence: 83, category: "letter" }
  if (!T && Ics && Mcs && Rcs && P && !sw && f.curlI > crld * 0.85)
    return { sign: "I", signText: "I", confidence: 85, category: "letter" }
  if (T && I && Mcs && Rcs && Pcs && sw && td === "side" && f.curlI < ext * 0.8)
    return { sign: "G", signText: "G", confidence: 74, category: "letter" }
  if (!T && I && t08 && Rcs && Pcs && f.curlI < ext * 0.8 && f.curlM > ext)
    return { sign: "D", signText: "D", confidence: 76, category: "letter" }
  if (T && I && M && Rcs && Pcs && td === "up" && sIM > 0.10 && sIM < 0.24)
    return { sign: "K", signText: "K", confidence: 75, category: "letter" }
  if (!T && I && M && R && Pcs && sIM > 0.14)
    return { sign: "W", signText: "W", confidence: 77, category: "letter" }
  // F — thumb+index form tight circle (t04 small), middle+ring+pinky all extended upright, fingers close
  if (t04 && f.curlI > ext && M && R && P && sIM < 0.16 && !sw)
    return { sign: "F", signText: "F", confidence: 76, category: "letter" }

  // ── TIER 5: TWO-FINGER COMBOS ──
  if (!T && I && M && Rcs && Pcs && sw && f.curlI < ext * 0.9 && f.curlM < ext * 0.9)
    return { sign: "H", signText: "H", confidence: 75, category: "letter" }
  if (!T && I && M && Rcs && Pcs && Math.abs(f.sIM - 0) < 0.09 && !sw)
    return { sign: "R", signText: "R", confidence: 76, category: "letter" }
  if (!T && I && M && Rcs && Pcs && sIM < 0.11 && !sw)
    return { sign: "U", signText: "U", confidence: 78, category: "letter" }
  if (!T && I && M && Rcs && Pcs && sIM >= 0.17 && sIM < 0.22 && !sw)
    return { sign: "V", signText: "V", confidence: 79, category: "letter" }

  // ── TIER 6: SHAPE-BASED LETTERS ──
  if (isO(f))
    return { sign: "O", signText: "O", confidence: 76, category: "letter" }
  if (!T && I && M && R && P && !pf && sIM < 0.15)
    return { sign: "B", signText: "B", confidence: 78, category: "letter" }
  if (!T && !I && !M && !R && !P && Ih && Mh && Rh && f.curlI > hL && f.curlI < hH * 0.95)
    return { sign: "C", signText: "C", confidence: 70, category: "letter" }

  // ── TIER 7: AMBIGUOUS LETTERS ──
  if (!T && Ih && Mh && Rh && Rcs && Pcs && pf && !I && !M && sIM < 0.14)
    return { sign: "E", signText: "E", confidence: 70, category: "letter" }
  if (!T && Ih && Mh && Rh && Pcs && pf && f.curlI > hL && f.curlM > hL && f.curlR > hL)
    return { sign: "M", signText: "M", confidence: 70, category: "letter" }
  if (!T && Ih && Mh && Rcs && Pcs && pf && f.curlI > hL && f.curlM > hL)
    return { sign: "N", signText: "N", confidence: 70, category: "letter" }
  if (T && Ih && Mcs && Rcs && Pcs && td === "up" && f.t04 < 0.30 / ss)
    return { sign: "T", signText: "T", confidence: 72, category: "letter" }
  if (!T && Ih && Mcs && Rcs && Pcs && f.curlI > hL && f.curlI < hH * 0.92)
    return { sign: "X", signText: "X", confidence: 73, category: "letter" }

  // ── TIER 8: FIST VARIANTS ──
  if (!T && Ics && Mcs && Rcs && Pcs && pf)
    return { sign: "🙏 Sorry", signText: "Sorry", confidence: 72, category: "phrase" }
  if (!T && Ics && Mcs && Rcs && Pcs && !pf)
    return { sign: "✊ Power", signText: "Power", confidence: 70, category: "phrase" }

  // ── TIER 9: THUMB FIST ──
  if (T && Ics && Mcs && Rcs && Pcs && td === "side")
    return { sign: "A", signText: "A", confidence: 74, category: "letter" }
  if (T && Ics && Mcs && Rcs && Pcs && td !== "side")
    return { sign: "S", signText: "S", confidence: 70, category: "letter" }

  return { sign: "", signText: "", confidence: 0, category: "none" }
}

// O-shape check using feature values instead of landmarks
function isO(f: FrameFeatures): boolean {
  return f.t04 < 0.28 && f.t08 < 0.35 && f.curlI > 0.25 && f.curlM > 0.25
}

// ─── Sign classifier ──────────────────────────────────────────────────────────
// Ordered most-to-least distinctive to prevent false matches.
// Each rule is EXCLUSIVE of previous rules — no overlapping conditions.

export type SignMatch = { sign: string; signText: string; confidence: number; category: "phrase" | "number" | "letter" | "none" }

export function classifySign(lm: SLPoint[]): SignMatch {
  if (!lm || lm.length < 21) return { sign: "", signText: "", confidence: 0, category: "none" }

  // ── Core finger state: extended / half / strictly-curled ─────────────────
  const T  = thumbOut(lm)
  const I  = isExt(lm, 8, 7, 6, 5)
  const M  = isExt(lm, 12, 11, 10, 9)
  const R  = isExt(lm, 16, 15, 14, 13)
  const P  = isExt(lm, 20, 19, 18, 17)

  const Ih = isHalf(lm, 8, 7, 6, 5)
  const Mh = isHalf(lm, 12, 11, 10, 9)
  const Rh = isHalf(lm, 16, 15, 14, 13)

  // Strict curl (≥0.62) — finger is definitively folded, not just "not extended"
  const Ics = isCurled(lm, 8, 7, 6, 5)
  const Mcs = isCurled(lm, 12, 11, 10, 9)
  const Rcs = isCurled(lm, 16, 15, 14, 13)
  const Pcs = isCurled(lm, 20, 19, 18, 17)

  // "not extended" = half OR curled
  const Ic = !I  // used in Y, Call Me
  const Mc = !M  // used in ILY, Rock On
  const Rc = !R  // used in Peace, 2, H, R, U, V, K, W (via Rcs fallthrough)
  const Pc = !P  // used in 1, L, G, D, K, W (via Pcs fallthrough)
  void Ic; void Mc; void Rc; void Pc

  const td  = thumbDir(lm)
  const pf  = palmFacingCamera(lm)
  const sw  = handSideways(lm)

  const t04 = thumbTouches(lm, 8)    // thumb ≈ index tip
  const t08 = thumbTouches(lm, 12)   // thumb ≈ middle tip
  const t16 = thumbTouches(lm, 20)   // thumb ≈ pinky tip

  const sIM = spread(lm, 8, 12)   // index–middle
  const sIP = spread(lm, 8, 20)   // index–pinky
  const sMR = spread(lm, 12, 16)  // middle–ring (reserved for future use)
  void sMR

  // Raw curl values for fine-grained checks
  const curlI = curl(lm, 8, 7, 6, 5)
  const curlM = curl(lm, 12, 11, 10, 9)
  const curlR = curl(lm, 16, 15, 14, 13)
  const curlP = curl(lm, 20, 19, 18, 17)

  // ── AMBIGUITY GUARD: if no clear pattern, bail early ──────────────────────
  // A "resting" hand has mixed curl levels and no dominant feature.
  // Count how many fingers are clearly in a definitive state (fully ext or fully curled)
  // Count clearly definitive fingers: extended, curled, OR clearly in half-curl zone
  const hL = _cal.halfLow, hH = _cal.halfHigh
  const definitiveCount =
    (curlI < 0.25 || curlI > 0.70 || (curlI > hL + 0.04 && curlI < hH - 0.04) ? 1 : 0) +
    (curlM < 0.25 || curlM > 0.70 || (curlM > hL + 0.04 && curlM < hH - 0.04) ? 1 : 0) +
    (curlR < 0.25 || curlR > 0.70 || (curlR > hL + 0.04 && curlR < hH - 0.04) ? 1 : 0) +
    (curlP < 0.25 || curlP > 0.70 || (curlP > hL + 0.04 && curlP < hH - 0.04) ? 1 : 0)
  if (definitiveCount < 1)
    return { sign: "", signText: "", confidence: 0, category: "none" }

  // ── TIER 1: HIGHLY DISTINCTIVE PHRASES ────────────────────────────────────

  if (T && I && Mcs && Rcs && P && sIP > 0.25)
    return { sign: "🤟 I Love You", signText: "I love you", confidence: 95, category: "phrase" }
  if (T && Ics && Mcs && Rcs && P && sIP > 0.30)
    return { sign: "🤙 Call Me", signText: "Call me", confidence: 93, category: "phrase" }
  if (!T && I && Mcs && Rcs && P && sIP > 0.25)
    return { sign: "🤘 Rock On", signText: "Rock on", confidence: 91, category: "phrase" }
  if (t04 && !I && M && R && P && curlI > 0.40)
    return { sign: "👌 OK", signText: "OK", confidence: 93, category: "phrase" }
  if (T && Ics && Mcs && Rcs && Pcs && td === "up")
    return { sign: "👍 Yes", signText: "Yes", confidence: 96, category: "phrase" }
  if (T && Ics && Mcs && Rcs && Pcs && td === "down")
    return { sign: "👎 No", signText: "No", confidence: 95, category: "phrase" }

  // ── TIER 2: FULL-HAND OPEN SIGNS ──────────────────────────────────────────

  if (!T && I && M && Rcs && Pcs && sIM > 0.22 && !sw)
    return { sign: "✌️ Peace", signText: "Peace", confidence: 92, category: "phrase" }
  // Hello — all spread wide (sIP > 0.35 distinguishes from Stop)
  if (T && I && M && R && P && sIM >= 0.22 && sIP > 0.35)
    return { sign: "👋 Hello", signText: "Hello", confidence: 91, category: "phrase" }
  // Thank You — fingers together, palm facing, thumb pointing up
  if (T && I && M && R && P && pf && sIM < 0.14 && td === "up")
    return { sign: "🙏 Thank You", signText: "Thank you", confidence: 88, category: "phrase" }
  // Stop — palm facing, moderate-to-wide spread
  if (T && I && M && R && P && pf && sIM >= 0.14)
    return { sign: "✋ Stop", signText: "Stop", confidence: 89, category: "phrase" }
  // Wait — flat open palm facing away from camera
  if (T && I && M && R && P && !pf && sIM < 0.20)
    return { sign: "🖐️ Wait", signText: "Wait", confidence: 84, category: "phrase" }

  // ── TIER 3: NUMBERS ───────────────────────────────────────────────────────

  // 0 — all fingertips meeting thumb (tight O)
  if (t04 && Ics && Mcs && Rcs && Pcs && curlI > 0.40)
    return { sign: "0️⃣ Zero", signText: "0", confidence: 85, category: "number" }
  // 1 — index only, rest curled
  if (!T && I && Mcs && Rcs && Pcs && !sw && curlI < 0.30)
    return { sign: "1️⃣ One", signText: "1", confidence: 90, category: "number" }
  // 5 — all spread wide
  if (T && I && M && R && P && sIM > 0.20 && sIP > 0.35)
    return { sign: "5️⃣ Five", signText: "5", confidence: 88, category: "number" }
  // 10 — thumb up with open hand, palm facing
  if (T && I && M && R && P && pf && sIM > 0.15 && td === "up")
    return { sign: "🔟 Ten", signText: "10", confidence: 80, category: "number" }
  // 4 — four fingers, no thumb
  if (!T && I && M && R && P && pf && sIM < 0.28)
    return { sign: "4️⃣ Four", signText: "4", confidence: 86, category: "number" }
  // 3
  if (!T && I && M && R && Pcs && !sw)
    return { sign: "3️⃣ Three", signText: "3", confidence: 84, category: "number" }
  // 6
  if (t16 && I && M && R && curlP > 0.35)
    return { sign: "6️⃣ Six", signText: "6", confidence: 82, category: "number" }
  // 7
  const t_ring = d2(lm[4], lm[16]) / handSize(lm) < 0.25
  if (t_ring && I && M && !R && P && curlR > 0.38)
    return { sign: "7️⃣ Seven", signText: "7", confidence: 81, category: "number" }
  // 8
  if (t08 && I && !M && R && P && curlM > 0.40)
    return { sign: "8️⃣ Eight", signText: "8", confidence: 80, category: "number" }
  // 9
  if (t04 && !I && !M && R && P && curlI > 0.35 && curlM > 0.35)
    return { sign: "9️⃣ Nine", signText: "9", confidence: 79, category: "number" }
  // 2
  if (!T && I && M && Rcs && Pcs && sIM < 0.18 && !sw)
    return { sign: "2️⃣ Two", signText: "2", confidence: 86, category: "number" }

  // ── TIER 4: ASL LETTERS — DISTINCTIVE ─────────────────────────────────────

  // L — index UP + thumb SIDE — clear L-shape, middle/ring/pinky tightly curled
  if (T && I && Mcs && Rcs && Pcs && td === "side" && !sw && curlI < 0.30)
    return { sign: "L", signText: "L", confidence: 87, category: "letter" }

  // Y — thumb+pinky out (looser than Call Me: sIP not enforced strictly)
  if (T && Ics && Mcs && Rcs && P && curlI > 0.50 && curlM > 0.50 && curlR > 0.50)
    return { sign: "Y", signText: "Y", confidence: 83, category: "letter" }

  // I (letter) — pinky ONLY up, rest strictly curled, no thumb
  if (!T && Ics && Mcs && Rcs && P && !sw && curlI > 0.55)
    return { sign: "I", signText: "I", confidence: 85, category: "letter" }

  // G — index sideways + thumb side — gun shape horizontal
  if (T && I && Mcs && Rcs && Pcs && sw && td === "side" && curlI < 0.35)
    return { sign: "G", signText: "G", confidence: 74, category: "letter" }

  // D — index UP + thumb TOUCHES middle, ring+pinky strictly curled
  if (!T && I && t08 && Rcs && Pcs && curlI < 0.32 && curlM > 0.40)
    return { sign: "D", signText: "D", confidence: 76, category: "letter" }

  // K — index+middle up, THUMB between them, moderate spread
  if (T && I && M && Rcs && Pcs && td === "up" && sIM > 0.10 && sIM < 0.24)
    return { sign: "K", signText: "K", confidence: 75, category: "letter" }

  // W — index+middle+ring SPREAD, pinky strictly curled, no thumb
  if (!T && I && M && R && Pcs && sIM > 0.14)
    return { sign: "W", signText: "W", confidence: 77, category: "letter" }

  // F — thumb+index circle (t04), middle+ring+pinky extended close together (no spread)
  if (t04 && curlI > 0.35 && M && R && P && sIM < 0.16 && !sw)
    return { sign: "F", signText: "F", confidence: 76, category: "letter" }

  // ── TIER 5: ASL LETTERS — TWO-FINGER COMBOS ───────────────────────────────

  // H — index+middle pointing SIDEWAYS, ring+pinky strictly curled
  if (!T && I && M && Rcs && Pcs && sw && curlI < 0.38 && curlM < 0.38)
    return { sign: "H", signText: "H", confidence: 75, category: "letter" }

  // R — index+middle CROSSED (very close or overlapping)
  if (!T && I && M && Rcs && Pcs && fingersCrossed(lm) && !sw)
    return { sign: "R", signText: "R", confidence: 76, category: "letter" }

  // U — index+middle very TIGHT together upright (tighter than Two)
  if (!T && I && M && Rcs && Pcs && sIM < 0.11 && !sw)
    return { sign: "U", signText: "U", confidence: 78, category: "letter" }

  // V — index+middle MODERATELY spread (17–22%), ring+pinky strictly curled
  if (!T && I && M && Rcs && Pcs && sIM >= 0.17 && sIM < 0.22 && !sw)
    return { sign: "V", signText: "V", confidence: 79, category: "letter" }

  // ── TIER 6: SHAPE-BASED LETTERS ───────────────────────────────────────────

  // O — all tips pinched together in a ring
  if (isOLm(lm))
    return { sign: "O", signText: "O", confidence: 76, category: "letter" }

  // B — 4 fingers TIGHT together extended, thumb folded in, palm AWAY
  if (!T && I && M && R && P && !pf && sIM < 0.15)
    return { sign: "B", signText: "B", confidence: 78, category: "letter" }

  // C — all fingers moderately curved in C-shape (half-curled), thumb also curved
  if (!T && !I && !M && !R && !P && Ih && Mh && Rh && curlI > 0.32 && curlI < 0.72)
    return { sign: "C", signText: "C", confidence: 70, category: "letter" }

  // ── TIER 7: AMBIGUOUS LETTERS — need extra discrimination ─────────────────

  // E — all 4 fingers TIGHTLY half-bent, ring+pinky strictly curled, palm facing, no spread
  if (!T && Ih && Mh && Rh && Rcs && Pcs && pf && !I && !M && sIM < 0.14)
    return { sign: "E", signText: "E", confidence: 70, category: "letter" }

  // M — index+middle+ring HALF-curled (over thumb), pinky STRICTLY curled, palm facing
  if (!T && Ih && Mh && Rh && Pcs && pf && curlI > 0.32 && curlM > 0.32 && curlR > 0.32)
    return { sign: "M", signText: "M", confidence: 70, category: "letter" }

  // N — index+middle HALF-curled, ring+pinky STRICTLY curled, palm facing
  if (!T && Ih && Mh && Rcs && Pcs && pf && curlI > 0.32 && curlM > 0.32)
    return { sign: "N", signText: "N", confidence: 70, category: "letter" }

  // T — thumb tucked under BENT index, rest STRICTLY curled
  if (T && Ih && Mcs && Rcs && Pcs && td === "up" && thumbTouches(lm, 6))
    return { sign: "T", signText: "T", confidence: 72, category: "letter" }

  // X — index CLEARLY hooked (half-curled 0.35–0.65), rest STRICTLY curled
  if (!T && Ih && Mcs && Rcs && Pcs && curlI > 0.35 && curlI < 0.65)
    return { sign: "X", signText: "X", confidence: 73, category: "letter" }

  // ── TIER 8: FIST VARIANTS (most ambiguous — last resort) ──────────────────

  // 🙏 Sorry — STRICTLY curled fist, palm clearly FACING camera
  if (!T && Ics && Mcs && Rcs && Pcs && pf)
    return { sign: "🙏 Sorry", signText: "Sorry", confidence: 72, category: "phrase" }

  // ✊ Power — STRICTLY curled fist, palm clearly AWAY from camera
  if (!T && Ics && Mcs && Rcs && Pcs && !pf)
    return { sign: "✊ Power", signText: "Power", confidence: 70, category: "phrase" }

  // ── TIER 9: THUMB FIST (A/S last since most confused) ─────────────────────

  // A — thumb to SIDE, all 4 fingers strictly curled
  if (T && Ics && Mcs && Rcs && Pcs && td === "side")
    return { sign: "A", signText: "A", confidence: 74, category: "letter" }

  // S — thumb NOT side (forward/up), all 4 strictly curled
  if (T && Ics && Mcs && Rcs && Pcs && td !== "side")
    return { sign: "S", signText: "S", confidence: 70, category: "letter" }

  return { sign: "", signText: "", confidence: 0, category: "none" }
}

// ─── Sign-to-text helpers ─────────────────────────────────────────────────────

export function signToText(sign: string): string {
  return SIGN_TEXT[sign] ?? sign.replace(/^[\p{Emoji}\s]+/u, "").replace(/\s+/g, " ").trim()
}

// Build readable transcript from committed tokens
function buildReadable(tokens: string[]): string {
  if (!tokens.length) return ""
  // Merge consecutive single letters into WORDS
  const out: string[] = []
  let letterRun = ""
  for (const tok of tokens) {
    const txt = signToText(tok)
    if (txt.length === 1 && /[A-Z0-9]/.test(txt)) {
      letterRun += txt
    } else {
      if (letterRun) { out.push(letterRun); letterRun = "" }
      out.push(txt)
    }
  }
  if (letterRun) out.push(letterRun)
  return out.join(" ")
}

// ─── MediaPipe Hands singleton (CDN, no npm) ───────────────────────────────────

const MP_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915"
const MP_CDN_FALLBACK = "https://unpkg.com/@mediapipe/hands@0.4.1646424915"

interface HandsResults {
  multiHandLandmarks?: Array<Array<{ x: number; y: number; z: number }>>
  multiHandedness?: Array<{ label: string; score: number }>
}

interface HandsModel {
  setOptions(opts: Record<string, unknown>): void
  onResults(cb: (r: HandsResults) => void): void
  send(opts: { image: HTMLVideoElement }): Promise<void>
  close?(): void
}

interface MPWindow extends Window {
  Hands?: new (cfg: { locateFile: (f: string) => string }) => HandsModel
}

let _hands: HandsModel | null = null
let _handsLoading: Promise<HandsModel> | null = null

function loadScript(src: string, timeout = 14000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return }
    const s = document.createElement("script")
    s.src = src
    s.crossOrigin = "anonymous"
    const timer = setTimeout(() => { s.remove(); reject(new Error(`Timeout: ${src}`)) }, timeout)
    s.onload  = () => { clearTimeout(timer); resolve() }
    s.onerror = () => { clearTimeout(timer); s.remove(); reject(new Error(`Failed: ${src}`)) }
    document.head.appendChild(s)
  })
}

async function getHandsModel(): Promise<HandsModel> {
  if (_hands) return _hands
  if (_handsLoading) return _handsLoading

  _handsLoading = (async () => {
    try {
      await loadScript(`${MP_CDN}/hands.js`)
    } catch {
      console.warn("[SignLang] Primary CDN failed, trying fallback…")
      await loadScript(`${MP_CDN_FALLBACK}/hands.js`)
    }

    const W = window as MPWindow
    if (!W.Hands) throw new Error("MediaPipe Hands not on window")

    const h = new W.Hands({ locateFile: (f) => `${MP_CDN}/${f}` })
    h.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,           // 1 = better landmark accuracy (worth the speed cost)
      minDetectionConfidence: 0.50, // balanced: catches more signs without too many false detections
      minTrackingConfidence: 0.50,  // higher = more stable tracking
    })
    _hands = h
    return h
  })()

  return _handsLoading
}

export function preloadHandsModel(): void {
  if (typeof window === "undefined") return
  getHandsModel().catch(() => { /* silent preload */ })
}

// ─── Hook ──────────────────────────────────────────────────────────────────────

export function useSignLanguage(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  active: boolean
) {
  const [result, setResult] = useState<SignLanguageResult>({
    sign: "", signText: "", confidence: 0, hands: [],
    currentWord: "", transcript: "", stableProgress: 0,
  })
  const [modelsReady, setModelsReady]   = useState(false)
  const [error,       setError]         = useState<string | null>(null)

  // Refs for all mutable detection state (no re-renders on each frame)
  // Per-handedness feature buffers: averaged before classification for stability
  const featBufRef          = useRef<{ Left: FrameFeatures[]; Right: FrameFeatures[] }>({ Left: [], Right: [] })
  const stableSignRef       = useRef("")
  const stableStartRef      = useRef(0)
  const lastCommittedRef    = useRef("")
  const lastCommitTimeRef   = useRef(0)
  const lastSeenRef         = useRef(0)
  const committedTokensRef  = useRef<string[]>([])    // all committed sign labels
  const currentGroupRef     = useRef<string[]>([])    // tokens in current word-group
  const latestHandsRef      = useRef<SLHand[]>([])
  const cancelRef           = useRef(false)
  const rafRef              = useRef<ReturnType<typeof setTimeout> | null>(null)

  const processFrame = useCallback(() => {
    const hands = latestHandsRef.current
    const now   = Date.now()

    const FEAT_BUF   = 6     // frames to average per hand
    const STABLE_MS  = 550   // hold this long to commit (faster response)
    const LOCKOUT_MS = 750   // min gap between different-sign commits
    const GAP_MS     = 1800  // pause → flush word group
    const SENT_MS    = 4000  // long pause → sentence break

    if (!hands.length) {
      // No hand detected — clear feature buffers, handle gap/sentence
      featBufRef.current = { Left: [], Right: [] }
      stableSignRef.current = ""
      const timeSince = now - lastSeenRef.current

      if (currentGroupRef.current.length > 0 && timeSince > GAP_MS) {
        committedTokensRef.current.push(...currentGroupRef.current)
        currentGroupRef.current  = []
        lastCommittedRef.current = ""
      }
      if (timeSince > SENT_MS && committedTokensRef.current.length > 0) {
        const last = committedTokensRef.current[committedTokensRef.current.length - 1]
        if (last !== "|") committedTokensRef.current.push("|")
      }
      const fullReadable = buildReadable(committedTokensRef.current.filter(t => t !== "|")).replace(/\s+/g, " ").trim()
      setResult({ sign: "", signText: "", confidence: 0, hands: [],
        currentWord: buildReadable(currentGroupRef.current), transcript: fullReadable, stableProgress: 0 })
      return
    }

    // ── Extract & buffer features per hand, classify from averaged features ──
    let rawSign = "", rawConf = 0, rawText = ""

    for (const hand of hands) {
      const side = hand.handedness  // "Left" | "Right"
      const f = extractFeatures(hand.landmarks)
      const buf = featBufRef.current[side]
      buf.push(f)
      if (buf.length > FEAT_BUF) buf.shift()

      // Need at least 3 frames to average meaningfully
      if (buf.length < 3) continue

      const avgF = avgFeatures(buf)
      const match = classifyFromAvg(avgF)
      if (match.confidence <= 60) continue

      // Apply personal calibration profile boost if available
      let conf = match.confidence
      const profile = _cal.signProfiles[match.sign]
      if (profile) {
        const boost = matchSignProfile(avgF, profile)
        conf = Math.min(100, Math.round(conf * (0.55 + boost * 0.55)))
      }

      if (conf > rawConf) {
        rawSign = match.sign
        rawConf = conf
        rawText = match.signText
      }
    }

    // ── Stability: require sign held for STABLE_MS before committing ──
    if (rawSign && rawConf > 60) {
      lastSeenRef.current = now

      if (rawSign !== stableSignRef.current) {
        stableSignRef.current  = rawSign
        stableStartRef.current = now
      }

      const heldMs   = now - stableStartRef.current
      const progress = Math.min(1, heldMs / STABLE_MS)

      // Same-sign lockout: 3.5s prevents re-committing same sign repeatedly
      const sameLockout = rawSign === lastCommittedRef.current ? 3500 : LOCKOUT_MS
      const canCommit   = heldMs >= STABLE_MS && now - lastCommitTimeRef.current > sameLockout

      if (canCommit) {
        currentGroupRef.current.push(rawSign)
        lastCommittedRef.current  = rawSign
        lastCommitTimeRef.current = now
      }

      const groupReadable = buildReadable(currentGroupRef.current)
      const fullReadable  = buildReadable(committedTokensRef.current.filter(t => t !== "|"))
        .replace(/\s+/g, " ").trim()

      setResult({
        sign: rawSign, signText: rawText, confidence: rawConf, hands,
        currentWord: groupReadable, transcript: fullReadable, stableProgress: progress,
      })

    } else {
      // Sign lost / confidence too low
      stableSignRef.current = ""
      const timeSince = now - lastSeenRef.current

      if (currentGroupRef.current.length > 0 && timeSince > GAP_MS) {
        committedTokensRef.current.push(...currentGroupRef.current)
        currentGroupRef.current  = []
        lastCommittedRef.current = ""
      }
      if (timeSince > SENT_MS && committedTokensRef.current.length > 0) {
        const last = committedTokensRef.current[committedTokensRef.current.length - 1]
        if (last !== "|") committedTokensRef.current.push("|")
      }

      const groupReadable = buildReadable(currentGroupRef.current)
      const fullReadable  = buildReadable(committedTokensRef.current.filter(t => t !== "|"))
        .replace(/\s+/g, " ").trim()

      setResult({
        sign: "", signText: "", confidence: 0, hands,
        currentWord: groupReadable, transcript: fullReadable, stableProgress: 0,
      })
    }
  }, [])

  useEffect(() => {
    if (!active) {
      cancelRef.current = true
      if (rafRef.current) clearTimeout(rafRef.current)
      return
    }
    cancelRef.current = false

    const run = async () => {
      let model: HandsModel
      try {
        model = await getHandsModel()
      } catch (e) {
        console.error("[SignLang] Model load failed:", e)
        setError("Could not load hand model — check your internet connection and refresh.")
        return
      }
      if (cancelRef.current) return

      model.onResults((res) => {
        const lmArr = res.multiHandLandmarks ?? []
        const hArr  = res.multiHandedness   ?? []
        latestHandsRef.current = lmArr.map((lm, i) => ({
          landmarks:  lm.map(p => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
          handedness: (hArr[i]?.label === "Left" ? "Right" : "Left") as "Left" | "Right",
          score:      hArr[i]?.score ?? 1,
        }))
      })

      setModelsReady(true)

      let sending = false
      const loop = () => {
        if (cancelRef.current) return
        rafRef.current = setTimeout(loop, 16) // ~60fps poll; rAF not usable with async send
        if (sending) return
        const v = videoRef.current
        if (!v || v.readyState < 2 || v.paused) return
        sending = true
        model.send({ image: v })
          .then(() => processFrame())
          .catch(() => {})
          .finally(() => { sending = false })
      }
      loop()
    }

    run()
    return () => { cancelRef.current = true; if (rafRef.current) clearTimeout(rafRef.current) }
  }, [active, videoRef, processFrame])

  const clearTranscript = useCallback(() => {
    committedTokensRef.current  = []
    currentGroupRef.current     = []
    featBufRef.current          = { Left: [], Right: [] }
    lastCommittedRef.current    = ""
    stableSignRef.current       = ""
    setResult(p => ({ ...p, sign: "", signText: "", confidence: 0, currentWord: "", transcript: "", stableProgress: 0 }))
  }, [])

  return { result, modelsReady, error, clearTranscript }
}
