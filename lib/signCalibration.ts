"use client"

const STORAGE_KEY = "wellness-sign-calibration-v3"
export const SAMPLES_NEEDED = 24

export type FrameFeatures = {
  curlI: number   // index curl 0-1
  curlM: number   // middle curl 0-1
  curlR: number   // ring curl 0-1
  curlP: number   // pinky curl 0-1
  sIM: number     // index-middle spread / handSize
  sIP: number     // index-pinky spread / handSize
  sMR: number     // middle-ring spread / handSize
  thumbDist: number  // d(thumb_tip, index_MCP) / handSize
  thumbDy: number    // (thumb_base.y - thumb_tip.y) / handSize (>0 = up)
  t04: number     // d(thumb_tip, index_tip) / handSize
  t08: number     // d(thumb_tip, middle_tip) / handSize
  t12: number     // d(thumb_tip, ring_tip) / handSize
  t16: number     // d(thumb_tip, pinky_tip) / handSize
  palmCross: number  // normalized cross product -1 to 1 (>0 = facing camera)
  swScore: number    // 0=vertical, 1=horizontal
}

export type SignProfile = {
  mean: FrameFeatures
  std: FrameFeatures
  sign: string
  sampleCount: number
}

export type UserCalibration = {
  extThreshold: number
  curlThreshold: number
  halfLow: number
  halfHigh: number
  spreadScale: number
  signProfiles: Record<string, SignProfile>
  capturedAt: number
}

export const DEFAULT_CALIBRATION: UserCalibration = {
  extThreshold: 0.38,
  curlThreshold: 0.62,
  halfLow: 0.32,
  halfHigh: 0.72,
  spreadScale: 1.0,
  signProfiles: {},
  capturedAt: 0,
}

function meanVec(samples: FrameFeatures[]): FrameFeatures {
  if (!samples.length) return { curlI:0,curlM:0,curlR:0,curlP:0,sIM:0,sIP:0,sMR:0,thumbDist:0,thumbDy:0,t04:1,t08:1,t12:1,t16:1,palmCross:0,swScore:0 }
  const keys = Object.keys(samples[0]) as (keyof FrameFeatures)[]
  const out = {} as FrameFeatures
  for (const k of keys) out[k] = samples.reduce((s, f) => s + f[k], 0) / samples.length
  return out
}

function stdVec(samples: FrameFeatures[], m: FrameFeatures): FrameFeatures {
  if (samples.length < 2) {
    const keys = Object.keys(m) as (keyof FrameFeatures)[]
    const out = {} as FrameFeatures
    for (const k of keys) out[k] = 0.05
    return out
  }
  const keys = Object.keys(m) as (keyof FrameFeatures)[]
  const out = {} as FrameFeatures
  for (const k of keys) {
    const variance = samples.reduce((s, f) => s + (f[k] - m[k]) ** 2, 0) / samples.length
    out[k] = Math.max(0.03, Math.sqrt(variance))
  }
  return out
}

export function buildSignProfile(sign: string, samples: FrameFeatures[]): SignProfile {
  const m = meanVec(samples)
  return { sign, mean: m, std: stdVec(samples, m), sampleCount: samples.length }
}

// 0-1: how well does this feature vector match the profile?
export function matchSignProfile(fv: FrameFeatures, profile: SignProfile): number {
  const keys = Object.keys(fv) as (keyof FrameFeatures)[]
  // Weight the most important features higher
  const weights: Partial<Record<keyof FrameFeatures, number>> = {
    curlI: 2.0, curlM: 2.0, curlR: 1.5, curlP: 1.5,
    thumbDist: 1.8, thumbDy: 1.5, palmCross: 1.2,
    sIM: 1.2, sIP: 1.2, t04: 1.5, t08: 1.3, t12: 1.3, t16: 1.3,
  }
  let total = 0, weightSum = 0
  for (const k of keys) {
    const w = weights[k] ?? 1.0
    const tol = Math.max(profile.std[k] * 2.5, 0.06)
    const score = Math.max(0, 1 - Math.abs(fv[k] - profile.mean[k]) / tol)
    total += score * w
    weightSum += w
  }
  return weightSum > 0 ? total / weightSum : 0
}

export function avgFeatures(buf: FrameFeatures[]): FrameFeatures {
  return meanVec(buf)
}

export function loadCalibration(): UserCalibration {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null
    if (!raw) return { ...DEFAULT_CALIBRATION }
    const parsed = JSON.parse(raw) as UserCalibration
    if (
      parsed.extThreshold > 0.15 && parsed.extThreshold < 0.65 &&
      parsed.curlThreshold > 0.40 && parsed.curlThreshold < 0.90
    ) return { ...DEFAULT_CALIBRATION, ...parsed }
    return { ...DEFAULT_CALIBRATION }
  } catch { return { ...DEFAULT_CALIBRATION } }
}

export function saveCalibration(cal: UserCalibration): void {
  try {
    if (typeof window !== "undefined")
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cal))
  } catch { }
}

export function clearCalibration(): void {
  try { if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY) } catch { }
}

export function hasCalibration(): boolean {
  return loadCalibration().capturedAt > 0
}

export function computeCalibration(
  flatSamples: FrameFeatures[],
  fistSamples: FrameFeatures[],
  spreadSamples: FrameFeatures[],
): Omit<UserCalibration, "signProfiles" | "capturedAt"> {
  const flatMean = meanVec(flatSamples)
  const fistMean = meanVec(fistSamples)

  const avgFlat = (flatMean.curlI + flatMean.curlM + flatMean.curlR + flatMean.curlP) / 4
  const avgFist = (fistMean.curlI + fistMean.curlM + fistMean.curlR + fistMean.curlP) / 4
  const range = avgFist - avgFlat

  const extThreshold  = Math.min(0.55, Math.max(0.20, avgFlat + range * 0.40))
  const curlThreshold = Math.min(0.88, Math.max(0.48, avgFlat + range * 0.78))
  const halfLow       = Math.min(0.48, Math.max(0.22, avgFlat + range * 0.28))
  const halfHigh      = Math.min(0.82, Math.max(0.52, avgFlat + range * 0.68))

  const spreadMean = meanVec(spreadSamples)
  const expectedPeaceSpread = 0.30
  const userPeaceSpread = spreadMean.sIM
  const spreadScale = userPeaceSpread > 0.05
    ? Math.min(2.2, Math.max(0.45, expectedPeaceSpread / userPeaceSpread))
    : 1.0

  return { extThreshold, curlThreshold, halfLow, halfHigh, spreadScale }
}
