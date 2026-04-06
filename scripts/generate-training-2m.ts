/**
 * Generate 2M + 20M training data: chat, conversational AI, YOLO.
 * Run: npm run generate-training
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
const CHAT_2M_OUT = path.join(OUT_DIR, "chat-2m.jsonl")
const CHAT_20M_OUT = path.join(OUT_DIR, "chat-20m.jsonl")
const CONVERSATIONAL_AI_20M_OUT = path.join(OUT_DIR, "conversational-ai-20m.jsonl")
const YOLO_OUT = path.join(OUT_DIR, "yolo-2m.jsonl")

function ensureDir(p: string) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true })
}

/** Write to stream and wait for drain when buffer is full (avoids writev / ERR_SYSTEM_ERROR on large files). */
function writeAndDrain(stream: fs.WriteStream, data: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stream.write(data, (err) => {
      if (err) reject(err)
    })
    if (ok) resolve()
    else stream.once("drain", resolve)
  })
}

async function writeChat2mLines() {
  ensureDir(OUT_DIR)
  const stream = fs.createWriteStream(CHAT_2M_OUT, { flags: "w", highWaterMark: 256 * 1024 })
  for (let i = 0; i < TOTAL_CHAT_LINES; i++) {
    const pair = getChatTrainingPairAt(i)
    await writeAndDrain(stream, JSON.stringify({ user: pair.user, assistant: pair.assistant }) + "\n")
    if (i > 0 && i % 100_000 === 0) console.log(`Chat 2M: ${i}/${TOTAL_CHAT_LINES}`)
  }
  stream.end()
  return new Promise<void>((resolve, reject) => {
    stream.on("finish", () => {
      console.log(`Wrote ${CHAT_2M_OUT}`)
      resolve()
    })
    stream.on("error", reject)
  })
}

async function writeChat20mLines(outPath: string, label: string) {
  ensureDir(OUT_DIR)
  const stream = fs.createWriteStream(outPath, { flags: "w", highWaterMark: 512 * 1024 })
  for (let i = 0; i < TOTAL_CHAT_20M; i++) {
    const pair = getChat20mPairAt(i)
    await writeAndDrain(stream, JSON.stringify({ user: pair.user, assistant: pair.assistant }) + "\n")
    if (i > 0 && i % 500_000 === 0) console.log(`${label}: ${i}/${TOTAL_CHAT_20M}`)
  }
  stream.end()
  return new Promise<void>((resolve, reject) => {
    stream.on("finish", () => {
      console.log(`Wrote ${outPath}`)
      resolve()
    })
    stream.on("error", reject)
  })
}

async function writeYoloLines() {
  ensureDir(OUT_DIR)
  const stream = fs.createWriteStream(YOLO_OUT, { flags: "w", highWaterMark: 256 * 1024 })
  for (let i = 0; i < TOTAL_YOLO_LINES; i++) {
    await writeAndDrain(stream, JSON.stringify(getYoloTrainingRowAt(i)) + "\n")
    if (i > 0 && i % 100_000 === 0) console.log(`YOLO: ${i}/${TOTAL_YOLO_LINES}`)
  }
  stream.end()
  return new Promise<void>((resolve, reject) => {
    stream.on("finish", () => {
      console.log(`Wrote ${YOLO_OUT}`)
      resolve()
    })
    stream.on("error", reject)
  })
}

async function main() {
  console.log("Generating 2M chat, 200M chat, 200M conversational AI, 2M YOLO (full train)...")
  await writeChat2mLines()
  await writeChat20mLines(CHAT_20M_OUT, "Chat 20M")
  await writeChat20mLines(CONVERSATIONAL_AI_20M_OUT, "Conversational AI 20M")
  await writeYoloLines()
  console.log("Done.")
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
