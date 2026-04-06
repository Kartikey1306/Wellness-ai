"use client"

import { useEffect, useRef, useState, useCallback } from "react"

// ─── Public types ─────────────────────────────────────────────────────────────

export type FaceExpressions = {
  neutral: number
  happy: number
  sad: number
  angry: number
  fearful: number
  disgusted: number
  surprised: number
}

export type LandmarkGeometry = {
  smile: number; smileBig: number; mouthOpen: number; lipsPuckered: number
  lowerLipPush: number; mouthAsymmetry: number; mouthDown: number; jawDrop: number
  eyesWide: number; eyesClosed: number; eyeAsymmetry: number
  leftEyeClosed: number; rightEyeClosed: number
  browsRaised: number; browAsymmetry: number; browsFurrowed: number
  leftBrowRaised: number; rightBrowRaised: number
  noseScrunch: number; faceSymmetry: number
  headTiltLeft: number; headTiltRight: number; lookingUp: number; lookingDown: number
  cheekRaise: number; lipCornerDepth: number; eyeSquint: number
  headYawLeft: number; headYawRight: number
}

export type FaceDetectionResult = {
  emotion: string; confidence: number
  expressions: FaceExpressions; geometry: LandmarkGeometry
  landmarks: Array<{ x: number; y: number }>
  box: { x: number; y: number; width: number; height: number }
  faceCount: number
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

type P3 = { x: number; y: number; z: number }
function d2(a: P3, b: P3) { return Math.sqrt((a.x-b.x)**2+(a.y-b.y)**2) }
function c(v: number) { return Math.max(0, Math.min(1, v)) }

/*
 * MediaPipe FaceMesh 468-landmark indices used below
 * Mouth: outer corners 61/291, top 0, bottom 17, inner corners 78/308, inner top 13, bottom 14
 * Left  eye: outer 33, inner 133, top 159, bottom 145
 * Right eye: outer 362, inner 263, top 386, bottom 374
 * Left  brow: 70 63 105 66 107(inner)   Right brow: 300 293 334 296 336(inner)
 * Nose tip 4, nostrils 97/326, bridge 6
 * Left cheek 116, right cheek 345
 * Left ear 234, right ear 454, chin 152, forehead 10
 */
const ZERO_GEO: LandmarkGeometry = {
  smile:0,smileBig:0,mouthOpen:0,lipsPuckered:0,lowerLipPush:0,mouthAsymmetry:0,
  mouthDown:0,jawDrop:0,eyesWide:0,eyesClosed:0,eyeAsymmetry:0,leftEyeClosed:0,
  rightEyeClosed:0,browsRaised:0,browAsymmetry:0,browsFurrowed:0,leftBrowRaised:0,
  rightBrowRaised:0,noseScrunch:0,faceSymmetry:1,headTiltLeft:0,headTiltRight:0,
  lookingUp:0,lookingDown:0,cheekRaise:0,lipCornerDepth:0,eyeSquint:0,
  headYawLeft:0,headYawRight:0,
}

function analyzeMesh(pts: P3[]): LandmarkGeometry {
  if (pts.length < 400) return { ...ZERO_GEO }

  // IOD: inter-ocular distance — stable reference scale
  const iod = d2(pts[33], pts[362])
  const sc  = iod > 0 ? 1 / iod : 1

  // ── Mouth ──────────────────────────────────────────────────────────────────
  const mouthW   = d2(pts[61], pts[291])
  const innerH   = d2(pts[13], pts[14])
  const cornerY  = (pts[61].y + pts[291].y) / 2
  const centreY  = (pts[0].y  + pts[17].y ) / 2
  const smileRaw = (centreY - cornerY) * sc * 12
  const smile        = c(smileRaw)
  const smileBig     = c((smileRaw - 0.18) * 4.5)
  const mouthDown    = c(-smileRaw * 1.6)
  const mouthAsymmetry = c(Math.abs(pts[61].y - pts[291].y) * sc * 9)
  const mouthOpen    = c(innerH * sc * 8)
  const jawDrop      = c((d2(pts[4], pts[152]) * sc - 0.90) * 3.5)
  const mwRatio      = mouthW * sc
  const lipsNarrow   = c((0.55 - mwRatio) * 6)
  const lipsPuckered = c(lipsNarrow * (1 - mouthOpen * 1.5))
  const lowerLipPush = c((pts[17].y - pts[14].y) * sc * 14)
  const lipCornerDepth = c(-((pts[61].z + pts[291].z) / 2) * 8 + 0.5)

  // ── Eyes (EAR) ─────────────────────────────────────────────────────────────
  const earL   = d2(pts[159], pts[145]) / Math.max(d2(pts[33],  pts[133]), 1e-4)
  const earR   = d2(pts[386], pts[374]) / Math.max(d2(pts[362], pts[263]), 1e-4)
  const earAvg = (earL + earR) / 2
  const eyesWide     = c((earAvg - 0.27) * 12)
  const eyesClosed   = c((0.22 - earAvg) * 10)
  const eyeAsymmetry = c(Math.abs(earL - earR) * 12)
  const leftEyeClosed  = c((0.22 - earL) * 10)
  const rightEyeClosed = c((0.22 - earR) * 10)
  const eyeSquint = c(((0.30 - earAvg) * 8)) * c(1 - eyesClosed * 2)

  // ── Brows ──────────────────────────────────────────────────────────────────
  const lBrowY = (pts[70].y+pts[63].y+pts[105].y+pts[66].y+pts[107].y) / 5
  const rBrowY = (pts[300].y+pts[293].y+pts[334].y+pts[296].y+pts[336].y) / 5
  const lEyeY  = (pts[159].y + pts[145].y) / 2
  const rEyeY  = (pts[386].y + pts[374].y) / 2
  const lBrowLift = (lEyeY - lBrowY) * sc
  const rBrowLift = (rEyeY - rBrowY) * sc
  const leftBrowRaised  = c((lBrowLift - 0.20) * 16)
  const rightBrowRaised = c((rBrowLift - 0.20) * 16)
  const browsRaised     = (leftBrowRaised + rightBrowRaised) / 2
  const browAsymmetry   = c(Math.abs(leftBrowRaised - rightBrowRaised) * 2)
  const innerBrowDist   = d2(pts[107], pts[336]) * sc
  const browsFurrowed   = c((0.18 - innerBrowDist) * 22)
  const cheekRaise      = c((-((pts[116].z + pts[345].z) / 2)) * 6 + smile * 0.4)

  // ── Nose / symmetry ────────────────────────────────────────────────────────
  const noseScrunch  = c((0.28 - d2(pts[97], pts[326]) * sc) * 16)
  const leftW        = d2(pts[234], pts[4])
  const rightW       = d2(pts[454], pts[4])
  const faceSymmetry = c(1 - Math.abs(leftW - rightW) / Math.max(leftW, rightW) * 3)

  // ── 3-D Head Pose ──────────────────────────────────────────────────────────
  const tiltDY        = pts[454].y - pts[234].y
  const headTiltLeft  = c(tiltDY  * sc * 5)
  const headTiltRight = c(-tiltDY * sc * 5)
  const pitchDelta    = pts[4].z - (pts[10].z + pts[152].z) / 2
  const lookingUp     = c((-pitchDelta - 0.02) * 14)
  const lookingDown   = c((pitchDelta  - 0.02) * 14)
  const yawDZ         = pts[234].z - pts[454].z
  const headYawRight  = c(yawDZ  * 8)
  const headYawLeft   = c(-yawDZ * 8)

  return {
    smile, smileBig, mouthOpen, lipsPuckered, lowerLipPush,
    mouthAsymmetry, mouthDown, jawDrop,
    eyesWide, eyesClosed, eyeAsymmetry, leftEyeClosed, rightEyeClosed,
    browsRaised, browAsymmetry, browsFurrowed, leftBrowRaised, rightBrowRaised,
    noseScrunch, faceSymmetry,
    headTiltLeft, headTiltRight, lookingUp, lookingDown,
    cheekRaise, lipCornerDepth, eyeSquint, headYawLeft, headYawRight,
  }
}

// Derive face-api-style expression scores purely from geometry
// (replaces the neural net — much faster, no extra model needed)
function geoToExpressions(geo: LandmarkGeometry): FaceExpressions {
  const happy     = c(geo.smile * 0.45 + geo.smileBig * 0.30 + geo.cheekRaise * 0.15 + geo.eyeSquint * 0.10)
  const sad       = c(geo.mouthDown * 0.55 + (1 - geo.faceSymmetry) * 0.15 + geo.lowerLipPush * 0.20 + geo.eyesClosed * 0.10)
  const angry     = c(geo.browsFurrowed * 0.55 + geo.noseScrunch * 0.25 + geo.mouthAsymmetry * 0.10 + geo.mouthDown * 0.10)
  const fearful   = c(geo.eyesWide * 0.35 + geo.browsRaised * 0.35 + geo.mouthOpen * 0.15 + geo.eyeAsymmetry * 0.15)
  const surprised = c(geo.browsRaised * 0.35 + geo.eyesWide * 0.25 + geo.jawDrop * 0.30 + geo.mouthOpen * 0.10)
  const disgusted = c(geo.noseScrunch * 0.55 + geo.browsFurrowed * 0.20 + geo.lowerLipPush * 0.15 + geo.mouthAsymmetry * 0.10)
  const maxOther  = Math.max(happy, sad, angry, fearful, surprised, disgusted)
  const neutral   = c(1 - maxOther * 1.3)
  return { happy, sad, angry, fearful, surprised, disgusted, neutral }
}

// ─── Geometry smoother (rolling weighted average) ─────────────────────────────
class GeoSmoother {
  private buf: LandmarkGeometry[] = []
  private readonly n: number
  constructor(n = 4) { this.n = n }

  push(g: LandmarkGeometry): LandmarkGeometry {
    this.buf.push(g)
    if (this.buf.length > this.n) this.buf.shift()
    const len = this.buf.length
    // Linear weights: older = lower weight
    const wts = Array.from({ length: len }, (_, i) => i + 1)
    const tot = wts.reduce((s, w) => s + w, 0)
    const out = { ...ZERO_GEO }
    for (const k of Object.keys(out) as (keyof LandmarkGeometry)[]) {
      out[k] = this.buf.reduce((s, b, i) => s + b[k] * wts[i], 0) / tot
    }
    return out
  }

  reset() { this.buf = [] }
}

// ─── Emotion mapper ───────────────────────────────────────────────────────────
function mapToEmotion(expr: FaceExpressions, geo: LandmarkGeometry): { emotion: string; confidence: number } {
  const sorted = (Object.entries(expr) as [keyof FaceExpressions, number][]).sort((a, b) => b[1] - a[1])
  const [top, second, third] = sorted
  const sep  = Math.max(0, top[1] - second[1])
  const conf = Math.round(Math.min(99, (top[1] * 0.55 + sep * 0.55) * 100 + 8))
  const sv   = second[1], tv = third?.[1] ?? 0

  // ── Head pose / body language ─────────────────────────────────────────────
  if (geo.headYawLeft > 0.45) {
    if (geo.smile > 0.20) return { emotion: "looking to the side with a grin 😏", confidence: Math.round(geo.headYawLeft * 88) }
    if (expr.sad > 0.35) return { emotion: "looking away sadly 😔", confidence: Math.round(geo.headYawLeft * 84) }
    return { emotion: "turned away, looking left 👀", confidence: Math.round(geo.headYawLeft * 80) }
  }
  if (geo.headYawRight > 0.45) {
    if (geo.smile > 0.20) return { emotion: "glancing right with a smile 😊", confidence: Math.round(geo.headYawRight * 88) }
    return { emotion: "turned away, looking right 👀", confidence: Math.round(geo.headYawRight * 80) }
  }
  if (geo.lookingUp > 0.45) {
    if (geo.browsRaised > 0.22) return { emotion: "looking up with raised brows 👆", confidence: Math.round(geo.lookingUp * 88) }
    if (expr.sad > 0.35) return { emotion: "looking up with a heavy heart 🥺", confidence: Math.round(geo.lookingUp * 84) }
    return { emotion: "glancing upward 👀", confidence: Math.round(geo.lookingUp * 80) }
  }
  if (geo.lookingUp > 0.28 && geo.browsFurrowed > 0.20)
    return { emotion: "looking up and thinking 🤔", confidence: Math.round(geo.lookingUp * 76) }
  if (geo.lookingDown > 0.45) {
    if (expr.sad > 0.35) return { emotion: "looking down sadly 😔", confidence: Math.round(geo.lookingDown * 88) }
    return { emotion: "head bowed down 🙇", confidence: Math.round(geo.lookingDown * 82) }
  }
  if (geo.lookingDown > 0.28 && expr.sad > 0.20) return { emotion: "eyes cast downward 😔", confidence: Math.round(geo.lookingDown * 76) }
  if (geo.headTiltLeft > 0.42) {
    if (geo.smile > 0.20) return { emotion: "tilting head left with a smile 🥰", confidence: Math.round(geo.headTiltLeft * 86) }
    return { emotion: geo.browsFurrowed > 0.18 ? "tilting left, thinking 🤔" : "tilting head to the left 🫤", confidence: Math.round(geo.headTiltLeft * 80) }
  }
  if (geo.headTiltLeft > 0.25) return { emotion: "slight left head tilt 🤔", confidence: Math.round(geo.headTiltLeft * 74) }
  if (geo.headTiltRight > 0.42) {
    if (geo.smile > 0.20) return { emotion: "tilting head right with a smile 🥰", confidence: Math.round(geo.headTiltRight * 86) }
    return { emotion: geo.browsFurrowed > 0.18 ? "tilting right, thinking 🤔" : "tilting head to the right 🫤", confidence: Math.round(geo.headTiltRight * 80) }
  }
  if (geo.headTiltRight > 0.25) return { emotion: "slight right head tilt 🤔", confidence: Math.round(geo.headTiltRight * 74) }

  // ── Geometry-first overrides ──────────────────────────────────────────────
  if (geo.eyeAsymmetry > 0.5 && (geo.leftEyeClosed > 0.45 || geo.rightEyeClosed > 0.45) && geo.eyesClosed < 0.3)
    return { emotion: geo.smile > 0.3 ? "winking playfully 😉" : "winking knowingly 😏", confidence: Math.round(geo.eyeAsymmetry * 90) }
  if (geo.eyesClosed > 0.38 && expr.neutral > 0.3) {
    if (geo.eyesClosed > 0.62) return { emotion: "barely keeping eyes open 😴", confidence: Math.round(geo.eyesClosed * 88) }
    if (geo.eyesClosed > 0.50) return { emotion: "really drowsy and sleepy 😪", confidence: Math.round(geo.eyesClosed * 85) }
    return { emotion: "tired and zoning out 😪", confidence: Math.round(geo.eyesClosed * 82) }
  }
  if (geo.lipsPuckered > 0.38 && expr.angry < 0.25 && geo.mouthOpen < 0.3)
    return { emotion: "sending a kiss 💋", confidence: Math.round(geo.lipsPuckered * 95) }
  if (geo.lowerLipPush > 0.32 && geo.lipsPuckered < 0.35 && expr.sad > 0.15)
    return { emotion: expr.sad > 0.40 ? "pouting sadly 🥺" : "making a pout face 🥺", confidence: Math.round(geo.lowerLipPush * 85) }
  if (geo.mouthDown > 0.38 && expr.sad > 0.40 && geo.browsFurrowed > 0.20)
    return { emotion: "crying and heartbroken 😭", confidence: Math.max(conf, Math.round((geo.mouthDown + expr.sad) / 2 * 92)) }
  if (geo.mouthDown > 0.25 && expr.sad > 0.28) {
    if (geo.mouthDown > 0.34) return { emotion: "on the verge of tears 🥺", confidence: Math.max(conf, Math.round(geo.mouthDown * 88)) }
    return { emotion: "feeling emotional and close to crying 🥲", confidence: Math.max(conf, Math.round(geo.mouthDown * 82)) }
  }
  // Genuine Duchenne smile
  if (geo.eyeSquint > 0.25 && geo.cheekRaise > 0.30 && geo.smile > 0.25) {
    if (geo.smileBig > 0.40) return { emotion: "genuinely overjoyed — whole face smiling 😁", confidence: Math.round((geo.eyeSquint + geo.cheekRaise) / 2 * 96) }
    return { emotion: "genuine warm smile 😊", confidence: Math.round((geo.eyeSquint + geo.cheekRaise) / 2 * 92) }
  }
  if (geo.smileBig > 0.28 && expr.happy > 0.20) {
    if (geo.smileBig > 0.52) return { emotion: "beaming with pure joy 😁", confidence: Math.max(conf, Math.round(geo.smileBig * 96)) }
    if (geo.smileBig > 0.38) return { emotion: "big radiant smile 😄", confidence: Math.max(conf, Math.round(geo.smileBig * 93)) }
    return { emotion: "bright and happy smile 😊", confidence: Math.max(conf, Math.round(geo.smileBig * 90)) }
  }
  if (geo.mouthOpen > 0.38 && geo.jawDrop > 0.22 && expr.happy > 0.20) {
    if (geo.mouthOpen > 0.58) return { emotion: "laughing out loud 😂", confidence: Math.round(geo.mouthOpen * 93) }
    return { emotion: "laughing and enjoying this 😄", confidence: Math.round(geo.mouthOpen * 88) }
  }
  if (geo.smile > 0.30 && expr.happy > 0.15) {
    if (geo.smile > 0.52) return { emotion: "genuinely happy and smiling 😊", confidence: Math.max(conf, Math.round(geo.smile * 91)) }
    if (geo.smile > 0.40) return { emotion: "smiling warmly 🙂", confidence: Math.max(conf, Math.round(geo.smile * 88)) }
    return { emotion: "soft and pleasant smile 🙂", confidence: Math.max(conf, Math.round(geo.smile * 84)) }
  }
  if (geo.smile > 0.18 && expr.happy > 0.10)
    return { emotion: "subtle smile 🙂", confidence: Math.max(conf, Math.round(geo.smile * 80)) }
  if (geo.jawDrop > 0.30 && geo.mouthOpen > 0.32 && expr.surprised > 0.20) {
    if (geo.jawDrop > 0.48) return { emotion: "completely jaw-dropped 😱", confidence: Math.round(geo.jawDrop * 93) }
    return { emotion: "jaw dropped in surprise 😮", confidence: Math.round(geo.jawDrop * 88) }
  }
  if (geo.eyesWide > 0.30 && geo.browsRaised > 0.25 && geo.mouthOpen > 0.10)
    return { emotion: "completely in awe 🤩", confidence: Math.round((geo.eyesWide + geo.browsRaised) / 2 * 91) }
  if (geo.eyesWide > 0.35 && geo.browsRaised > 0.30 && expr.happy < 0.3) {
    if (geo.eyesWide > 0.55) return { emotion: "utterly shocked and stunned 😲", confidence: Math.round(geo.eyesWide * 92) }
    return { emotion: "shocked and taken aback 😲", confidence: Math.round(geo.eyesWide * 87) }
  }
  if (geo.mouthAsymmetry > 0.22 && geo.smile > 0.10)
    return { emotion: geo.mouthAsymmetry > 0.38 ? "smirking with confidence 😏" : "slight smirk 😏", confidence: Math.round(geo.mouthAsymmetry * 86) }
  if (geo.browAsymmetry > 0.36 && geo.mouthAsymmetry > 0.14)
    return { emotion: "skeptical and unconvinced 🤨", confidence: Math.round(geo.browAsymmetry * 82) }
  if (geo.browAsymmetry > 0.32 && geo.mouthAsymmetry < 0.18)
    return { emotion: "curious and questioning 🤔", confidence: Math.round(geo.browAsymmetry * 80) }
  if (geo.browsFurrowed > 0.32 && (expr.angry > 0.25 || expr.disgusted > 0.20)) {
    if (geo.browsFurrowed > 0.58) return { emotion: "furious and intense 😠", confidence: Math.round(geo.browsFurrowed * 92) }
    if (geo.browsFurrowed > 0.44) return { emotion: "angry and scowling 😠", confidence: Math.round(geo.browsFurrowed * 88) }
    return { emotion: "frustrated and irritated 😤", confidence: Math.round(geo.browsFurrowed * 84) }
  }
  if (geo.noseScrunch > 0.25 && expr.disgusted > 0.20) {
    if (geo.noseScrunch > 0.48) return { emotion: "completely repulsed and disgusted 🤢", confidence: Math.round(geo.noseScrunch * 88) }
    return { emotion: "visibly disgusted 😒", confidence: Math.round(geo.noseScrunch * 84) }
  }
  if (geo.browsFurrowed > 0.28 && expr.angry < 0.30 && expr.neutral > 0.30) {
    if (geo.browsFurrowed > 0.48) return { emotion: "deeply concentrating 🤔", confidence: Math.round(geo.browsFurrowed * 83) }
    return { emotion: "focused and thinking hard 🤔", confidence: Math.round(geo.browsFurrowed * 78) }
  }
  if (geo.browsRaised > 0.22 && geo.smile > 0.22)
    return { emotion: "delighted and lit up ✨", confidence: Math.round((geo.browsRaised + geo.smile) / 2 * 91) }
  if (geo.browsRaised > 0.28) {
    if (geo.browsRaised > 0.48) return { emotion: "genuinely surprised 😮", confidence: Math.round(geo.browsRaised * 85) }
    return { emotion: "surprised or taken aback 😮", confidence: Math.round(geo.browsRaised * 80) }
  }
  if (geo.mouthDown > 0.22 && expr.sad > 0.20) {
    if (geo.mouthDown > 0.38) return { emotion: "visibly upset and sad 😢", confidence: Math.round(geo.mouthDown * 84) }
    return { emotion: "feeling down and gloomy 😞", confidence: Math.round(geo.mouthDown * 79) }
  }

  // ── Combinations ─────────────────────────────────────────────────────────
  if (top[0]==="happy" && sv > 0.25) return { emotion: "excited and thrilled ✨", confidence: conf }
  if (top[0]==="happy" && second[0]==="sad" && sv > 0.20) return { emotion: "happy but with a hint of sadness 🥲", confidence: conf }
  if (top[0]==="sad"   && second[0]==="happy" && sv > 0.20) return { emotion: "sad but trying to smile through it 🥲", confidence: conf }
  if (top[0]==="happy" && expr.fearful > 0.20) return { emotion: "excitedly nervous 😅", confidence: conf }
  if (top[0]==="sad"   && expr.fearful > 0.22) return { emotion: "distressed and overwhelmed 😰", confidence: conf }
  if (top[0]==="fearful" && expr.sad > 0.22) return { emotion: "anxious and feeling low 😟", confidence: conf }
  if (top[0]==="fearful" && expr.surprised > 0.22) return { emotion: "startled and alarmed 😨", confidence: conf }
  if (top[0]==="angry"  && expr.disgusted > 0.22) return { emotion: "furious and disgusted 😤", confidence: conf }
  if (top[0]==="angry"  && expr.sad > 0.22) return { emotion: "angry and heartbroken 😤", confidence: conf }
  if (top[0]==="sad"    && expr.angry > 0.20) return { emotion: "upset and resentful 😠", confidence: conf }
  void tv; void sv

  // ── Dominant single ───────────────────────────────────────────────────────
  if (top[0]==="happy") {
    if (conf>90) return { emotion:"absolutely overjoyed and ecstatic 🥳", confidence:conf }
    if (conf>80) return { emotion:"genuinely happy and glowing 😊",       confidence:conf }
    if (conf>68) return { emotion:"cheerful and in a great mood 😄",       confidence:conf }
    if (conf>55) return { emotion:"in a pleasant and happy mood 🙂",       confidence:conf }
    return { emotion:"mildly happy and content 🙂", confidence:conf }
  }
  if (top[0]==="sad") {
    if (conf>88) return { emotion:"completely devastated and heartbroken 💔", confidence:conf }
    if (conf>75) return { emotion:"deeply sad and sorrowful 😢",              confidence:conf }
    if (conf>62) return { emotion:"sad and feeling quite low 😔",             confidence:conf }
    if (conf>50) return { emotion:"feeling down and melancholic 😞",          confidence:conf }
    return { emotion:"a little sad and quiet 😔", confidence:conf }
  }
  if (top[0]==="angry") {
    if (conf>85) return { emotion:"extremely angry and enraged 😡",  confidence:conf }
    if (conf>72) return { emotion:"clearly angry and upset 😠",      confidence:conf }
    if (conf>58) return { emotion:"frustrated and annoyed 😤",       confidence:conf }
    return { emotion:"mildly irritated 😤", confidence:conf }
  }
  if (top[0]==="fearful") {
    if (conf>85) return { emotion:"extremely frightened and terrified 😱", confidence:conf }
    if (conf>72) return { emotion:"scared and fearful 😨",                 confidence:conf }
    if (conf>58) return { emotion:"anxious and quite worried 😟",          confidence:conf }
    return { emotion:"nervous and uneasy 😟", confidence:conf }
  }
  if (top[0]==="surprised") {
    if (conf>82) return { emotion:"completely astonished and amazed 😲", confidence:conf }
    if (conf>68) return { emotion:"genuinely surprised 😮",              confidence:conf }
    return { emotion:"slightly caught off guard 😮", confidence:conf }
  }
  if (top[0]==="disgusted") {
    if (conf>80) return { emotion:"completely revolted and nauseated 🤢", confidence:conf }
    if (conf>65) return { emotion:"clearly disgusted 😒",                 confidence:conf }
    return { emotion:"put off and displeased 😒", confidence:conf }
  }

  // Neutral
  if (geo.eyesClosed > 0.24) return { emotion: geo.eyesClosed > 0.44 ? "exhausted and barely awake 😴" : "tired and heavy-eyed 😪", confidence: Math.round(Math.max(75, conf)) }
  if (geo.eyeSquint > 0.20 && geo.smile > 0.15) return { emotion: "softly content and quietly happy 😊", confidence: Math.round(Math.max(74, conf)) }
  if (geo.smile > 0.18) return { emotion: "calm and softly content 🙂", confidence: Math.round(Math.max(70, conf)) }
  if (geo.browsFurrowed > 0.22) return { emotion: "deep in thought and focused 🤔", confidence: Math.round(Math.max(70, conf)) }
  if (expr.sad > 0.30) return { emotion: "contemplative and quietly reflective 🤔", confidence: Math.round(Math.max(68, conf)) }
  if (expr.fearful > 0.20) return { emotion: "quietly worried about something 😟", confidence: Math.round(Math.max(68, conf)) }
  if (conf > 80) return { emotion: "completely neutral — hard to read 😐", confidence: conf }
  if (conf > 65) return { emotion: "calm and composed 😐", confidence: conf }
  return { emotion: "neutral and present 😐", confidence: Math.round(Math.max(68, conf)) }
}

// ─── MediaPipe FaceMesh singleton ─────────────────────────────────────────────
const FM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619"
const FM_FB  = "https://unpkg.com/@mediapipe/face_mesh@0.4.1633559619"

interface FMResults { multiFaceLandmarks?: Array<Array<{x:number;y:number;z:number}>> }
interface FMModel   { setOptions(o:Record<string,unknown>):void; onResults(cb:(r:FMResults)=>void):void; send(o:{image:HTMLVideoElement}):Promise<void> }
interface MPWin extends Window { FaceMesh?: new(c:{locateFile:(f:string)=>string})=>FMModel }

let _fm:FMModel|null=null, _fmLoad:Promise<FMModel>|null=null

function loadScript(src:string,ms=16000):Promise<void>{
  return new Promise((res,rej)=>{
    if(document.querySelector(`script[src="${src}"]`)){res();return}
    const s=document.createElement("script"); s.src=src; s.crossOrigin="anonymous"
    const t=setTimeout(()=>{s.remove();rej(new Error(src))},ms)
    s.onload=()=>{clearTimeout(t);res()}
    s.onerror=()=>{clearTimeout(t);s.remove();rej(new Error(src))}
    document.head.appendChild(s)
  })
}

async function getFM():Promise<FMModel>{
  if(_fm) return _fm
  if(_fmLoad) return _fmLoad
  _fmLoad=(async()=>{
    try{await loadScript(`${FM_CDN}/face_mesh.js`)}
    catch{await loadScript(`${FM_FB}/face_mesh.js`)}
    const W=window as MPWin
    if(!W.FaceMesh) throw new Error("FaceMesh not loaded")
    const fm=new W.FaceMesh({locateFile:f=>`${FM_CDN}/${f}`})
    fm.setOptions({ maxNumFaces:4, refineLandmarks:true, minDetectionConfidence:0.45, minTrackingConfidence:0.45 })
    _fm=fm; return fm
  })()
  return _fmLoad
}

// ─── Hook ─────────────────────────────────────────────────────────────────────
export function useFaceDetection(
  videoRef: React.RefObject<HTMLVideoElement|null>,
  active: boolean,
  intervalMs = 0   // 0 = as fast as possible (requestAnimationFrame)
) {
  void intervalMs  // kept for API compat — now uses rAF
  const [result,      setResult]      = useState<FaceDetectionResult|null>(null)
  const [modelsReady, setModelsReady] = useState(false)
  const [error,       setError]       = useState<string|null>(null)

  const cancelRef   = useRef(false)
  const sendingRef  = useRef(false)   // true while model.send() is in flight
  const rafRef      = useRef<number|null>(null)
  const latestPtsRef = useRef<Array<{x:number;y:number;z:number}>|null>(null)
  const smootherRef = useRef(new GeoSmoother(4))
  const stableCountRef     = useRef(0)
  const stableEmotionRef   = useRef("")
  const committedEmotionRef= useRef("")
  const STABLE = 2

  const tick = useCallback(() => {
    if (cancelRef.current) return
    rafRef.current = requestAnimationFrame(tick)

    // Use latest landmarks from previous send() to update result immediately
    // This runs every frame (~60fps) even while send() is in flight
    const raw = latestPtsRef.current
    if (raw && raw.length >= 400) {
      const pts = raw  // already P3 array
      const geo  = smootherRef.current.push(analyzeMesh(pts))
      const expr = geoToExpressions(geo)
      const { emotion, confidence } = mapToEmotion(expr, geo)

      if (emotion === stableEmotionRef.current) { stableCountRef.current++ }
      else { stableEmotionRef.current = emotion; stableCountRef.current = 1 }
      if (stableCountRef.current >= STABLE) committedEmotionRef.current = emotion

      const display = committedEmotionRef.current || emotion
      const v = videoRef.current
      const vw = v?.videoWidth ?? 1, vh = v?.videoHeight ?? 1

      setResult({
        emotion: display, confidence, expressions: expr, geometry: geo,
        landmarks: pts.filter((_,i)=>i%7===0).map(p=>({x:p.x*vw, y:p.y*vh})),
        box: { x:0, y:0, width: vw, height: vh },
        faceCount: 1,
      })
    }

    // Kick off next model.send() only if previous one finished
    if (!sendingRef.current) {
      const v = videoRef.current
      if (v && v.readyState >= 2 && !v.paused && !cancelRef.current) {
        sendingRef.current = true
        getFM().then(fm =>
          fm.send({ image: v })
            .catch(()=>{})
            .finally(()=>{ sendingRef.current = false })
        ).catch(()=>{ sendingRef.current = false })
      }
    }
  }, [videoRef])

  useEffect(()=>{
    if(!active){
      cancelRef.current = true
      if(rafRef.current) cancelAnimationFrame(rafRef.current)
      smootherRef.current.reset()
      latestPtsRef.current = null
      stableCountRef.current = 0; stableEmotionRef.current = ""; committedEmotionRef.current = ""
      setResult(null)
      return
    }
    cancelRef.current = false
    getFM()
      .then(fm=>{
        fm.onResults(res=>{
          const faces = res.multiFaceLandmarks ?? []
          if(faces.length > 0){
            latestPtsRef.current = faces[0].map(p=>({x:p.x, y:p.y, z:p.z??0}))
          } else {
            latestPtsRef.current = null
            smootherRef.current.reset()
            stableCountRef.current=0; stableEmotionRef.current=""; committedEmotionRef.current=""
            setResult(null)
          }
        })
        if(cancelRef.current) return
        setModelsReady(true)
        rafRef.current = requestAnimationFrame(tick)
      })
      .catch(e=>setError(String(e)))
    return()=>{
      cancelRef.current=true
      if(rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  },[active, tick])

  return { result, modelsReady, error }
}
