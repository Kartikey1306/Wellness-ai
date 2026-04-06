/**
 * Auto-train: run full or quick training data generation.
 * - Full: npm run train  (generates all 2M + 20M+ chat, 2M YOLO)
 * - Quick: npm run train:quick  (generates 100k samples per dataset for fast validation)
 */
import * as fs from "fs"
import * as path from "path"
import {
  TOTAL_CHAT_LINES,
  getChatTrainingPairAt,
} from "../data/chat-training-2m"
import {
  TOTAL_CHAT_20M,
  getChat20mPairAt,
} from "../data/chat-training-20m"
import {
  TOTAL_YOLO_LINES,
  getYoloTrainingRowAt,
} from "../data/face-emotion-training-2m"

const OUT_DIR = path.join(__dirname, "..", "data", "generated")
const QUICK_CHAT_LINES = 100_000
const QUICK_20M_LINES = 500_000
const QUICK_YOLO_LINES = 100_000

function ensureDir(p: string) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true })
}

function writeAndDrain(stream: fs.WriteStream, data: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stream.write(data, (err) => { if (err) reject(err) })
    if (ok) resolve()
    else stream.once("drain", resolve)
  })
}

async function writeChat2mLines(quick: boolean) {
  ensureDir(OUT_DIR)
  const outPath = path.join(OUT_DIR, quick ? "chat-2m-quick.jsonl" : "chat-2m.jsonl")
  const total = quick ? Math.min(QUICK_CHAT_LINES, TOTAL_CHAT_LINES) : TOTAL_CHAT_LINES
  const stream = fs.createWriteStream(outPath, { flags: "w", highWaterMark: 256 * 1024 })
  for (let i = 0; i < total; i++) {
    const pair = getChatTrainingPairAt(i)
    await writeAndDrain(stream, JSON.stringify({ user: pair.user, assistant: pair.assistant }) + "\n")
    if (i > 0 && i % 50_000 === 0) console.log(`Chat 2M: ${i}/${total}`)
  }
  stream.end()
  return new Promise<void>((resolve, reject) => {
    stream.on("finish", () => { console.log(`Wrote ${outPath}`); resolve() })
    stream.on("error", reject)
  })
}

async function writeChat20mLines(quick: boolean, outPath: string, label: string) {
  ensureDir(OUT_DIR)
  const total = quick ? Math.min(QUICK_20M_LINES, TOTAL_CHAT_20M) : TOTAL_CHAT_20M
  const stream = fs.createWriteStream(outPath, { flags: "w", highWaterMark: 512 * 1024 })
  for (let i = 0; i < total; i++) {
    const pair = getChat20mPairAt(i)
    await writeAndDrain(stream, JSON.stringify({ user: pair.user, assistant: pair.assistant }) + "\n")
    if (i > 0 && i % 100_000 === 0) console.log(`${label}: ${i}/${total}`)
  }
  stream.end()
  return new Promise<void>((resolve, reject) => {
    stream.on("finish", () => { console.log(`Wrote ${outPath}`); resolve() })
    stream.on("error", reject)
  })
}

async function writeYoloLines(quick: boolean) {
  ensureDir(OUT_DIR)
  const outPath = path.join(OUT_DIR, quick ? "yolo-2m-quick.jsonl" : "yolo-2m.jsonl")
  const total = quick ? Math.min(QUICK_YOLO_LINES, TOTAL_YOLO_LINES) : TOTAL_YOLO_LINES
  const stream = fs.createWriteStream(outPath, { flags: "w", highWaterMark: 256 * 1024 })
  for (let i = 0; i < total; i++) {
    await writeAndDrain(stream, JSON.stringify(getYoloTrainingRowAt(i)) + "\n")
    if (i > 0 && i % 50_000 === 0) console.log(`YOLO: ${i}/${total}`)
  }
  stream.end()
  return new Promise<void>((resolve, reject) => {
    stream.on("finish", () => { console.log(`Wrote ${outPath}`); resolve() })
    stream.on("error", reject)
  })
}

async function main() {
  const quick = process.argv.includes("--quick")
  if (quick) {
    console.log("Auto-train (quick): generating 100k–500k sample lines per dataset...")
    await writeChat2mLines(true)
    await writeChat20mLines(true, path.join(OUT_DIR, "chat-20m-quick.jsonl"), "Chat 20M")
    await writeChat20mLines(true, path.join(OUT_DIR, "conversational-ai-20m-quick.jsonl"), "Conversational AI 20M")
    await writeYoloLines(true)
    console.log("Quick auto-train done.")
  } else {
    console.log("Auto-train (full): generating 2M + 200M chat/conversational AI, 2M YOLO...")
    await writeChat2mLines(false)
    await writeChat20mLines(false, path.join(OUT_DIR, "chat-20m.jsonl"), "Chat 20M")
    await writeChat20mLines(false, path.join(OUT_DIR, "conversational-ai-20m.jsonl"), "Conversational AI 20M")
    await writeYoloLines(false)
    console.log("Full auto-train done.")
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
