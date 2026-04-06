"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import {
  MessageSquare,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  Send,
  ArrowLeft,
  Plus,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
  Video,
  Volume2,
  X,
  Sparkles,
  ListTodo,
  CheckSquare,
  Square,
  Loader2,
  Hand,
} from "lucide-react"
const ShaderBackground = dynamic(() => import("./ShaderBackground"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-background" />,
})
const CustomCursor = dynamic(
  () => import("@/components/custom-cursor").then((m) => ({ default: m.CustomCursor })),
  { ssr: false }
)
const GrainOverlay = dynamic(
  () => import("@/components/grain-overlay").then((m) => ({ default: m?.GrainOverlay ?? (() => null) })),
  { ssr: false }
)
import {
  FACE_EMOTION_LABELS,
  getEmotionShortLabel,
  type FaceEmotion,
} from "@/data/face-emotion-training"
import { useFaceDetection } from "@/lib/useFaceDetection"
import { useSignLanguage, signToText, preloadHandsModel, setActiveCalibration, curl, handSize, extractFeatures } from "@/lib/useSignLanguage"
import {
  loadCalibration, saveCalibration,
  computeCalibration, SAMPLES_NEEDED, DEFAULT_CALIBRATION,
  type UserCalibration, type FrameFeatures
} from "@/lib/signCalibration"
const FaceMeshCanvas = dynamic(() => import("./FaceMeshCanvas"), { ssr: false })
const SignLanguageCanvas = dynamic(() => import("./SignLanguageCanvas"), { ssr: false })
import {
  appendEmotion,
  getWeeklySummary,
  getWeeklyTrend,
  getMonthlyMoodTarget,
  setMonthlyMoodTarget,
  getMonthlyTargetProgress,
  getSessionMoodSummary,
  getSessionEmotions,
} from "@/lib/emotion-storage"

/* ─── types ─── */
type Message = {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: Date
  inputType?: "text" | "voice" | "camera"
}

type ChatSession = {
  id: string
  title: string
  messages: Message[]
  createdAt: Date
  lastMessage?: string
}

/* ─── localStorage (persist sessions + active + messages + behavior) ─── */
const STORAGE_KEY = "wellness-ai-chat"
const BEHAVIOR_STORAGE_KEY = "wellness-ai-behavior"
const NOTION_TOKEN_KEY = "wellness-notion-token"
const NOTION_DATABASE_ID_KEY = "wellness-notion-database-id"
const API_UNAVAILABLE_MSG = "I'm having trouble connecting right now. Please try again in a moment."

async function fetchRunApi(payload: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  let res: Response
  try {
    res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    })
  } catch {
    return API_UNAVAILABLE_MSG
  }
  if (!res.ok) return API_UNAVAILABLE_MSG
  let data: unknown
  try {
    data = await res.json()
  } catch {
    return API_UNAVAILABLE_MSG
  }
  const text = typeof (data as { text?: unknown }).text === "string" ? (data as { text: string }).text.trim() : ""
  return text.length > 0 ? text : API_UNAVAILABLE_MSG
}

/** Streaming version — calls onChunk with accumulated text, resolves with final string */
async function streamRunApi(
  payload: Record<string, unknown>,
  onChunk: (accumulated: string) => void,
  signal?: AbortSignal
): Promise<string> {
  let res: Response
  try {
    res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(payload),
      signal,
    })
  } catch {
    return API_UNAVAILABLE_MSG
  }
  if (!res.ok || !res.body) return API_UNAVAILABLE_MSG

  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let accumulated = ""
  let buf = ""

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      const lines = buf.split("\n")
      buf = lines.pop() ?? ""
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith("data:")) continue
        const data = trimmed.slice(5).trim()
        if (data === "[DONE]") continue
        try {
          const ev = JSON.parse(data) as { text?: string; error?: boolean }
          if (ev.error) return accumulated || API_UNAVAILABLE_MSG
          if (ev.text) {
            accumulated += ev.text
            onChunk(accumulated)
          }
        } catch { /* skip */ }
      }
    }
  } catch {
    return accumulated || API_UNAVAILABLE_MSG
  }

  return accumulated || API_UNAVAILABLE_MSG
}

/** Very lightweight markdown → safe HTML for AI messages */
function renderMarkdown(text: string): string {
  return text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code class=\"rounded bg-foreground/10 px-1 py-0.5 font-mono text-[13px]\">$1</code>")
    .replace(/^[-•]\s+(.+)$/gm, "<li class=\"ml-4 list-disc\">$1</li>")
    .replace(/(<li[^>]*>.*<\/li>\n?)+/g, "<ul class=\"space-y-0.5 my-1\">$&</ul>")
    .replace(/\n/g, "<br/>")
}

type NotionTaskItem = { id: string; title: string; done: boolean; createdAt: string; completedAt: string | null }

function serializeSession(s: ChatSession): ChatSession & { createdAt: string; messages: { timestamp: string }[] } {
  return {
    ...s,
    createdAt: s.createdAt.toISOString(),
    messages: s.messages.map((m) => ({ ...m, timestamp: m.timestamp.toISOString() })),
  } as ChatSession & { createdAt: string; messages: { timestamp: string }[] }
}

function parseSession(s: ChatSession & { createdAt: string; messages: { timestamp: string }[] }): ChatSession {
  return {
    ...s,
    createdAt: new Date(s.createdAt),
    messages: s.messages.map((m) => ({ ...m, timestamp: new Date((m as { timestamp: string }).timestamp) })),
  }
}

function loadFromStorage(): { sessions: ChatSession[]; activeId: string; messages: Message[] } | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as { sessions: (ChatSession & { createdAt: string; messages: { timestamp: string }[] })[]; activeId: string }
    const sessions = data.sessions.map(parseSession)
    const active = sessions.find((s) => s.id === data.activeId)
    const messages = active?.messages?.length ? active.messages : [WELCOME_MESSAGE]
    return { sessions, activeId: data.activeId || sessions[0]?.id || "s1", messages }
  } catch {
    return null
  }
}

function saveToStorage(sessions: ChatSession[], activeId: string, messages: Message[]) {
  if (typeof window === "undefined") return
  try {
    const updated = sessions.map((s) =>
      s.id === activeId
        ? {
            ...s,
            messages,
            lastMessage: messages.length ? (messages[messages.length - 1].content.slice(0, 80) + (messages[messages.length - 1].content.length > 80 ? "…" : "")) : s.lastMessage,
            title: s.title === "New conversation" && messages.some((m) => m.role === "user")
              ? (messages.find((m) => m.role === "user")?.content.slice(0, 40) || s.title) + ((messages.find((m) => m.role === "user")?.content?.length ?? 0) > 40 ? "…" : "")
              : s.title,
          }
        : s
    )
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions: updated.map(serializeSession), activeId }))
  } catch {
    /* ignore */
  }
}

const WELCOME_MESSAGE: Message = {
  id: "welcome",
  role: "assistant",
  content:
    "Hi. I'm here to listen and chat—about stress, small stuff, or anything on your mind. You can type, use the mic so I can talk back, or turn on the camera. What's up?",
  timestamp: new Date(),
}

const QUICK_MOODS: FaceEmotion[] = [
  { emotion: "happy and content", confidence: 94, category: "positive" },
  { emotion: "generally relaxed", confidence: 88, category: "calm" },
  { emotion: "mildly anxious", confidence: 73, category: "anxiety" },
  { emotion: "sad or down", confidence: 79, category: "sad" },
  { emotion: "tired or drained", confidence: 71, category: "low_energy" },
  { emotion: "neutral calm", confidence: 90, category: "neutral" },
]

/* ─── component ─── */
export default function ChatPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false) // default closed; auto-opens on desktop
  const [message, setMessage] = useState("")
  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE])
  const [customBehavior, setCustomBehavior] = useState("")
  const [isCameraOn, setIsCameraOn] = useState(false)
  const [showCameraPanel, setShowCameraPanel] = useState(false)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [isStreaming, setIsStreaming] = useState(false)
  const [failedMsgId, setFailedMsgId] = useState<string | null>(null)
  const [lastPayload, setLastPayload] = useState<Record<string, unknown> | null>(null)
  const [activeSessionId, setActiveSessionId] = useState("s1")
  const [currentEmotionLevel, setCurrentEmotionLevel] = useState<FaceEmotion | null>(null)
  const [speakReplies, setSpeakReplies] = useState(false)
  const [didHydrate, setDidHydrate] = useState(false)
  const [moodTargetInput, setMoodTargetInput] = useState("")
  const [emotionLogVersion, setEmotionLogVersion] = useState(0)
  const [weeklySummary, setWeeklySummary] = useState<{ dateKey: string; label: string; score: number; count: number }[]>([])
  const [weeklyTrend, setWeeklyTrend] = useState<"improving" | "declining" | "stable">("stable")
  const [monthlyProgress, setMonthlyProgress] = useState<{ target: string; matchDays: number; totalDays: number } | null>(null)
  const [showVoicePopup, setShowVoicePopup] = useState(false)
  const [voicePopupMessages, setVoicePopupMessages] = useState<Message[]>([])
  const [voicePopupLang, setVoicePopupLang] = useState<"en" | "hi">("en")
  const [voicePopupRecording, setVoicePopupRecording] = useState(false)
  const [detectedFaces, setDetectedFaces] = useState<{ box: { x: number; y: number; width: number; height: number }; emotion: string; confidence: number; expressions?: Record<string, number> }[]>([])
  const [videoNaturalSize, setVideoNaturalSize] = useState({ w: 0, h: 0 })
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 })
  const [meshModelsReady, setMeshModelsReady] = useState(false)
  const [meshLandmarks, setMeshLandmarks] = useState<Array<{ x: number; y: number }> | null>(null)
  const videoContainerRef = useRef<HTMLDivElement>(null)
  const [voicePopupTyping, setVoicePopupTyping] = useState(false)
  const [voicePopupSpeaking, setVoicePopupSpeaking] = useState(false)
  const voicePopupRecognitionRef = useRef<{ stop: () => void } | null>(null)
  const voicePopupTranscriptRef = useRef("")
  const voicePopupAccumulatedRef = useRef("")
  const [voicePopupLiveTranscript, setVoicePopupLiveTranscript] = useState("")
  const voicePopupRestartListeningRef = useRef<() => void>(() => {})
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  /* ─── sign language state ─── */
  const [showSignPanel, setShowSignPanel] = useState(false)
  const [signMode, setSignMode] = useState<"chat" | "converse">("chat")
  const [showSignRef, setShowSignRef] = useState(false)
  const [signAutoSendCountdown, setSignAutoSendCountdown] = useState<number | null>(null)
  const [userCalibration, setUserCalibration] = useState<UserCalibration>(DEFAULT_CALIBRATION)
  const [showCalibration, setShowCalibration] = useState(false)
  const [calibStep, setCalibStep] = useState<"flat" | "fist" | "spread" | "done">("flat")
  const [calibCountdown, setCalibCountdown] = useState(0)
  const [calibProgress, setCalibProgress] = useState(0)
  const calibFlatSamples = useRef<FrameFeatures[]>([])
  const calibFistSamples = useRef<FrameFeatures[]>([])
  const calibSpreadSamples = useRef<FrameFeatures[]>([])
  const calibCapturing = useRef(false)
  const calibTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const signAutoSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const signCountdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const submitSignTranscriptRef = useRef<() => unknown>(() => {})
  // Converse mode: buffer accumulated new text, debounce send by 1.5s
  const converseSignBufferRef = useRef("")
  const converseSignTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [showMeetPopup, setShowMeetPopup] = useState(false)
  const [showInfoPanel, setShowInfoPanel] = useState(false)
  const [signCamError, setSignCamError] = useState<string | null>(null)
  const [signPanelMessages, setSignPanelMessages] = useState<{ id: string; role: "user" | "assistant"; content: string }[]>([])
  const [signPanelLoading, setSignPanelLoading] = useState(false)
  const signPanelEndRef = useRef<HTMLDivElement>(null)
  const signVideoRef = useRef<HTMLVideoElement>(null)
  const signStreamRef = useRef<MediaStream | null>(null)
  const sendVoicePopupMessageRef = useRef<(content: string) => void>(() => {})
  const showVoicePopupRef = useRef(false)
  useEffect(() => {
    // Track both voice popup AND meet popup — both use voice state
    showVoicePopupRef.current = showVoicePopup || showMeetPopup
  }, [showVoicePopup, showMeetPopup])
  const [voiceSupported, setVoiceSupported] = useState(false)
  const [userSelectedMood, setUserSelectedMood] = useState<FaceEmotion | null>(null)
  const userSelectedMoodRef = useRef<FaceEmotion | null>(null)
  const lastEmotionBandRef = useRef<"focused" | "neutral" | "distant">("neutral")
  useEffect(() => {
    userSelectedMoodRef.current = userSelectedMood
  }, [userSelectedMood])
  const [showSessionAlert, setShowSessionAlert] = useState(false)
  const [sessionAlertData, setSessionAlertData] = useState<{ messageCount: number; moodSummary: { label: string; count: number; score: number }[] } | null>(null)
  const [pendingNewChat, setPendingNewChat] = useState(false)
  const sessionStartRef = useRef(Date.now())
  const [notionToken, setNotionToken] = useState("")
  const [notionDatabaseId, setNotionDatabaseId] = useState("")
  const [notionTasks, setNotionTasks] = useState<NotionTaskItem[]>([])
  const [notionLoading, setNotionLoading] = useState(false)
  const [notionError, setNotionError] = useState<string | null>(null)
  const [newNotionTaskTitle, setNewNotionTaskTitle] = useState("")
  const [showNotionPanel, setShowNotionPanel] = useState(false)
  const [behaviorSaved, setBehaviorSaved] = useState(false)
  useEffect(() => {
    setVoiceSupported(
      !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition)
    )
  }, [])
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([
    {
      id: "s1",
      title: "Feeling anxious about work",
      messages: [],
      createdAt: new Date(Date.now() - 86400000),
      lastMessage: "Let's work on some coping strategies...",
    },
    {
      id: "s2",
      title: "Mood check-in: Happy day",
      messages: [],
      createdAt: new Date(Date.now() - 172800000),
      lastMessage: "That's wonderful to hear! Celebrating...",
    },
    {
      id: "s3",
      title: "Stress management session",
      messages: [],
      createdAt: new Date(Date.now() - 259200000),
      lastMessage: "Deep breathing can really help with...",
    },
    {
      id: "s4",
      title: "Morning gratitude practice",
      messages: [],
      createdAt: new Date(Date.now() - 432000000),
      lastMessage: "Gratitude journaling is a powerful way...",
    },
    {
      id: "s5",
      title: "Sleep quality concerns",
      messages: [],
      createdAt: new Date(Date.now() - 604800000),
      lastMessage: "A consistent wind-down routine can...",
    },
  ])

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const voiceMessagesEndRef = useRef<HTMLDivElement>(null)
  const signTranscriptEndRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const shaderContainerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const faceMonitorIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const hasMountedRef = useRef(false)
  const lastLoggedEmotionRef = useRef<string>("")
  const lastEmotionLogTimeRef = useRef<number>(0)

  // Load personal sign calibration on mount
  useEffect(() => {
    const cal = loadCalibration()
    setUserCalibration(cal)
    setActiveCalibration(cal)
  }, [])
  const mirroredLandmarksRef = useRef<Array<{ x: number; y: number }> | null>(null)
  const speechSynthRef = useRef<SpeechSynthesis | null>(null)

  /* ─── real face-api.js detection hook ─── */
  const { result: faceApiResult, modelsReady: faceModelsReady } = useFaceDetection(videoRef, isCameraOn, 200)

  /* ─── sign language detection hook — ONLY active when sign panel is open ─── */
  const { result: signResult, modelsReady: signModelsReady, error: signModelError, clearTranscript: clearSignTranscript } = useSignLanguage(signVideoRef, showSignPanel)

  /* ─── face detection on sign panel camera (runs in parallel with hand detection) ─── */
  const { result: signFaceResult } = useFaceDetection(signVideoRef, showSignPanel, 300)
  const signFaceResultRef = useRef<typeof signFaceResult>(null)
  useEffect(() => { signFaceResultRef.current = signFaceResult }, [signFaceResult])

  /* ─── auto-open sidebar on desktop ─── */
  useEffect(() => {
    if (window.innerWidth >= 768) setSidebarOpen(true)
    const onResize = () => {
      if (window.innerWidth < 768) setSidebarOpen(false)
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  /* ─── load session list + "How should I respond?" from localStorage (client-only) ─── */
  useEffect(() => {
    const data = loadFromStorage()
    if (data) {
      setChatSessions(data.sessions)
      setActiveSessionId(data.activeId)
      /* Do not setMessages(data.messages) — always start with fresh welcome for real-time feel */
    }
    try {
      const t = localStorage.getItem(NOTION_TOKEN_KEY)
      const d = localStorage.getItem(NOTION_DATABASE_ID_KEY)
      if (typeof t === "string") setNotionToken(t)
      if (typeof d === "string") setNotionDatabaseId(d)
      const raw = localStorage.getItem(BEHAVIOR_STORAGE_KEY)
      if (typeof raw === "string") setCustomBehavior(raw)
    } catch {
      /* ignore */
    }
    hasMountedRef.current = true
    setDidHydrate(true)
    // Pre-warm MediaPipe Hands so it's ready when user opens sign panel
    preloadHandsModel()
  }, [])

  /* ─── keep active session in sync with current messages ─── */
  useEffect(() => {
    setChatSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              messages,
              lastMessage: messages.length ? messages[messages.length - 1].content.slice(0, 80) + (messages[messages.length - 1].content.length > 80 ? "…" : "") : s.lastMessage,
              title:
                s.title === "New conversation" && messages.some((m) => m.role === "user")
                  ? (messages.find((m) => m.role === "user")?.content.slice(0, 40) || s.title) + ((messages.find((m) => m.role === "user")?.content?.length ?? 0) > 40 ? "…" : "")
                  : s.title,
            }
          : s
      )
    )
  }, [messages, activeSessionId])

  /* ─── persist to localStorage when state changes ─── */
  useEffect(() => {
    if (!didHydrate) return
    saveToStorage(chatSessions, activeSessionId, messages)
  }, [didHydrate, chatSessions, activeSessionId, messages])

  /* ─── persist customBehavior with debounce (so we don't overwrite on first paint) ─── */
  useEffect(() => {
    if (!didHydrate) return
    const t = setTimeout(() => {
      try {
        localStorage.setItem(BEHAVIOR_STORAGE_KEY, customBehavior)
      } catch {
        /* ignore */
      }
    }, 400)
    return () => clearTimeout(t)
  }, [didHydrate, customBehavior])

  /* ─── real-time scroll to latest message when messages or typing state changes ─── */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages.length, isTyping])

  /* ─── shader load (super fast: show UI within 400ms) ─── */
  useEffect(() => {
    const check = () => {
      if (shaderContainerRef.current) {
        const c = shaderContainerRef.current.querySelector("canvas")
        if (c && c.width > 0 && c.height > 0) {
          setIsLoaded(true)
          return true
        }
      }
      return false
    }
    if (check()) return
    const iv = setInterval(() => { if (check()) clearInterval(iv) }, 60)
    const fb = setTimeout(() => setIsLoaded(true), 400)
    return () => { clearInterval(iv); clearTimeout(fb) }
  }, [])


  /* auto-scroll */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, isTyping])

  /* cleanup camera */
  useEffect(() => {
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    }
  }, [])

  /* ─── sign language camera: start/stop when panel opens/closes ─── */
  useEffect(() => {
    if (!showSignPanel) {
      if (signStreamRef.current) {
        signStreamRef.current.getTracks().forEach((t) => t.stop())
        signStreamRef.current = null
      }
      if (signVideoRef.current) signVideoRef.current.srcObject = null
      setSignCamError(null)
      return
    }

    let stopped = false
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16/9 } } })
      .then((stream) => {
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return }
        signStreamRef.current = stream
        const v = signVideoRef.current
        if (v) { v.srcObject = stream; v.play().catch(() => {}) }
      })
      .catch(() => {
        if (!stopped) setSignCamError("Camera access denied. Allow camera to use sign language.")
      })

    return () => {
      stopped = true
      if (signStreamRef.current) {
        signStreamRef.current.getTracks().forEach((t) => t.stop())
        signStreamRef.current = null
      }
    }
  }, [showSignPanel])

  /* sync mood target + graph data when panel opens (avoids reading localStorage every render) */
  useEffect(() => {
    if (showCameraPanel || showInfoPanel) {
      const t = getMonthlyMoodTarget()
      setMoodTargetInput(t?.target ?? "")
      setWeeklySummary(getWeeklySummary())
      setWeeklyTrend(getWeeklyTrend())
      setMonthlyProgress(getMonthlyTargetProgress())
    }
  }, [showCameraPanel, showInfoPanel, emotionLogVersion])

  /* video: set stream on element after it mounts (fixes video not showing in realtime) */
  useEffect(() => {
    if (!isCameraOn || !streamRef.current) return
    const video = videoRef.current
    if (video) {
      video.srcObject = streamRef.current
      video.play().catch(() => {})
    }
  }, [isCameraOn])

  /* face monitoring: slower interval to reduce lag; log only (no graph re-render every tick) */
  useEffect(() => {
    if (!isCameraOn) {
      if (faceMonitorIntervalRef.current) {
        clearInterval(faceMonitorIntervalRef.current)
        faceMonitorIntervalRef.current = null
      }
      return
    }
    faceMonitorIntervalRef.current = setInterval(() => {
      if (userSelectedMood) return
      const neutral = FACE_EMOTION_LABELS.find((l) => l.emotion === "neutral calm") ?? FACE_EMOTION_LABELS[0]
      const e = { emotion: neutral.emotion, confidence: 88, category: neutral.category }
      setCurrentEmotionLevel(e)
      appendEmotion(e.emotion, e.confidence)
    }, 4500)
    return () => {
      if (faceMonitorIntervalRef.current) {
        clearInterval(faceMonitorIntervalRef.current)
        faceMonitorIntervalRef.current = null
      }
    }
  }, [isCameraOn, userSelectedMood])

  /* ─── sanitize text for TTS: remove markdown, limit length for natural speech ─── */
  const sanitizeForSpeech = useCallback((text: string, maxLen = 400) => {
    let s = text
      .replace(/\*\*?([^*]+)\*\*?/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
    if (s.length > maxLen) s = s.slice(0, maxLen).replace(/\s+\S*$/, "") + "."
    return s || text.slice(0, maxLen)
  }, [])

  /* ─── pick best available TTS voice ─── */
  const pickBestVoice = useCallback((synth: SpeechSynthesis, lang: "en" | "hi" = "en") => {
    const voices = synth.getVoices()
    if (lang === "hi") {
      // Priority order: best quality → broader match
      // macOS/iOS: "Lekha (Enhanced)" is neural-quality Hindi
      // Chrome: "Google हिन्दी" is excellent
      // Android: usually has hi-IN system voice
      return (
        voices.find((v) => v.name === "Lekha (Enhanced)") ??
        voices.find((v) => v.name === "Lekha") ??
        voices.find((v) => v.name === "Google हिन्दी") ??
        voices.find((v) => v.name === "Google Hindi") ??
        voices.find((v) => /^Microsoft.*Hindi/i.test(v.name)) ??      // Windows
        voices.find((v) => v.name.toLowerCase().includes("hindi") && v.lang === "hi-IN") ??
        voices.find((v) => v.name.toLowerCase().includes("hindi")) ??
        voices.find((v) => v.lang === "hi-IN") ??
        voices.find((v) => v.lang === "hi") ??
        voices.find((v) => v.lang.startsWith("hi")) ??
        null  // if no Hindi voice at all, let browser use hi-IN lang tag on utterance
      )
    }
    // Priority: macOS Enhanced Neural > Google Neural > standard warm voices
    return (
      voices.find((v) => v.name === "Ava (Enhanced)") ??
      voices.find((v) => v.name === "Samantha (Enhanced)") ??
      voices.find((v) => v.name === "Nicky (Enhanced)") ??
      voices.find((v) => v.name === "Alex (Enhanced)") ??
      voices.find((v) => v.name === "Google US English") ??
      voices.find((v) => v.name === "Google UK English Female") ??
      voices.find((v) => v.name.includes("(Enhanced)") && v.lang.startsWith("en")) ??
      voices.find((v) => v.name.includes("Samantha")) ??
      voices.find((v) => v.name.includes("Ava")) ??
      voices.find((v) => v.name.includes("Karen")) ??
      voices.find((v) => v.name.includes("Moira")) ??
      voices.find((v) => v.lang.startsWith("en-US") && !v.name.includes("Zira") && !v.name.includes("David") && !v.name.includes("Mark")) ??
      voices.find((v) => v.lang.startsWith("en"))
    )
  }, [])

  /* ─── text-to-speech: natural pacing ─── */
  const speakReply = useCallback((text: string) => {
    if (typeof window === "undefined") return
    const synth = window.speechSynthesis
    speechSynthRef.current = synth
    synth.cancel()
    const toSpeak = sanitizeForSpeech(text)
    const u = new SpeechSynthesisUtterance(toSpeak)
    u.rate = 0.87
    u.pitch = 1.0
    u.volume = 1
    const speak = () => {
      const preferred = pickBestVoice(synth)
      if (preferred) u.voice = preferred
      synth.speak(u)
    }
    if (synth.getVoices().length === 0) { synth.onvoiceschanged = () => { synth.onvoiceschanged = null; speak() } } else speak()
  }, [sanitizeForSpeech, pickBestVoice])

  /* ─── send: streaming — text appears word-by-word as it arrives ─── */
  const sendMessage = useCallback(
    async (content: string, inputType: "text" | "voice" | "camera" = "text", retryPayload?: Record<string, unknown>) => {
      const processed = content.trim().replace(/\s+/g, " ")
      if (!processed && !retryPayload) return
      if (isTyping || isStreaming) return

      const aiMsgId = `ai-${Date.now()}`
      setFailedMsgId(null)

      if (!retryPayload) {
        const userMsg: Message = {
          id: Date.now().toString(),
          role: "user",
          content: processed,
          timestamp: new Date(),
          inputType,
        }
        setMessages((prev) => [...prev, userMsg])
        setMessage("")
      }

      setIsTyping(true)
      setIsStreaming(false)

      const history = messages.slice(-12).map((m) => ({ role: m.role, content: m.content }))
      const payload: Record<string, unknown> = retryPayload ?? {
        message: processed,
        history,
        inputType,
        ...(currentEmotionLevel && isCameraOn ? { face: { emotion: currentEmotionLevel.emotion, confidence: currentEmotionLevel.confidence } } : {}),
        ...(getWeeklyTrend() !== "stable" ? { weeklyTrend: getWeeklyTrend() } : {}),
        ...(customBehavior.trim() ? { customInstructions: customBehavior.trim() } : {}),
      }
      setLastPayload(payload)

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 28000)
      let streamStarted = false
      let finalContent = ""

      try {
        finalContent = await streamRunApi(
          payload,
          (partial) => {
            if (!streamStarted) {
              streamStarted = true
              setIsTyping(false)
              setIsStreaming(true)
              setMessages((prev) => [
                ...prev,
                { id: aiMsgId, role: "assistant", content: partial, timestamp: new Date() },
              ])
            } else {
              setMessages((prev) => prev.map((m) => m.id === aiMsgId ? { ...m, content: partial } : m))
            }
          },
          controller.signal
        )
        clearTimeout(timeoutId)

        if (!streamStarted) {
          // streaming returned empty — fallback
          setIsTyping(false)
          if (finalContent && finalContent !== API_UNAVAILABLE_MSG) {
            setMessages((prev) => [
              ...prev,
              { id: aiMsgId, role: "assistant", content: finalContent, timestamp: new Date() },
            ])
          } else {
            setFailedMsgId(aiMsgId)
            setMessages((prev) => [
              ...prev,
              { id: aiMsgId, role: "assistant", content: API_UNAVAILABLE_MSG, timestamp: new Date() },
            ])
          }
        } else {
          setMessages((prev) => prev.map((m) => m.id === aiMsgId ? { ...m, content: finalContent } : m))
          if (finalContent === API_UNAVAILABLE_MSG) setFailedMsgId(aiMsgId)
        }
      } catch {
        clearTimeout(timeoutId)
        setIsTyping(false)
        setFailedMsgId(aiMsgId)
        setMessages((prev) => {
          const has = prev.some((m) => m.id === aiMsgId)
          if (has) return prev.map((m) => m.id === aiMsgId ? { ...m, content: API_UNAVAILABLE_MSG } : m)
          return [...prev, { id: aiMsgId, role: "assistant", content: API_UNAVAILABLE_MSG, timestamp: new Date() }]
        })
      }

      setIsStreaming(false)
      if (speakReplies && finalContent && finalContent !== API_UNAVAILABLE_MSG) speakReply(finalContent)
    },
    [messages, speakReplies, speakReply, currentEmotionLevel, isCameraOn, customBehavior, isTyping, isStreaming, failedMsgId]
  )

  /* ─── voice pop-up: human-like assistant (Hindi/English), listens and speaks ─── */
  const speakInPopup = useCallback((text: string, lang: "en" | "hi", onEnd?: () => void) => {
    if (typeof window === "undefined") return
    const synth = window.speechSynthesis
    synth.cancel()
    // Stop mic while AI speaks — prevents feedback loop; onEnd restarts it
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null }
    const activeRec = voicePopupRecognitionRef.current
    if (activeRec) {
      voicePopupRecognitionRef.current = null // prevent onend from auto-restarting
      setVoicePopupRecording(false)
      try { activeRec.stop() } catch { /* ignore */ }
    }
    const toSpeak = sanitizeForSpeech(text, 350)
    const u = new SpeechSynthesisUtterance(toSpeak)
    // Hindi: 0.85 rate sounds natural (not dragging), 1.08 pitch gives elegant Indian feminine tone
    // English: 0.87 rate, neutral pitch
    u.rate   = lang === "hi" ? 0.85 : 0.87
    u.pitch  = lang === "hi" ? 1.08 : 1.0
    u.volume = 1
    u.lang   = lang === "hi" ? "hi-IN" : "en-US"
    u.onstart = () => setVoicePopupSpeaking(true)
    u.onend = () => { setVoicePopupSpeaking(false); if (onEnd) onEnd() }
    u.onerror = () => { setVoicePopupSpeaking(false); if (onEnd) onEnd() }
    const speak = () => {
      const preferred = pickBestVoice(synth, lang)
      if (preferred) u.voice = preferred
      synth.speak(u)
    }
    if (synth.getVoices().length === 0) { synth.onvoiceschanged = () => { synth.onvoiceschanged = null; speak() } } else speak()
  }, [sanitizeForSpeech, pickBestVoice])

  const sendVoicePopupMessage = useCallback(async (content: string) => {
    const processed = content.trim().replace(/\s+/g, " ")
    if (!processed) return
    if (processed === "I didn't catch that—please try again." || processed.includes("समझ नहीं पाया")) return
    const userMsg: Message = { id: Date.now().toString(), role: "user", content: processed, timestamp: new Date(), inputType: "voice" }
    setVoicePopupMessages((prev) => [...prev, userMsg])
    setVoicePopupTyping(true)
    // Do NOT include the current message in history — buildMessages appends it separately
    const history = voicePopupMessages.map((m) => ({ role: m.role, content: m.content }))
    const body: { message: string; history: { role: string; content: string }[]; inputType: string; lang: "en" | "hi"; face?: { emotion: string; confidence: number; expressions?: string }; weeklyTrend?: string; customInstructions?: string } = {
      message: processed,
      history,
      inputType: "voice",
      lang: voicePopupLang,
    }
    if (currentEmotionLevel && isCameraOn) {
      const exprSummary = faceApiResult?.expressions
        ? Object.entries(faceApiResult.expressions as Record<string, number>)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .filter(([, v]) => v > 0.05)
            .map(([k, v]) => `${k}:${Math.round(v * 100)}%`)
            .join(", ")
        : undefined
      body.face = { emotion: currentEmotionLevel.emotion, confidence: currentEmotionLevel.confidence, ...(exprSummary ? { expressions: exprSummary } : {}) }
    }
    // Sign panel face detection overrides main camera when sign panel is active
    if (signFaceResultRef.current) {
      const sf = signFaceResultRef.current
      body.face = { emotion: sf.emotion, confidence: sf.confidence }
    }
    const trend = getWeeklyTrend()
    if (trend !== "stable") body.weeklyTrend = trend
    if (customBehavior.trim()) body.customInstructions = customBehavior.trim()
    let aiContent: string
    try {
      const controller = new AbortController()
      const t = setTimeout(() => controller.abort(), 20000)
      aiContent = await fetchRunApi(body, controller.signal)
      clearTimeout(t)
    } catch {
      aiContent = API_UNAVAILABLE_MSG
    }
    setVoicePopupTyping(false)
    const aiMsg: Message = { id: (Date.now() + 1).toString(), role: "assistant", content: aiContent, timestamp: new Date() }
    setVoicePopupMessages((prev) => [...prev, aiMsg])
    speakInPopup(aiContent, voicePopupLang, () => {
      if (showVoicePopupRef.current) voicePopupRestartListeningRef.current?.()
    })
  }, [voicePopupMessages, voicePopupLang, speakInPopup, currentEmotionLevel, isCameraOn, customBehavior])

  const startVoiceListening = useCallback(() => {
    if (!voiceSupported) return
    const Rec = (window as unknown as { SpeechRecognition?: new () => { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: (e: unknown) => void; onerror: () => void }; webkitSpeechRecognition?: new () => { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: (e: unknown) => void; onerror: () => void } }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: (e: unknown) => void; onerror: () => void } }).webkitSpeechRecognition
    voicePopupTranscriptRef.current = ""
    voicePopupAccumulatedRef.current = ""
    setVoicePopupLiveTranscript("")
    if (Rec) {
      try {
        const recognition = new Rec()
        recognition.continuous = true
        recognition.interimResults = true
        recognition.lang = voicePopupLang === "hi" ? "hi-IN" : "en-US"
        const triggerSilenceSend = () => {
          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
          silenceTimerRef.current = setTimeout(() => {
            const transcript = voicePopupTranscriptRef.current.trim()
            if (!transcript || !showVoicePopupRef.current) return
            // auto-send on silence
            if (voicePopupRecognitionRef.current === recognition) {
              recognition.stop()
              voicePopupRecognitionRef.current = null
              setVoicePopupRecording(false)
              setVoicePopupLiveTranscript("")
              voicePopupAccumulatedRef.current = ""
              sendVoicePopupMessageRef.current(transcript)
            }
          }, 1500)
        }

        recognition.onresult = (e: unknown) => {
          const ev = e as { resultIndex: number; results: Iterable<{ isFinal: boolean; length: number; [i: number]: { transcript: string } }> }
          const results = Array.from(ev.results)
          let accumulated = voicePopupAccumulatedRef.current
          let gotFinal = false
          for (let i = 0; i < results.length; i++) {
            const r = results[i]
            const t = (r[0] as { transcript?: string } | undefined)?.transcript ?? ""
            if (r.isFinal && t) { accumulated = accumulated ? `${accumulated} ${t}` : t; gotFinal = true }
          }
          voicePopupAccumulatedRef.current = accumulated
          const last = results[results.length - 1]
          const lastTranscript = (last?.[0] as { transcript?: string } | undefined)?.transcript ?? ""
          const full = last?.isFinal ? accumulated : (accumulated ? `${accumulated} ${lastTranscript}` : lastTranscript)
          voicePopupTranscriptRef.current = full.trim()
          setVoicePopupLiveTranscript(full.trim())
          // Start silence timer on any final result
          if (gotFinal && full.trim()) triggerSilenceSend()
        }
        recognition.onerror = () => {
          voicePopupTranscriptRef.current = voicePopupAccumulatedRef.current
          setVoicePopupLiveTranscript(voicePopupAccumulatedRef.current)
        }
        ;(recognition as unknown as { onend: () => void }).onend = () => {
          // If still supposed to be recording and popup is open, restart (browser may stop continuous mode on silence/error)
          if (voicePopupRecognitionRef.current === recognition && showVoicePopupRef.current) {
            try {
              recognition.start()
            } catch {
              voicePopupRecognitionRef.current = null
              setVoicePopupRecording(false)
            }
          }
        }
        recognition.start()
        voicePopupRecognitionRef.current = recognition
        setVoicePopupRecording(true)
      } catch {
        voicePopupRecognitionRef.current = null
      }
    }
  }, [voiceSupported, voicePopupLang])

  useEffect(() => {
    voicePopupRestartListeningRef.current = startVoiceListening
  }, [startVoiceListening])

  useEffect(() => {
    sendVoicePopupMessageRef.current = sendVoicePopupMessage
  }, [sendVoicePopupMessage])

  /* ─── auto-scroll voice popup transcript ─── */
  useEffect(() => {
    voiceMessagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [voicePopupMessages, voicePopupTyping, voicePopupLiveTranscript])

  /* ─── auto-scroll sign language transcript / conversation ─── */
  useEffect(() => {
    signTranscriptEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [signResult.transcript, signResult.currentWord, voicePopupMessages, voicePopupTyping, voicePopupSpeaking])

  useEffect(() => {
    if (showVoicePopup && voiceSupported) {
      const t = setTimeout(() => {
        if (showVoicePopupRef.current) startVoiceListening()
      }, 600)
      return () => clearTimeout(t)
    } else if (!showVoicePopup) {
      // Stop recognition and TTS when popup closes
      if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null }
      if (voicePopupRecognitionRef.current) {
        voicePopupRecognitionRef.current.stop()
        voicePopupRecognitionRef.current = null
      }
      setVoicePopupRecording(false)
      setVoicePopupLiveTranscript("")
      voicePopupTranscriptRef.current = ""
      voicePopupAccumulatedRef.current = ""
      if (typeof window !== "undefined") window.speechSynthesis?.cancel()
      setVoicePopupSpeaking(false)
    }
  }, [showVoicePopup, voiceSupported, startVoiceListening])

  // Restart recognition with new language when toggled mid-session
  useEffect(() => {
    if (!showVoicePopupRef.current || !voicePopupRecording) return
    voicePopupRecognitionRef.current?.stop()
    voicePopupRecognitionRef.current = null
    setVoicePopupRecording(false)
    voicePopupTranscriptRef.current = voicePopupAccumulatedRef.current
    setVoicePopupLiveTranscript(voicePopupAccumulatedRef.current)
    const t = setTimeout(() => {
      if (showVoicePopupRef.current) startVoiceListening()
    }, 200)
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voicePopupLang])

  const [voicePopupNoInputHint, setVoicePopupNoInputHint] = useState(false)
  const toggleVoicePopupRecording = useCallback(() => {
    if (!voiceSupported) return
    if (voicePopupRecording) {
      voicePopupRecognitionRef.current?.stop()
      voicePopupRecognitionRef.current = null
      setVoicePopupRecording(false)
      setVoicePopupLiveTranscript("")
      const transcript = voicePopupTranscriptRef.current.trim()
      if (transcript) {
        voicePopupAccumulatedRef.current = ""
        sendVoicePopupMessage(transcript)
      } else {
        setVoicePopupNoInputHint(true)
        setTimeout(() => setVoicePopupNoInputHint(false), 2800)
        voicePopupTranscriptRef.current = ""
        voicePopupAccumulatedRef.current = ""
        startVoiceListening()
      }
    } else {
      startVoiceListening()
    }
  }, [voicePopupRecording, voicePopupLang, sendVoicePopupMessage, voiceSupported, startVoiceListening])

  /* ─── track container size for mesh canvas ─── */
  useEffect(() => {
    const container = videoContainerRef.current
    if (!container || !isCameraOn) return
    const update = () => setContainerSize({ w: container.offsetWidth, h: container.offsetHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(container)
    return () => ro.disconnect()
  }, [isCameraOn])

  /* ─── face-api.js result → app state ─── */
  useEffect(() => {
    setMeshModelsReady(faceModelsReady)
    if (!isCameraOn) {
      setDetectedFaces([])
      setMeshLandmarks(null)
      return
    }
    if (!faceApiResult) {
      setDetectedFaces([])
      setMeshLandmarks(null)
      return
    }
    const { emotion, confidence, box, landmarks } = faceApiResult
    const containerW = videoContainerRef.current?.offsetWidth ?? 0
    const containerH = videoContainerRef.current?.offsetHeight ?? 0
    const vw = videoRef.current?.videoWidth ?? 1
    const vh = videoRef.current?.videoHeight ?? 1
    setVideoNaturalSize({ w: vw, h: vh })
    setContainerSize({ w: containerW, h: containerH })

    const scaleX = containerW / vw
    const scaleY = containerH / vh
    // Mirror x because webcam is mirrored
    const mirroredX = containerW - (box.x + box.width) * scaleX

    setDetectedFaces([{
      box: {
        x: mirroredX,
        y: box.y * scaleY,
        width: box.width * scaleX,
        height: box.height * scaleY,
      },
      emotion,
      confidence,
      expressions: faceApiResult.expressions as unknown as Record<string, number>,
    }])

    if (!userSelectedMoodRef.current) {
      const category = FACE_EMOTION_LABELS.find((l) => l.emotion === emotion)?.category
      setCurrentEmotionLevel({ emotion, confidence, category })
      // Only log when emotion changes or every 60s to avoid flooding
      const now = Date.now()
      if (emotion !== lastLoggedEmotionRef.current || now - lastEmotionLogTimeRef.current > 60_000) {
        lastLoggedEmotionRef.current = emotion
        lastEmotionLogTimeRef.current = now
        appendEmotion(emotion, confidence)
        setEmotionLogVersion((v) => v + 1)
      }
    }

    // Mirror landmarks (webcam is mirrored via CSS transform)
    if (landmarks && landmarks.length >= 68) {
      setMeshLandmarks(landmarks.map((p) => ({ x: containerW - p.x * scaleX, y: p.y * scaleY })))
    }
  }, [faceApiResult, isCameraOn, faceModelsReady])

  /* ─── camera (video + emotion from training data; no heavy models for fast load) ─── */
  const toggleCamera = useCallback(async () => {
    if (isCameraOn) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
      setIsCameraOn(false)
      setCurrentEmotionLevel(null)
      setUserSelectedMood(null)
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        })
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
        setIsCameraOn(true)
        const neutral = FACE_EMOTION_LABELS.find((l) => l.emotion === "neutral calm") ?? FACE_EMOTION_LABELS[0]
        const detected = { emotion: neutral.emotion, confidence: 88, category: neutral.category }
        setCurrentEmotionLevel(detected)
        setTimeout(() => {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now().toString(),
              role: "assistant",
              content: `I notice you might be feeling ${detected.emotion} right now. Whatever you're feeling is valid. Would you like to put it into words?`,
              timestamp: new Date(),
              inputType: "camera",
            },
          ])
        }, 1500)
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now().toString(),
            role: "assistant",
            content:
              "I couldn't access your camera. Check browser permissions, or type / use voice to share how you're feeling.",
            timestamp: new Date(),
          },
        ])
      }
    }
  }, [isCameraOn])

  /* ─── session management ─── */
  const deleteSession = useCallback((sessionId: string) => {
    setChatSessions((prev) => prev.filter((s) => s.id !== sessionId))
  }, [])

  /* ─── sign language: conversation mode auto-send (debounced by 1.5s) ─── */
  const prevSignTranscriptRef = useRef("")
  useEffect(() => {
    if (!showSignPanel || signMode !== "converse") {
      prevSignTranscriptRef.current = signResult.transcript
      converseSignBufferRef.current = ""
      if (converseSignTimerRef.current) { clearTimeout(converseSignTimerRef.current); converseSignTimerRef.current = null }
      return
    }
    if (!signResult.transcript) {
      prevSignTranscriptRef.current = ""
      return
    }
    if (signResult.transcript !== prevSignTranscriptRef.current) {
      const prev = prevSignTranscriptRef.current
      const newText = signResult.transcript.slice(prev.length).trim()
      prevSignTranscriptRef.current = signResult.transcript
      if (newText) {
        // Accumulate new words into buffer
        converseSignBufferRef.current = converseSignBufferRef.current
          ? `${converseSignBufferRef.current} ${newText}`
          : newText
        // Reset debounce timer — fires 1.5s after last new word
        if (converseSignTimerRef.current) clearTimeout(converseSignTimerRef.current)
        converseSignTimerRef.current = setTimeout(() => {
          converseSignTimerRef.current = null
          const toSend = converseSignBufferRef.current.trim()
          converseSignBufferRef.current = ""
          if (toSend) sendVoicePopupMessageRef.current(toSend)
        }, 1500)
      }
    }
  }, [signResult.transcript, showSignPanel, signMode])

  /* ─── sign language: send transcript to AI ─── */
  const submitSignTranscript = useCallback(async () => {
    // Clear any running auto-send timer
    if (signAutoSendTimerRef.current) { clearTimeout(signAutoSendTimerRef.current); signAutoSendTimerRef.current = null }
    if (signCountdownIntervalRef.current) { clearInterval(signCountdownIntervalRef.current); signCountdownIntervalRef.current = null }
    setSignAutoSendCountdown(null)
    const parts = [signResult.transcript, signResult.currentWord].filter(Boolean)
    if (!parts.length) return
    const clean = parts.join(" ").replace(/\s+/g, " ").trim()
    clearSignTranscript()
    if (signMode === "converse") {
      sendVoicePopupMessageRef.current(clean)
      return
    }
    // Chat mode: respond inline in the sign panel — panel stays open
    const userMsgId = Date.now().toString()
    const asstMsgId = (Date.now() + 1).toString()
    setSignPanelMessages(prev => [...prev, { id: userMsgId, role: "user", content: clean }])
    setSignPanelLoading(true)
    setTimeout(() => signPanelEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
    // Build history from prior sign panel messages for context
    const signHistory = signPanelMessages.map(m => ({ role: m.role, content: m.content }))
    // Include face emotion detected on sign camera
    const signFacePayload = signFaceResult
      ? { emotion: signFaceResult.emotion, confidence: signFaceResult.confidence }
      : undefined
    const aiText = await streamRunApi(
      { message: clean, history: signHistory, inputType: "text", ...(signFacePayload ? { face: signFacePayload } : {}) },
      (accumulated) => {
        setSignPanelMessages(prev => {
          const exists = prev.find(m => m.id === asstMsgId)
          if (exists) return prev.map(m => m.id === asstMsgId ? { ...m, content: accumulated } : m)
          return [...prev, { id: asstMsgId, role: "assistant", content: accumulated }]
        })
        signPanelEndRef.current?.scrollIntoView({ behavior: "smooth" })
      }
    )
    setSignPanelLoading(false)
    setSignPanelMessages(prev => {
      const exists = prev.find(m => m.id === asstMsgId)
      if (exists) return prev.map(m => m.id === asstMsgId ? { ...m, content: aiText } : m)
      return [...prev, { id: asstMsgId, role: "assistant", content: aiText }]
    })
    setTimeout(() => signPanelEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
  }, [signResult, clearSignTranscript, signMode, signPanelMessages])

  // Keep ref always pointing to latest version (safe inside timers)
  submitSignTranscriptRef.current = submitSignTranscript

  /* ─── sign language: auto-send after 1.5s pause in chat mode ─── */
  useEffect(() => {
    // Only auto-send in chat mode when panel is open, transcript has content, AI not loading
    if (!showSignPanel || signMode !== "chat" || !signResult.transcript || signPanelLoading) {
      if (signAutoSendTimerRef.current) { clearTimeout(signAutoSendTimerRef.current); signAutoSendTimerRef.current = null }
      if (signCountdownIntervalRef.current) { clearInterval(signCountdownIntervalRef.current); signCountdownIntervalRef.current = null }
      setSignAutoSendCountdown(null)
      return
    }
    // Transcript changed → reset countdown (1.5s — hook already enforced 2.2s GAP before committing)
    if (signAutoSendTimerRef.current) clearTimeout(signAutoSendTimerRef.current)
    if (signCountdownIntervalRef.current) clearInterval(signCountdownIntervalRef.current)
    setSignAutoSendCountdown(2)
    let remaining = 2
    signCountdownIntervalRef.current = setInterval(() => {
      remaining -= 1
      setSignAutoSendCountdown(remaining > 0 ? remaining : null)
      if (remaining <= 0 && signCountdownIntervalRef.current) {
        clearInterval(signCountdownIntervalRef.current)
        signCountdownIntervalRef.current = null
      }
    }, 1000)
    signAutoSendTimerRef.current = setTimeout(() => {
      signAutoSendTimerRef.current = null
      submitSignTranscriptRef.current()
    }, 1500)
  }, [signResult.transcript, showSignPanel, signMode, signPanelLoading])

  /* ─── sign calibration: capture frames during calibration mode ─── */
  useEffect(() => {
    if (!showCalibration || !calibCapturing.current) return
    if (!signResult.hands.length) return
    const lm = signResult.hands[0].landmarks
    if (!lm || lm.length < 21) return

    const feats = extractFeatures(lm)

    if (calibStep === "flat") {
      calibFlatSamples.current.push(feats)
      setCalibProgress(Math.min(1, calibFlatSamples.current.length / SAMPLES_NEEDED))
    } else if (calibStep === "fist") {
      calibFistSamples.current.push(feats)
      setCalibProgress(Math.min(1, calibFistSamples.current.length / SAMPLES_NEEDED))
    } else if (calibStep === "spread") {
      calibSpreadSamples.current.push(feats)
      setCalibProgress(Math.min(1, calibSpreadSamples.current.length / SAMPLES_NEEDED))
    }
  }, [signResult.hands, showCalibration, calibStep])

  const startCalibStep = useCallback((step: "flat" | "fist" | "spread") => {
    setCalibStep(step)
    setCalibProgress(0)
    setCalibCountdown(3)
    calibCapturing.current = false
    let count = 3
    const tick = () => {
      count -= 1
      if (count > 0) {
        setCalibCountdown(count)
        calibTimerRef.current = setTimeout(tick, 1000)
      } else {
        setCalibCountdown(0)
        calibCapturing.current = true
        // Auto-advance after capturing enough samples (poll)
        const check = setInterval(() => {
          const needed = SAMPLES_NEEDED
          const got =
            step === "flat" ? calibFlatSamples.current.length :
            step === "fist" ? calibFistSamples.current.length :
            calibSpreadSamples.current.length
          if (got >= needed) {
            clearInterval(check)
            calibCapturing.current = false
            if (step === "flat") { startCalibStep("fist") }
            else if (step === "fist") { startCalibStep("spread") }
            else {
              // All done — compute and save
              const partial = computeCalibration(
                calibFlatSamples.current,
                calibFistSamples.current,
                calibSpreadSamples.current,
              )
              const cal: UserCalibration = { ...DEFAULT_CALIBRATION, ...partial, capturedAt: Date.now() }
              saveCalibration(cal)
              setUserCalibration(cal)
              setActiveCalibration(cal)
              setCalibStep("done")
            }
          }
        }, 80)
      }
    }
    calibTimerRef.current = setTimeout(tick, 1000)
  }, [])

  const beginCalibration = useCallback(() => {
    calibFlatSamples.current = []
    calibFistSamples.current = []
    calibSpreadSamples.current = []
    setCalibStep("flat")
    setCalibProgress(0)
    startCalibStep("flat")
  }, [startCalibStep])

  /* ─── meet popup: open/close ─── */
  const openMeetPopup = useCallback(async () => {
    setShowMeetPopup(true)
    setShowInfoPanel(true)
    if (!isCameraOn) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        })
        streamRef.current = stream
        setIsCameraOn(true)
      } catch { /* ignore */ }
    }
    setTimeout(() => {
      if (voiceSupported && showVoicePopupRef.current !== true) startVoiceListening()
    }, 800)
  }, [isCameraOn, voiceSupported, startVoiceListening])

  const closeMeetPopup = useCallback(() => {
    setShowMeetPopup(false)
    // stop voice if running
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null }
    if (voicePopupRecognitionRef.current) {
      voicePopupRecognitionRef.current.stop()
      voicePopupRecognitionRef.current = null
    }
    setVoicePopupRecording(false)
    setVoicePopupLiveTranscript("")
    voicePopupTranscriptRef.current = ""
    voicePopupAccumulatedRef.current = ""
    if (typeof window !== "undefined") window.speechSynthesis?.cancel()
    setVoicePopupSpeaking(false)
    // stop camera
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setIsCameraOn(false)
    setCurrentEmotionLevel(null)
    setDetectedFaces([])
    setMeshLandmarks(null)
  }, [])

  const doStartNewChat = useCallback(() => {
    const newId = "s-" + Date.now()
    setChatSessions((prev) => [
      {
        id: newId,
        title: "New conversation",
        messages: [],
        createdAt: new Date(),
        lastMessage: "Starting fresh...",
      },
      ...prev,
    ])
    setActiveSessionId(newId)
    setMessages([
      {
        id: "welcome-" + Date.now(),
        role: "assistant",
        content: "Fresh start. Take your time—what's on your mind right now?",
        timestamp: new Date(),
      },
    ])
    sessionStartRef.current = Date.now()
  }, [])

  const startNewChat = useCallback(() => {
    const sessionEmotions = getSessionEmotions(sessionStartRef.current)
    const hasData = messages.some((m) => m.role === "user" || (m.role === "assistant" && m.id !== "welcome")) || sessionEmotions.length > 0
    if (hasData) {
      setSessionAlertData({
        messageCount: messages.filter((m) => m.role === "user").length,
        moodSummary: getSessionMoodSummary(sessionStartRef.current),
      })
      setShowSessionAlert(true)
      setPendingNewChat(true)
    } else {
      doStartNewChat()
    }
  }, [messages, doStartNewChat])

  const loadSession = useCallback((session: ChatSession) => {
    sessionStartRef.current = Date.now()
    setActiveSessionId(session.id)
    /* Real-time only: do not show previous messages; start with welcome for this session */
    setMessages([
      {
        id: "session-" + session.id + "-" + Date.now(),
        role: "assistant",
        content: `You're in "${session.title}". Send a message to continue in real time.`,
        timestamp: new Date(),
      },
    ])
  }, [])

  const formatDate = (date: Date) => {
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    const days = Math.floor(diff / 86400000)
    if (days === 0) return "Today"
    if (days === 1) return "Yesterday"
    if (days < 7) return `${days} days ago`
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }

  const notionConnected = !!notionToken && !!notionDatabaseId
  const fetchNotionTasks = useCallback(async () => {
    if (!notionConnected) return
    setNotionLoading(true)
    setNotionError(null)
    try {
      const res = await fetch("/api/notion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: notionToken, databaseId: notionDatabaseId, action: "list" }),
      })
      const data = await res.json()
      if (!res.ok) {
        setNotionError(data.error === "notion_query_failed" ? "Could not load tasks. Check token & database ID." : "Notion error")
        return
      }
      setNotionTasks(data.tasks ?? [])
    } catch {
      setNotionError("Failed to connect")
    } finally {
      setNotionLoading(false)
    }
  }, [notionToken, notionDatabaseId, notionConnected])

  const connectNotion = useCallback(() => {
    const t = notionToken.trim()
    const d = notionDatabaseId.trim().replace(/-/g, "")
    if (!t || !d) return
    // Client-side format validation before hitting the API
    if (!t.startsWith("secret_") && !t.startsWith("ntn_")) {
      setNotionError("Token should start with 'secret_' — copy it from your integration settings")
      return
    }
    if (d.length !== 32) {
      setNotionError("Database ID should be 32 characters — copy it from the Notion page URL")
      return
    }
    try {
      localStorage.setItem(NOTION_TOKEN_KEY, t)
      localStorage.setItem(NOTION_DATABASE_ID_KEY, d)
    } catch { /* ignore */ }
    setNotionToken(t)
    setNotionDatabaseId(d)
    setShowNotionPanel(true)
    setNotionLoading(true)
    setNotionError(null)
    fetch("/api/notion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: t, databaseId: d, action: "list" }),
    })
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) {
          const detail = typeof data.detail === "string" ? data.detail : ""
          if (detail.includes("unauthorized") || detail.includes("Unauthorized")) {
            setNotionError("Invalid token — check your integration secret")
          } else if (detail.includes("not found") || detail.includes("Could not find")) {
            setNotionError("Database not found — share it with your integration first")
          } else {
            setNotionError("Connection failed — check your token and database ID")
          }
          return
        }
        if (Array.isArray(data.tasks)) {
          setNotionTasks(data.tasks)
          // Empty DB is valid — user just hasn't added tasks yet
        } else {
          setNotionError("Connected but couldn't read tasks — check your database has Name+Done columns")
        }
      })
      .catch(() => setNotionError("Network error — check your connection and try again"))
      .finally(() => setNotionLoading(false))
  }, [notionToken, notionDatabaseId])

  const createNotionTask = useCallback(async () => {
    const title = newNotionTaskTitle.trim()
    if (!title || !notionConnected) return
    setNotionLoading(true)
    setNotionError(null)
    try {
      const res = await fetch("/api/notion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: notionToken, databaseId: notionDatabaseId, action: "create", title }),
      })
      const data = await res.json()
      if (!res.ok) {
        setNotionError("Could not create task")
        return
      }
      setNewNotionTaskTitle("")
      setNotionTasks((prev) => [data.task, ...prev])
    } catch {
      setNotionError("Failed to create task")
    } finally {
      setNotionLoading(false)
    }
  }, [notionToken, notionDatabaseId, newNotionTaskTitle, notionConnected])

  const toggleNotionTaskDone = useCallback(
    async (pageId: string, currentDone: boolean) => {
      if (!notionConnected) return
      setNotionLoading(true)
      setNotionError(null)
      try {
        const res = await fetch("/api/notion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: notionToken, databaseId: notionDatabaseId, action: "update", pageId, done: !currentDone }),
        })
        const data = await res.json()
        if (!res.ok) {
          setNotionError("Could not update task")
          return
        }
        setNotionTasks((prev) => prev.map((t) => (t.id === pageId ? data.task : t)))
      } catch {
        setNotionError("Failed to update")
      } finally {
        setNotionLoading(false)
      }
    },
    [notionToken, notionDatabaseId, notionConnected]
  )

  const deleteNotionTask = useCallback(
    async (pageId: string) => {
      if (!notionConnected) return
      setNotionTasks((prev) => prev.filter((t) => t.id !== pageId))
      try {
        await fetch("/api/notion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: notionToken, databaseId: notionDatabaseId, action: "delete", pageId }),
        })
      } catch { /* ignore */ }
    },
    [notionToken, notionDatabaseId, notionConnected]
  )

  const disconnectNotion = useCallback(() => {
    try {
      localStorage.removeItem(NOTION_TOKEN_KEY)
      localStorage.removeItem(NOTION_DATABASE_ID_KEY)
    } catch { /* ignore */ }
    setNotionToken("")
    setNotionDatabaseId("")
    setNotionTasks([])
    setNotionError(null)
  }, [])

  const notionDoneCount = notionTasks.filter((t) => t.done).length
  const notionTotal = notionTasks.length
  const notionProgress = notionTotal > 0 ? Math.round((notionDoneCount / notionTotal) * 100) : 0

  useEffect(() => {
    if (showNotionPanel && notionConnected) fetchNotionTasks()
  }, [showNotionPanel, notionConnected, fetchNotionTasks])

  return (
    <main className="relative h-screen w-full overflow-hidden bg-background">
      <CustomCursor />
      <GrainOverlay />

      {/* ─── shader bg ─── */}
      <div
        ref={shaderContainerRef}
        className={`fixed inset-0 z-0 transition-opacity duration-700 ${isLoaded ? "opacity-100" : "opacity-0"}`}
        style={{ contain: "strict" }}
      >
        <ShaderBackground className="h-full w-full" />
        <div className="absolute inset-0 bg-background/75 backdrop-blur-sm" />
      </div>

      {/* ─── layout ─── */}
        <div
          className={`relative z-10 flex h-screen transition-[opacity,transform] duration-500 ease-out ${isLoaded ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"}`}
        >
        {/* ─── sidebar ─── */}
        <aside
          className={`flex h-full flex-col border-r border-foreground/10 bg-background/40 backdrop-blur-xl transition-all duration-500 ease-out ${
            sidebarOpen ? "w-72 min-w-[288px]" : "w-0 min-w-0 overflow-hidden border-r-0"
          }`}
        >
          {/* sidebar header */}
          <div className="flex items-center justify-between border-b border-foreground/10 px-4 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-foreground/10">
                <Sparkles className="h-4 w-4 text-foreground/70" />
              </div>
              <div>
                <h2 className="font-sans text-sm font-semibold text-foreground">
                  Conversations
                </h2>
                <p className="font-mono text-[10px] text-foreground/40">
                  {chatSessions.length} sessions
                </p>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/40 transition-all duration-300 hover:bg-foreground/10 hover:text-foreground/70"
              aria-label="Close sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          {/* new chat button */}
          <div className="p-3">
            <button
              onClick={startNewChat}
              className="flex w-full items-center gap-2.5 rounded-xl border border-foreground/10 bg-foreground/5 px-3.5 py-2.5 font-sans text-sm font-medium text-foreground/70 transition-all duration-300 hover:border-foreground/20 hover:bg-foreground/10 hover:text-foreground"
            >
              <Plus className="h-4 w-4" />
              New Conversation
            </button>
          </div>

          {/* sessions list + Notion: scrollable so "How should I respond?" stays visible at bottom */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3" style={{ scrollbarWidth: "none" }}>
            <p className="mb-2 px-1 font-mono text-[10px] uppercase tracking-widest text-foreground/30">
              Recent
            </p>
            <div className="space-y-1">
              {chatSessions.map((session) => (
                <div
                  key={session.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => loadSession(session)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      loadSession(session)
                    }
                  }}
                  className={`group flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all duration-300 ${
                    activeSessionId === session.id
                      ? "bg-foreground/10 text-foreground"
                      : "text-foreground/60 hover:bg-foreground/5 hover:text-foreground/80"
                  }`}
                >
                  <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-sans text-[13px] font-medium leading-snug">
                      {session.title}
                    </p>
                    {session.lastMessage && (
                      <p className="mt-0.5 truncate font-sans text-[11px] leading-snug text-foreground/30">
                        {session.lastMessage}
                      </p>
                    )}
                    <p className="mt-1 font-mono text-[10px] text-foreground/25" suppressHydrationWarning>
                      {formatDate(session.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      deleteSession(session.id)
                    }}
                    className="mt-0.5 shrink-0 rounded-md p-1 text-foreground/0 transition-all duration-300 hover:bg-foreground/10 hover:text-foreground/50 group-hover:text-foreground/20"
                    aria-label={`Delete ${session.title}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Notion tasks — connect, create, check/uncheck, delete */}
            <div className="border-t border-foreground/10 px-3 py-3">
              <button
                type="button"
                onClick={() => setShowNotionPanel((p) => !p)}
                className="mb-2 flex w-full items-center justify-between px-1 font-mono text-[10px] uppercase tracking-widest text-white/60 hover:text-white/90 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <ListTodo className="h-3.5 w-3.5" />
                  Tasks (Notion)
                  {notionConnected && (
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    </span>
                  )}
                </span>
                {notionTotal > 0 && (
                  <span className="font-sans text-[10px] normal-case text-white/60">
                    {notionDoneCount}/{notionTotal}
                  </span>
                )}
              </button>

              {showNotionPanel && (
                <div className="space-y-2">
                  {!notionConnected ? (
                    /* ── Setup flow ── */
                    <div className="space-y-2">
                      {/* Step-by-step guide */}
                      <div className="rounded-lg border border-white/15 bg-white/8 px-3 py-2.5 space-y-1.5">
                        <p className="font-mono text-[10px] font-semibold text-white/80 uppercase tracking-wider">Setup guide</p>
                        <ol className="space-y-1 font-mono text-[10px] text-white/60 list-none">
                          <li><span className="text-white/80 font-semibold">1.</span> notion.so → Settings → Connections → Develop integrations → New integration</li>
                          <li><span className="text-white/80 font-semibold">2.</span> Copy the <span className="text-white/90">Internal Integration Secret</span> (starts with <span className="font-bold text-white/80">secret_</span>)</li>
                          <li><span className="text-white/80 font-semibold">3.</span> Open your Notion database → ··· → Connections → add your integration</li>
                          <li><span className="text-white/80 font-semibold">4.</span> Copy the database ID from the URL: notion.so/…/<span className="text-white/90 font-bold">THIS-32-CHAR-ID</span>?v=…</li>
                          <li><span className="text-white/80 font-semibold">5.</span> DB must have a <span className="text-white/90">Name</span> (title) and <span className="text-white/90">Done</span> (checkbox) property</li>
                        </ol>
                      </div>
                      <input
                        type="password"
                        value={notionToken}
                        onChange={(e) => setNotionToken(e.target.value)}
                        placeholder="secret_xxxxxxxxxxxxxxxxxxxx"
                        autoComplete="off"
                        className="w-full rounded-lg border border-white/20 bg-white/95 px-2.5 py-2 font-mono text-[11px] text-gray-900 placeholder:text-gray-400 focus:border-white/40 focus:bg-white focus:outline-none shadow-sm"
                        style={{ color: '#111827', backgroundColor: 'rgba(255,255,255,0.97)' }}
                      />
                      <input
                        type="text"
                        value={notionDatabaseId}
                        onChange={(e) => setNotionDatabaseId(e.target.value)}
                        placeholder="Database ID (32 chars from URL)"
                        autoComplete="off"
                        className="w-full rounded-lg border border-white/20 bg-white/95 px-2.5 py-2 font-mono text-[11px] text-gray-900 placeholder:text-gray-400 focus:border-white/40 focus:bg-white focus:outline-none shadow-sm"
                        style={{ color: '#111827', backgroundColor: 'rgba(255,255,255,0.97)' }}
                      />
                      {notionError && (
                        <p className="rounded-lg bg-red-500/10 px-2.5 py-2 font-mono text-[10px] text-red-500">{notionError}</p>
                      )}
                      <button
                        type="button"
                        onClick={connectNotion}
                        disabled={!notionToken.trim() || !notionDatabaseId.trim() || notionLoading}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/15 py-2 font-sans text-xs font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-40"
                      >
                        {notionLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        {notionLoading ? "Connecting…" : "Connect Notion"}
                      </button>
                    </div>
                  ) : (
                    /* ── Connected state ── */
                    <>
                      {/* Header: connected badge + disconnect */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-mono text-[10px] text-emerald-500">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Connected
                        </span>
                        <button
                          type="button"
                          onClick={disconnectNotion}
                          className="font-mono text-[10px] text-white/50 hover:text-red-300 transition-colors"
                        >
                          Disconnect
                        </button>
                      </div>

                      {/* Progress bar */}
                      {notionTotal > 0 && (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10">
                            <div
                              className="h-full rounded-full bg-emerald-500/60 transition-all duration-500"
                              style={{ width: `${notionProgress}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-white/60">{notionDoneCount}/{notionTotal} done</span>
                        </div>
                      )}

                      {/* Add task */}
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newNotionTaskTitle}
                          onChange={(e) => setNewNotionTaskTitle(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && createNotionTask()}
                          placeholder="Add a task…"
                          className="flex-1 rounded-lg border border-white/20 bg-white/95 px-2.5 py-1.5 font-sans text-xs text-gray-900 placeholder:text-gray-400 focus:border-white/40 focus:bg-white focus:outline-none shadow-sm"
                          style={{ color: '#111827', backgroundColor: 'rgba(255,255,255,0.97)' }}
                        />
                        <button
                          type="button"
                          onClick={() => createNotionTask()}
                          disabled={!newNotionTaskTitle.trim() || notionLoading}
                          className="shrink-0 rounded-lg border border-white/20 bg-white/15 px-2.5 py-1.5 font-sans text-xs font-medium text-white hover:bg-white/25 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Error */}
                      {notionError && (
                        <p className="rounded-lg bg-red-500/10 px-2.5 py-1.5 font-mono text-[10px] text-red-400">{notionError}</p>
                      )}

                      {/* Task list */}
                      <div className="max-h-48 space-y-0.5 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
                        {notionLoading && notionTasks.length === 0 && (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="h-4 w-4 animate-spin text-foreground/30" />
                          </div>
                        )}
                        {!notionLoading && notionTasks.length === 0 && (
                          <p className="py-3 text-center font-mono text-[10px] text-white/40">No tasks yet — add one above</p>
                        )}
                        {notionTasks.map((t) => (
                          <div
                            key={t.id}
                            className="group flex items-start gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/10"
                          >
                            <button
                              type="button"
                              className="mt-0.5 shrink-0 transition-opacity hover:opacity-70"
                              onClick={() => toggleNotionTaskDone(t.id, t.done)}
                              aria-label={t.done ? "Mark undone" : "Mark done"}
                            >
                              {t.done ? (
                                <CheckSquare className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Square className="h-3.5 w-3.5 text-white/50" />
                              )}
                            </button>
                            <div className="min-w-0 flex-1 cursor-pointer" onClick={() => toggleNotionTaskDone(t.id, t.done)}>
                              <p className={`truncate font-sans text-xs leading-snug ${t.done ? "text-white/40 line-through" : "text-white/90"}`}>
                                {t.title}
                              </p>
                              <p className="font-mono text-[9px] text-white/35">
                                {t.done && t.completedAt
                                  ? "Done " + new Date(t.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                                  : new Date(t.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteNotionTask(t.id)}
                              className="mt-0.5 shrink-0 text-white/20 opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-300"
                              aria-label="Delete task"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Refresh */}
                      <button
                        type="button"
                        onClick={() => fetchNotionTasks()}
                        disabled={notionLoading}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 py-1.5 font-sans text-[10px] text-white/50 hover:bg-white/10 hover:text-white/80 disabled:opacity-40 transition-colors"
                      >
                        {notionLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : "↻ Refresh from Notion"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

            {/* How should I respond? — rules enforced first in every prompt, no exceptions */}
            <div className="flex shrink-0 flex-col border-t border-white/20 bg-black/30 backdrop-blur-sm px-3 pt-3 pb-4">
              {/* Header row */}
              <div className="mb-2 flex items-start justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <label htmlFor="custom-behavior" className="block font-mono text-[10px] font-semibold uppercase tracking-widest text-white">
                    How should I respond?
                  </label>
                  <p className="mt-0.5 font-sans text-[11px] leading-snug text-white/70">
                    Set personal rules — the AI follows every one, no exceptions.
                  </p>
                </div>
                {customBehavior.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomBehavior("")
                      setBehaviorSaved(false)
                      try { localStorage.removeItem(BEHAVIOR_STORAGE_KEY) } catch { /* ignore */ }
                    }}
                    className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] text-white/50 transition-colors hover:bg-red-500/20 hover:text-red-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              <textarea
                id="custom-behavior"
                name="customBehavior"
                value={customBehavior}
                onChange={(e) => {
                  setCustomBehavior(e.target.value)
                  setBehaviorSaved(false)
                }}
                onBlur={() => {
                  try {
                    localStorage.setItem(BEHAVIOR_STORAGE_KEY, customBehavior)
                    setBehaviorSaved(true)
                    setTimeout(() => setBehaviorSaved(false), 2000)
                  } catch { /* ignore */ }
                }}
                placeholder={"e.g. Always reply in Hindi\nKeep every reply under 2 sentences\nSound like a calm older sibling\nFocus only on work stress"}
                rows={4}
                className="w-full resize-none rounded-xl border border-white/20 bg-white/95 px-3 py-2.5 font-sans text-[13px] leading-relaxed text-gray-900 placeholder:text-gray-400 focus:border-white/40 focus:bg-white focus:outline-none transition-colors shadow-sm"
                style={{ color: '#111827', backgroundColor: 'rgba(255,255,255,0.97)' }}
              />

              {/* Status bar */}
              <div className="mt-2 flex items-center gap-2 px-0.5">
                {behaviorSaved ? (
                  <span className="flex items-center gap-1 font-sans text-[11px] font-medium text-emerald-400">
                    <span className="text-[10px]">✓</span> Saved
                  </span>
                ) : customBehavior.trim() ? (
                  <span className="font-sans text-[11px] text-amber-400">
                    Click outside to save
                  </span>
                ) : (
                  <span className="font-sans text-[11px] text-white/40">No rules set yet</span>
                )}
                {customBehavior.trim() && !behaviorSaved && (
                  <span className="ml-auto font-mono text-[9px] text-white/40">{customBehavior.trim().split("\n").filter(Boolean).length} rule{customBehavior.trim().split("\n").filter(Boolean).length !== 1 ? "s" : ""}</span>
                )}
              </div>

              {/* Active rules preview chips */}
              {customBehavior.trim() && behaviorSaved && (
                <div className="mt-2 flex flex-wrap gap-1 px-0.5">
                  {customBehavior.trim().split("\n").filter(Boolean).slice(0, 4).map((rule, i) => (
                    <span key={i} className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 font-sans text-[10px] text-white/80 truncate max-w-full">
                      {rule.replace(/^[•\-\*]\s*/, "").slice(0, 40)}{rule.length > 40 ? "…" : ""}
                    </span>
                  ))}
                  {customBehavior.trim().split("\n").filter(Boolean).length > 4 && (
                    <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 font-sans text-[10px] text-white/60">
                      +{customBehavior.trim().split("\n").filter(Boolean).length - 4} more
                    </span>
                  )}
                </div>
              )}
            </div>

          {/* sidebar footer */}
          <div className="border-t border-foreground/10 px-4 py-3">
            <Link
              href="/"
              className="flex items-center gap-2 font-sans text-xs text-foreground/40 transition-colors duration-300 hover:text-foreground/70"
            >
              <ArrowLeft className="h-3 w-3" />
              Back to Home
            </Link>
          </div>
        </aside>

        {/* ─── main area ─── */}
        <div className="flex flex-1 flex-col">
          {/* top bar */}
          <header className="flex items-center justify-between border-b border-foreground/10 bg-background/30 px-4 py-3 backdrop-blur-xl md:px-6">
            <div className="flex items-center gap-3">
              {!sidebarOpen && (
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/50 transition-all duration-300 hover:bg-foreground/10 hover:text-foreground/80"
                  aria-label="Open sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              )}
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-foreground/10 backdrop-blur-md">
                  <span className="font-sans text-base font-bold text-foreground">W</span>
                </div>
                <div>
                  <h1 className="font-sans text-sm font-semibold tracking-tight text-foreground">
                    Wellness AI
                  </h1>
                  <p className="font-mono text-[10px] text-foreground/50">
                    Your emotional wellness companion · Text, voice & face
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Meet button — opens camera + voice together */}
              <button
                type="button"
                onClick={openMeetPopup}
                className={`flex h-9 items-center gap-2 rounded-full border px-3.5 font-sans text-xs font-medium transition-all duration-300 ${
                  showMeetPopup
                    ? "border-violet-400/50 bg-violet-500/15 text-violet-300"
                    : "border-primary/30 bg-primary/10 text-foreground hover:bg-primary/15 hover:border-primary/40"
                }`}
                aria-label="Open Meet — camera + voice"
              >
                <Video className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Meet</span>
              </button>
              {/* Analytics panel toggle */}
              <button
                onClick={() => setShowInfoPanel((p) => !p)}
                className={`flex h-9 items-center gap-2 rounded-full border px-3.5 font-sans text-xs font-medium transition-all duration-300 ${
                  showInfoPanel
                    ? "border-foreground/20 bg-foreground/10 text-foreground"
                    : "border-foreground/10 bg-foreground/5 text-foreground/50 hover:bg-foreground/10 hover:text-foreground/70"
                }`}
                title="Toggle analytics panel — mood, graphs & detection"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{showInfoPanel ? "Hide Info" : "Analytics"}</span>
              </button>
              {/* Sign language toggle — prominent for new users */}
              <button
                onClick={() => setShowSignPanel((p) => !p)}
                className={`flex h-9 items-center gap-2 rounded-full border px-3.5 font-sans text-xs font-medium transition-all duration-300 ${
                  showSignPanel
                    ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-300"
                    : "border-foreground/15 bg-foreground/5 text-foreground/60 hover:bg-foreground/10 hover:text-foreground/80 hover:border-cyan-400/30"
                }`}
                title="Sign Language — A-Z + phrases"
              >
                <Hand className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign</span>
              </button>
              {/* new chat */}
              <button
                onClick={startNewChat}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-foreground/10 bg-foreground/5 text-foreground/50 transition-all duration-300 hover:bg-foreground/10 hover:text-foreground/80"
                aria-label="New conversation"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* content area */}
          <div className="flex flex-1 overflow-hidden">
            {/* ─── LEFT analytics / info panel ─── */}
            {showInfoPanel && (
              <div className="flex h-full w-72 flex-shrink-0 flex-col border-r border-foreground/10 bg-background/40 backdrop-blur-xl overflow-y-auto" style={{ animation: "slideInLeft 0.25s ease-out", scrollbarWidth: "none" }}>
                <div className="flex items-center justify-between border-b border-foreground/10 px-4 py-3">
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-foreground">Analytics</h3>
                    <p className="font-mono text-[10px] text-foreground/40">Mood · Detection · Trends</p>
                  </div>
                  <button
                    onClick={() => setShowInfoPanel(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/40 transition-all duration-300 hover:bg-foreground/10 hover:text-foreground/70"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 p-4 space-y-4 overflow-y-auto" style={{ scrollbarWidth: "none" }}>

                  {/* Detection result — confidence bar */}
                  {isCameraOn && (userSelectedMood ?? currentEmotionLevel) && (
                    <div className="rounded-xl border border-foreground/10 bg-card/50 px-3 py-2.5">
                      <p className="font-mono text-[10px] uppercase tracking-widest text-foreground/40">
                        Detection result
                      </p>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="font-sans text-sm font-medium text-foreground">
                          {(userSelectedMood ?? currentEmotionLevel)!.emotion}
                        </span>
                        <span className="font-mono text-xs font-semibold text-foreground/80">
                          {(userSelectedMood ?? currentEmotionLevel)!.confidence}% conf
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${(userSelectedMood ?? currentEmotionLevel)!.confidence}%`,
                            backgroundColor: (userSelectedMood ?? currentEmotionLevel)!.confidence >= 80 ? "var(--chart-1)" : (userSelectedMood ?? currentEmotionLevel)!.confidence >= 60 ? "var(--chart-2)" : "var(--chart-3)",
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Neural net expression scores + geometric analysis */}
                  {isCameraOn && faceApiResult?.expressions && (
                    <div className="rounded-xl border border-foreground/10 bg-foreground/[0.03] px-3 py-2.5 space-y-3">
                      {/* Neural net scores */}
                      <div>
                        <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-foreground/40">
                          Neural net scores
                        </p>
                        {(
                          [
                            { key: "happy",     label: "Happy",     color: "#22c55e" },
                            { key: "neutral",   label: "Neutral",   color: "#94a3b8" },
                            { key: "sad",       label: "Sad",       color: "#60a5fa" },
                            { key: "fearful",   label: "Fearful",   color: "#f59e0b" },
                            { key: "angry",     label: "Angry",     color: "#ef4444" },
                            { key: "surprised", label: "Surprised", color: "#a855f7" },
                            { key: "disgusted", label: "Disgusted", color: "#f97316" },
                          ] as { key: "happy" | "neutral" | "sad" | "fearful" | "angry" | "surprised" | "disgusted"; label: string; color: string }[]
                        ).map(({ key, label, color }) => {
                          const pct = Math.round((faceApiResult.expressions[key] ?? 0) * 100)
                          return (
                            <div key={key} className="mb-1.5 last:mb-0">
                              <div className="flex items-center justify-between mb-0.5">
                                <span className="font-mono text-[10px] text-foreground/60">{label}</span>
                                <span className="font-mono text-[10px] text-foreground/50">{pct}%</span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                                <div
                                  className="h-full rounded-full transition-all duration-300 ease-out"
                                  style={{ width: `${pct}%`, backgroundColor: color, opacity: pct > 5 ? 1 : 0.3 }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Geometric landmark analysis */}
                      {faceApiResult.geometry && (
                        <div>
                          <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-foreground/40">
                            Face geometry
                          </p>
                          {(
                            [
                              { key: "smile",         label: "Smile",         color: "#22c55e", icon: "😊" },
                              { key: "lipsPuckered",  label: "Kiss / pucker", color: "#ec4899", icon: "💋" },
                              { key: "mouthOpen",     label: "Mouth open",    color: "#f97316", icon: "😮" },
                              { key: "eyesWide",      label: "Eyes wide",     color: "#a855f7", icon: "👀" },
                              { key: "browsRaised",   label: "Brows raised",  color: "#38bdf8", icon: "🤨" },
                              { key: "browsFurrowed", label: "Brows furrowed",color: "#ef4444", icon: "😠" },
                              { key: "mouthDown",     label: "Mouth down",    color: "#60a5fa", icon: "😞" },
                            ] as { key: keyof typeof faceApiResult.geometry; label: string; color: string; icon: string }[]
                          ).map(({ key, label, color, icon }) => {
                            const val = faceApiResult.geometry![key] ?? 0
                            const pct = Math.round(val * 100)
                            return (
                              <div key={key} className="mb-1.5 last:mb-0">
                                <div className="flex items-center justify-between mb-0.5">
                                  <span className="font-mono text-[10px] text-foreground/60">{icon} {label}</span>
                                  <span className="font-mono text-[10px] text-foreground/50">{pct}%</span>
                                </div>
                                <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                                  <div
                                    className="h-full rounded-full transition-all duration-300 ease-out"
                                    style={{ width: `${pct}%`, backgroundColor: color, opacity: pct > 8 ? 1 : 0.25 }}
                                  />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Calibrate mood for accurate detection */}
                  {isCameraOn && (
                    <div>
                      <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-foreground/40">
                        Calibrate mood (updates detection)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {QUICK_MOODS.map((mood, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              setUserSelectedMood(mood)
                              setCurrentEmotionLevel(mood)
                              appendEmotion(mood.emotion, mood.confidence)
                            }}
                            className={`rounded-lg px-3 py-1.5 font-sans text-xs font-medium transition-all ${
                              userSelectedMood?.emotion === mood.emotion
                                ? "bg-primary/20 text-foreground ring-1 ring-primary/40"
                                : "bg-foreground/10 text-foreground/70 hover:bg-foreground/15"
                            }`}
                          >
                            {(typeof mood.emotion === "string" ? mood.emotion : "").split(" ")[0] || "Mood"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* camera toggle button */}
                  <button
                    onClick={toggleCamera}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-sans text-sm font-medium transition-all duration-300 ${
                      isCameraOn
                        ? "bg-red-500/15 text-red-400 hover:bg-red-500/20"
                        : "bg-foreground/10 text-foreground hover:bg-foreground/15"
                    }`}
                  >
                    {isCameraOn ? (
                      <>
                        <CameraOff className="h-4 w-4" />
                        Stop Camera
                      </>
                    ) : (
                      <>
                        <Camera className="h-4 w-4" />
                        Start Camera
                      </>
                    )}
                  </button>

                  {/* current live detection only — updates with face/camera */}
                  {isCameraOn && (userSelectedMood ?? currentEmotionLevel) && (
                    <div className="space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-widest text-foreground/40">
                        Current detection
                      </p>
                      {(() => {
                        const d = userSelectedMood ?? currentEmotionLevel!
                        const { label, color } = getEmotionShortLabel(d.emotion, d.category)
                        return (
                          <div className="space-y-1.5 rounded-lg border border-foreground/10 bg-foreground/[0.03] px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-sans text-sm font-medium text-foreground" style={{ color }}>
                                {label}
                              </span>
                              <span className="font-mono text-[10px] text-foreground/60">{d.confidence}%</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                              <div
                                className="h-full rounded-full transition-all duration-500 ease-out"
                                style={{ width: `${d.confidence}%`, backgroundColor: color }}
                              />
                            </div>
                            <p className="font-sans text-[10px] text-foreground/50 truncate" title={d.emotion}>
                              {d.emotion}
                            </p>
                          </div>
                        )
                      })()}
                    </div>
                  )}

                  {/* Emotion graphs — weekly trend + monthly mood target (data in localStorage only) */}
                  <div className="space-y-4 rounded-xl border border-foreground/10 bg-foreground/[0.03] p-3">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-foreground/40">
                      Mood & trends
                    </p>
                    {(() => {
                      const weekly = weeklySummary.length ? weeklySummary : getWeeklySummary()
                      const trend = weeklySummary.length ? weeklyTrend : getWeeklyTrend()
                      const trendArrow = trend === "improving" ? "↑" : trend === "declining" ? "↓" : "→"
                      const trendColor = trend === "improving" ? "text-emerald-500" : trend === "declining" ? "text-red-400" : "text-foreground/50"
                      const trendLabel = trend === "improving" ? "Improving" : trend === "declining" ? "Declining" : "Stable"
                      const daysWithData = weekly.filter((d) => d.count > 0)
                      const avgScore = daysWithData.length ? daysWithData.reduce((s, d) => s + d.score, 0) / daysWithData.length : 0
                      const positiveDays = daysWithData.filter((d) => d.score > 0.2).length
                      return (
                        <>
                          <div>
                            <div className="mb-2 flex items-center justify-between">
                              <span className="font-sans text-xs font-medium text-foreground/80">7-day mood</span>
                              <span className={`flex items-center gap-1 font-sans text-xs font-semibold ${trendColor}`}>
                                <span>{trendArrow}</span>
                                <span>{trendLabel}</span>
                              </span>
                            </div>
                            {/* Bar chart with score gradient */}
                            <div className="flex items-end justify-between gap-1 h-[52px]">
                              {weekly.map((d) => {
                                const isEmpty = d.count === 0
                                const isToday = d.label === "Today"
                                const h = isEmpty ? 4 : Math.round(26 + d.score * 22)
                                const clampedH = Math.max(4, Math.min(52, h))
                                const bg = isEmpty
                                  ? "rgba(128,128,128,0.15)"
                                  : d.score >= 0.5 ? "rgba(34,197,94,0.75)"
                                  : d.score >= 0.1 ? "rgba(34,197,94,0.45)"
                                  : d.score >= -0.3 ? "rgba(148,163,184,0.5)"
                                  : d.score >= -0.65 ? "rgba(251,146,60,0.65)"
                                  : "rgba(239,68,68,0.65)"
                                return (
                                  <div key={d.dateKey} className="relative flex flex-1 flex-col items-center justify-end gap-0.5 h-full">
                                    {!isEmpty && (
                                      <span className="font-mono text-[8px] text-foreground/40 leading-none mb-px">
                                        {d.score > 0 ? "+" : ""}{Math.round(d.score * 10) / 10}
                                      </span>
                                    )}
                                    <div
                                      className={`w-full rounded-sm transition-all duration-500 ${isToday ? "ring-1 ring-offset-0" : ""}`}
                                      style={{
                                        height: `${clampedH}px`,
                                        backgroundColor: bg,
                                        ringColor: isToday ? bg : undefined,
                                        boxShadow: isToday ? `0 0 6px ${bg}` : undefined,
                                      }}
                                      title={`${d.label}: ${d.count} readings, score ${Math.round(d.score * 10) / 10}`}
                                    />
                                    <span className={`font-mono text-[8px] truncate max-w-full leading-none ${isToday ? "text-foreground/70 font-bold" : "text-foreground/35"}`}>
                                      {d.label.slice(0, 3)}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                            {/* Summary stats row */}
                            <div className="mt-2 flex items-center justify-between border-t border-foreground/8 pt-2">
                              <span className="font-mono text-[9px] text-foreground/45">
                                {positiveDays}/{daysWithData.length} positive days
                              </span>
                              <span className={`font-mono text-[9px] font-medium ${avgScore > 0.1 ? "text-emerald-500" : avgScore < -0.2 ? "text-red-400" : "text-foreground/45"}`}>
                                avg {avgScore > 0 ? "+" : ""}{Math.round(avgScore * 10) / 10}
                              </span>
                            </div>
                          </div>
                          <div>
                            <p className="mb-1.5 font-sans text-xs font-medium text-white/80">Monthly mood target</p>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={moodTargetInput}
                                onChange={(e) => setMoodTargetInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    setMonthlyMoodTarget(moodTargetInput)
                                    setMonthlyProgress(getMonthlyTargetProgress())
                                  }
                                }}
                                placeholder="e.g. calm, positive"
                                className="flex-1 rounded-lg border border-white/20 bg-white/95 px-2.5 py-1.5 font-sans text-xs text-gray-900 placeholder:text-gray-400 focus:border-white/40 focus:bg-white focus:outline-none shadow-sm"
                                style={{ color: '#111827', backgroundColor: 'rgba(255,255,255,0.97)' }}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setMonthlyMoodTarget(moodTargetInput)
                                  setEmotionLogVersion((v) => v + 1)
                                  setWeeklySummary(getWeeklySummary())
                                  setWeeklyTrend(getWeeklyTrend())
                                  setMonthlyProgress(getMonthlyTargetProgress())
                                }}
                                className="shrink-0 rounded-lg border border-white/20 bg-white/15 px-2.5 py-1.5 font-sans text-xs font-semibold text-white transition-colors hover:bg-white/25"
                              >
                                Set
                              </button>
                            </div>
                            {(() => {
                              const p = monthlyProgress ?? getMonthlyTargetProgress()
                              if (!p) return (
                                <p className="mt-1.5 font-mono text-[10px] text-foreground/35">
                                  Set a target, then turn on camera to track mood daily.
                                </p>
                              )
                              const pct = p.totalDays > 0 ? Math.min(100, (p.matchDays / p.totalDays) * 100) : 0
                              return (
                                <div className="mt-2">
                                  <div className="flex justify-between font-mono text-[10px] text-foreground/50">
                                    <span>"{p.target}": {p.matchDays}/{p.totalDays} days</span>
                                    <span className="font-semibold">{Math.round(pct)}%</span>
                                  </div>
                                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                                    <div className="h-full rounded-full bg-primary/60 transition-all duration-500" style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              )
                            })()}
                          </div>
                        </>
                      )
                    })()}
                  </div>

                </div>
              </div>
            )}

            {/* messages column — Chat mode */}
            <div className="flex flex-1 flex-col min-w-0">
              <div className="shrink-0 flex items-center gap-2 px-4 py-2 border-b border-foreground/5 bg-background/50">
                <MessageSquare className="h-4 w-4 text-foreground/50" />
                <span className="font-mono text-[10px] uppercase tracking-widest text-foreground/50">Chat</span>
                <span className="flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </span>
                  <span className="font-mono text-[9px] font-medium text-emerald-600 dark:text-emerald-400">Live</span>
                </span>
                <span className="text-foreground/30">·</span>
                <span className="font-sans text-xs text-foreground/60">Real-time · text, voice & face</span>
              </div>
              <div
                className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 md:px-6 scroll-smooth"
                style={{ scrollbarWidth: "none" }}
              >
                <div className="mx-auto max-w-2xl space-y-4">
                  {messages.map((msg, index) => {
                    const isFailed = failedMsgId === msg.id
                    const isStreamingThis = isStreaming && index === messages.length - 1 && msg.role === "assistant"
                    return (
                    <div
                      key={msg.id}
                      className={`group flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                      style={
                        index >= messages.length - 2
                          ? { animation: "fadeInUp 0.35s ease-out forwards", opacity: 0 }
                          : { opacity: 1 }
                      }
                    >
                      {msg.role === "assistant" && (
                        <div className="mr-2.5 mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground/10">
                          <Sparkles className={`h-3.5 w-3.5 ${isStreamingThis ? "text-primary animate-pulse" : "text-foreground/50"}`} />
                        </div>
                      )}
                      <div className="flex flex-col gap-1 max-w-[78%]">
                        <div
                          className={`rounded-2xl px-4 py-3 shadow-sm ${
                            msg.role === "user"
                              ? "bg-foreground text-background"
                              : isFailed
                              ? "border border-red-500/30 bg-red-500/5 text-foreground"
                              : "border border-foreground/15 bg-card text-foreground"
                          }`}
                        >
                          {msg.inputType && msg.role === "user" && (
                            <div className="mb-1.5 flex items-center gap-1.5">
                              {msg.inputType === "voice" && <Mic className="h-3 w-3 opacity-60" />}
                              {msg.inputType === "camera" && <Camera className="h-3 w-3 opacity-60" />}
                              <span className="font-mono text-[10px] uppercase tracking-wider text-background/70">
                                via {msg.inputType}
                              </span>
                            </div>
                          )}
                          {msg.role === "assistant" ? (
                            <div
                              className="font-sans text-[15px] leading-relaxed text-foreground"
                              dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) + (isStreamingThis ? '<span class="inline-block w-0.5 h-4 bg-foreground/60 align-middle ml-0.5 animate-pulse" />' : "") }}
                            />
                          ) : (
                            <p className="font-sans text-[15px] leading-relaxed text-background">{msg.content}</p>
                          )}
                          <div className={`mt-2 flex items-center justify-between gap-3 ${msg.role === "user" ? "text-background/60" : "text-foreground/50"}`}>
                            <p className="font-mono text-[10px]" suppressHydrationWarning>
                              {msg.timestamp.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                            </p>
                            {msg.role === "assistant" && !isStreamingThis && (
                              <button
                                type="button"
                                title="Copy"
                                onClick={() => navigator.clipboard?.writeText(msg.content).catch(() => {})}
                                className="opacity-0 group-hover:opacity-100 rounded px-1 py-0.5 font-mono text-[9px] text-foreground/40 hover:text-foreground/70 hover:bg-foreground/10 transition-all"
                              >
                                copy
                              </button>
                            )}
                          </div>
                        </div>
                        {isFailed && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!lastPayload) return
                              // Remove the failed message so retry adds a fresh one
                              const idToRemove = msg.id
                              setMessages((prev) => prev.filter((m) => m.id !== idToRemove))
                              setFailedMsgId(null)
                              sendMessage("", "text", lastPayload)
                            }}
                            className="self-start flex items-center gap-1.5 rounded-lg bg-red-500/10 px-2.5 py-1 font-sans text-xs text-red-500 hover:bg-red-500/15 transition-colors"
                          >
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                    )
                  })}

                  {isTyping && (
                    <div className="flex justify-start">
                      <div className="mr-2.5 mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground/10">
                        <Sparkles className="h-3.5 w-3.5 text-foreground/50" />
                      </div>
                      <div className="rounded-2xl border border-foreground/8 bg-foreground/[0.04] px-4 py-3 backdrop-blur-md">
                        <div className="flex items-center gap-1.5">
                          {[0, 1, 2].map((i) => (
                            <div
                              key={i}
                              className="h-1.5 w-1.5 rounded-full bg-foreground/40"
                              style={{ animation: `typingBounce 1.4s infinite ease-in-out ${i * 0.16}s` }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* input bar — Chat box */}
              <div className="border-t border-foreground/10 bg-background/50 px-4 py-3 backdrop-blur-xl md:px-6">
                <div className="mx-auto max-w-2xl">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!message.trim() || isTyping || isStreaming) return
                      sendMessage(message)
                    }}
                    className="flex items-center gap-2 rounded-2xl border border-foreground/10 bg-card/80 px-2 py-2 shadow-inner"
                  >
                    <div className="relative flex flex-1 items-center min-w-0">
                      <input
                        ref={inputRef}
                        type="text"
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder={isStreaming ? "Responding…" : isTyping ? "Thinking…" : "Message your wellness companion…"}
                        disabled={isTyping || isStreaming}
                        className="w-full min-w-0 rounded-xl border-0 bg-transparent py-2.5 pl-3 pr-3 font-sans text-[15px] text-foreground placeholder:text-foreground/40 focus:outline-none disabled:opacity-60"
                      />
                    </div>

                    {/* Speak replies for text chat */}
                    <button
                      type="button"
                      onClick={() => setSpeakReplies((p) => !p)}
                      className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 font-sans text-xs font-medium transition-all duration-200 ${
                        speakReplies ? "border-primary/50 bg-primary/10 text-foreground" : "border-foreground/10 bg-foreground/5 text-foreground/50 hover:bg-foreground/10 hover:text-foreground/70"
                      }`}
                      aria-label={speakReplies ? "Speaking replies on" : "Speaking replies off"}
                      title={speakReplies ? "Replies will be read aloud" : "Click to hear replies aloud"}
                    >
                      <Volume2 className="h-4 w-4" />
                      <span className="hidden sm:inline">{speakReplies ? "On" : "Speak"}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={!message.trim() || isTyping || isStreaming}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-all duration-200 hover:opacity-90 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
                      aria-label="Send message"
                    >
                      {isTyping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </button>
                  </form>
                  <p className="mt-2 text-center font-mono text-[10px] text-foreground/30">
                    Not a replacement for professional care. If you're in crisis, please reach out to a therapist or crisis line.
                  </p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* ─── session summary alert + graph (after each session when starting new chat) ─── */}
      {showSessionAlert && sessionAlertData && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/80 p-4" onClick={() => { setShowSessionAlert(false); setSessionAlertData(null); if (pendingNewChat) { doStartNewChat(); setPendingNewChat(false) } }}>
          <div className="max-w-sm w-full rounded-2xl border border-foreground/10 bg-card p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-sans text-sm font-semibold text-foreground">Session summary</h3>
            <p className="mt-1 font-sans text-xs text-foreground/70">
              {sessionAlertData.messageCount} message{sessionAlertData.messageCount !== 1 ? "s" : ""} in this session.
            </p>
            <div className="mt-3">
              <p className="font-mono text-[10px] uppercase tracking-widest text-foreground/40">Mood this session</p>
              <div className="mt-2 flex items-end justify-between gap-2">
                {sessionAlertData.moodSummary.map((m) => {
                  const max = Math.max(1, ...sessionAlertData!.moodSummary.map((x) => x.count))
                  const h = max > 0 ? Math.max(4, (m.count / max) * 32) : 4
                  const bg = m.label === "Positive" ? "rgba(34,197,94,0.55)" : m.label === "Negative" ? "rgba(245,158,11,0.5)" : "rgba(128,128,128,0.4)"
                  return (
                    <div key={m.label} className="flex flex-1 flex-col items-center gap-0.5">
                      <div className="w-full rounded-t transition-all" style={{ height: `${h}px`, backgroundColor: bg }} title={`${m.label}: ${m.count}`} />
                      <span className="font-mono text-[9px] text-foreground/50">{m.label}</span>
                      <span className="font-mono text-[9px] text-foreground/40">{m.count}</span>
                    </div>
                  )
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setShowSessionAlert(false); setSessionAlertData(null); if (pendingNewChat) { doStartNewChat(); setPendingNewChat(false) } }}
              className="mt-4 w-full rounded-xl bg-foreground/10 py-2.5 font-sans text-sm font-medium text-foreground transition-colors hover:bg-foreground/15"
            >
              {pendingNewChat ? "Start new chat" : "Dismiss"}
            </button>
          </div>
        </div>
      )}

      {/* ─── MEET POPUP: fullscreen video + conversational AI ─── */}
      {showMeetPopup && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/97 backdrop-blur-xl" style={{ animation: "fadeIn 0.25s ease-out" }}>
          {/* Header bar */}
          <div className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
              <span className="font-sans text-sm font-medium text-white/80">Live</span>
              {(voicePopupSpeaking || voicePopupRecording || voicePopupTyping) && (
                <span className={`ml-2 rounded-full px-2.5 py-0.5 font-mono text-[10px] ${
                  voicePopupSpeaking ? "bg-emerald-500/20 text-emerald-300" :
                  voicePopupRecording ? "bg-blue-500/20 text-blue-300" :
                  "bg-amber-500/20 text-amber-300"
                }`}>
                  {voicePopupSpeaking ? "Speaking…" : voicePopupRecording ? "Listening…" : "Processing…"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-[10px] text-white/40">Lang</span>
              <button
                onClick={() => setVoicePopupLang("en")}
                className={`rounded-lg px-2.5 py-1 font-sans text-xs font-medium transition-colors ${voicePopupLang === "en" ? "bg-white/15 text-white" : "text-white/40 hover:text-white/70"}`}
              >EN</button>
              <button
                onClick={() => setVoicePopupLang("hi")}
                className={`rounded-lg px-2.5 py-1 font-sans text-xs font-medium transition-colors ${voicePopupLang === "hi" ? "bg-white/15 text-white" : "text-white/40 hover:text-white/70"}`}
              >HI</button>
              <button
                onClick={closeMeetPopup}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/70 transition-colors hover:bg-red-500/20 hover:text-red-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Main content: video (left/top) + transcript (right/bottom) */}
          <div className="flex flex-1 overflow-hidden px-6 gap-4 pb-2">
            {/* Video feed */}
            <div className="relative flex-1 overflow-hidden rounded-2xl bg-black">
              <div ref={videoContainerRef} className="relative h-full w-full">
                {isCameraOn ? (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="h-full w-full object-cover rounded-2xl"
                      style={{ transform: "scaleX(-1)" }}
                    />
                    {/* Emotion badge only */}
                    {(userSelectedMood ?? currentEmotionLevel) && (() => {
                      const d = userSelectedMood ?? currentEmotionLevel!
                      const { label, color } = getEmotionShortLabel(d.emotion, d.category)
                      return (
                        <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 backdrop-blur-md" style={{ backgroundColor: `${color}30`, border: `1px solid ${color}50` }}>
                          <div className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                          <span className="font-mono text-[11px] font-bold text-white">{label}</span>
                          <span className="font-mono text-[10px] text-white/60">{d.confidence}%</span>
                        </div>
                      )
                    })()}
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <div className="flex flex-col items-center gap-3 text-white/30">
                      <Camera className="h-12 w-12" />
                      <p className="font-sans text-sm">Camera off — tap camera button to enable</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Voice transcript column */}
            <div className="flex w-80 flex-shrink-0 flex-col rounded-2xl bg-white/5 overflow-hidden">
              <div className="border-b border-white/10 px-4 py-3">
                <p className="font-sans text-xs font-medium text-white/70">Conversation</p>
                <p className="font-mono text-[10px] text-white/30">Speak · AI understands · Speaks back</p>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 min-h-0" style={{ scrollbarWidth: "none" }}>
                {voicePopupMessages.length === 0 && !voicePopupTyping && (
                  <p className="py-8 text-center font-sans text-sm text-white/30">
                    {voiceSupported ? "Tap the mic to speak" : "Use Chrome for voice"}
                  </p>
                )}
                {voicePopupMessages.map((msg) => (
                  <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm ${msg.role === "user" ? "bg-white/15 text-white" : "bg-white/8 text-white/85 border border-white/10"}`}>
                      {msg.content}
                    </div>
                  </div>
                ))}
                {voicePopupTyping && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-white/10 bg-white/8 px-3 py-2.5">
                      <div className="flex gap-1">
                        {[0,1,2].map(i => (
                          <div key={i} className="h-1.5 w-1.5 rounded-full bg-white/40" style={{ animation: `typingBounce 1.2s infinite ease-in-out ${i*0.15}s` }} />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {voicePopupLiveTranscript && !voicePopupTyping && (
                  <p className="rounded-xl bg-white/5 px-3 py-2 font-sans text-sm text-white/50 italic">
                    "…{voicePopupLiveTranscript}"
                  </p>
                )}
                <div ref={voiceMessagesEndRef} />
              </div>
            </div>
          </div>

          {/* Bottom controls — MIC + CAMERA centered */}
          <div className="flex items-center justify-center gap-6 py-6">
            {/* Mic button */}
            <div className="relative flex items-center justify-center">
              {voicePopupRecording && (
                <span className="absolute h-20 w-20 rounded-full bg-red-400/15 animate-ping" />
              )}
              <button
                type="button"
                onClick={toggleVoicePopupRecording}
                disabled={!voiceSupported}
                className={`relative z-10 flex h-16 w-16 items-center justify-center rounded-full transition-all duration-200 ${
                  !voiceSupported
                    ? "cursor-not-allowed bg-white/5 text-white/20"
                    : voicePopupRecording
                      ? "bg-red-500/30 text-red-300 ring-4 ring-red-400/25 scale-110"
                      : "bg-white/10 text-white hover:bg-white/20 hover:scale-105"
                }`}
                title={voicePopupRecording ? "Tap to stop" : "Tap to speak"}
              >
                {voicePopupRecording ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
              </button>
              <span className="absolute -bottom-6 font-mono text-[10px] text-white/30 whitespace-nowrap">
                {voicePopupRecording ? "Listening" : "Mic"}
              </span>
            </div>

            {/* Camera button */}
            <div className="relative flex items-center justify-center">
              <button
                type="button"
                onClick={toggleCamera}
                className={`relative z-10 flex h-16 w-16 items-center justify-center rounded-full transition-all duration-200 ${
                  isCameraOn
                    ? "bg-violet-500/25 text-violet-300 ring-4 ring-violet-400/20 scale-110"
                    : "bg-white/10 text-white hover:bg-white/20 hover:scale-105"
                }`}
                title={isCameraOn ? "Turn off camera" : "Turn on camera"}
              >
                {isCameraOn ? <Camera className="h-7 w-7" /> : <CameraOff className="h-7 w-7" />}
              </button>
              <span className="absolute -bottom-6 font-mono text-[10px] text-white/30 whitespace-nowrap">
                {isCameraOn ? "Camera on" : "Camera"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ─── SIGN LANGUAGE PANEL ─── */}
      {showSignPanel && (
        <div className="fixed inset-0 z-50 flex bg-black/97 backdrop-blur-xl" style={{ animation: "fadeIn 0.2s ease-out" }}>

          {/* ── LEFT: Camera feed ── */}
          <div className="flex flex-col flex-1 min-w-0">
            {/* Top bar */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/8">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20">
                  <Hand className="h-4 w-4 text-cyan-400" />
                </div>
                <div>
                  <h3 className="font-sans text-sm font-semibold text-white">Sign Language</h3>
                  <p className="font-mono text-[10px] text-white/40">A–Z · words · phrases</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {/* Status pill */}
                <span className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-medium ${
                  signCamError || signModelError
                    ? "bg-red-500/20 text-red-300"
                    : !signModelsReady
                      ? "bg-amber-500/15 text-amber-300"
                      : signResult.sign
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "bg-white/10 text-white/50"
                }`}>
                  {signCamError ? "⚠ Camera denied" : !signModelsReady ? "● Loading model…" : signModelError ? "⚠ Error" : signResult.sign ? "● Detecting" : "● Ready"}
                </span>
                {/* ASL reference toggle */}
                <button
                  type="button"
                  onClick={() => setShowSignRef((p) => !p)}
                  className={`rounded-lg px-3 py-1.5 font-sans text-xs font-medium transition-colors ${showSignRef ? "bg-white/15 text-white" : "bg-white/8 text-white/50 hover:bg-white/12 hover:text-white/80"}`}
                  title="Show A–Z sign guide"
                >
                  A–Z Guide
                </button>
                <button
                  type="button"
                  onClick={() => { setShowSignPanel(false); clearSignTranscript(); prevSignTranscriptRef.current = "" }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white/40 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Camera view */}
            <div className="relative flex-1 m-4 overflow-hidden rounded-2xl bg-black">
              {signCamError ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500/15">
                    <CameraOff className="h-8 w-8 text-red-400" />
                  </div>
                  <div>
                    <p className="font-sans text-sm font-medium text-red-300">Camera access denied</p>
                    <p className="mt-1 font-mono text-[11px] text-white/40">Allow camera in browser settings, then refresh</p>
                  </div>
                </div>
              ) : (
                <>
                  <video ref={signVideoRef} autoPlay playsInline muted className="h-full w-full object-cover rounded-2xl" style={{ transform: "scaleX(-1)" }} />
                  {signModelsReady && (
                    <SignLanguageCanvas hands={signResult.hands} sign={signResult.sign} confidence={signResult.confidence} stableProgress={signResult.stableProgress} />
                  )}

                  {/* Big current sign display */}
                  {signResult.sign ? (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
                      <div className="rounded-2xl border border-cyan-400/40 bg-black/85 px-6 py-2.5 backdrop-blur-md shadow-lg shadow-cyan-500/10">
                        <span className="font-sans text-3xl font-black text-white tracking-wide drop-shadow-lg">
                          {signResult.signText}
                        </span>
                      </div>
                      <span className="rounded-full bg-black/70 px-3 py-0.5 font-mono text-[10px] text-cyan-400">
                        {signResult.sign} · {signResult.confidence}%
                      </span>
                    </div>
                  ) : signModelsReady ? (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 pointer-events-none">
                      <div className="rounded-xl bg-black/60 px-4 py-2 backdrop-blur-sm">
                        <p className="font-mono text-[11px] text-white/40 text-center">Show your hand to the camera</p>
                      </div>
                    </div>
                  ) : null}

                  {/* Face emotion overlay — sign panel */}
                  {signFaceResult && (() => {
                    const { label, color } = getEmotionShortLabel(signFaceResult.emotion)
                    const emojiMap: Record<string, string> = { happy: "😊", fear: "😰", angry: "😤", sad: "😢", neutral: "😐" }
                    const emoji = emojiMap[label] ?? "😐"
                    return (
                      <div className="absolute top-4 right-4 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1.5 backdrop-blur-sm pointer-events-none" style={{ border: `1px solid ${color}40` }}>
                        <span className="text-sm leading-none">{emoji}</span>
                        <span className="font-sans text-[11px] font-medium capitalize" style={{ color }}>{label}</span>
                        <span className="font-mono text-[10px] text-white/35">{signFaceResult.confidence}%</span>
                      </div>
                    )
                  })()}

                  {/* Hold-progress bar */}
                  {signResult.sign && signResult.stableProgress > 0.05 && signResult.stableProgress < 0.99 && (
                    <div className="absolute bottom-4 inset-x-4">
                      <div className="flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 backdrop-blur-sm">
                        <div className="flex-1 h-1.5 overflow-hidden rounded-full bg-white/15">
                          <div className="h-full rounded-full bg-cyan-400 transition-all duration-100" style={{ width: `${signResult.stableProgress * 100}%` }} />
                        </div>
                        <span className="font-mono text-[10px] text-cyan-400 shrink-0">Hold {Math.round(signResult.stableProgress * 100)}%</span>
                      </div>
                    </div>
                  )}

                  {/* Commit flash */}
                  {signResult.stableProgress >= 0.99 && signResult.sign && (
                    <div className="absolute inset-0 pointer-events-none rounded-2xl" style={{ boxShadow: "inset 0 0 0 2px rgba(34,211,238,0.6)", animation: "ping 0.4s ease-out" }} />
                  )}

                  {/* Loading overlay */}
                  {!signModelsReady && !signCamError && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/70 rounded-2xl">
                      <div className="flex flex-col items-center gap-4 text-center px-8">
                        <Loader2 className="h-10 w-10 animate-spin text-cyan-400" />
                        <div>
                          <p className="font-sans text-sm font-medium text-white/80">Loading hand detection…</p>
                          <p className="mt-1 font-mono text-[11px] text-white/40">First launch takes ~10 seconds</p>
                        </div>
                        <div className="w-48 h-1 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full rounded-full bg-cyan-400/60" style={{ width: "60%", animation: "slideRight 1.5s ease-in-out infinite" }} />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Tip bar */}
            <div className="px-4 pb-4">
              <div className="rounded-xl bg-white/5 px-4 py-2.5 flex items-center gap-3">
                <span className="text-lg">💡</span>
                <p className="font-sans text-[11px] text-white/50 leading-relaxed">
                  Hold a sign for <span className="text-white/70 font-medium">0.7s</span> to commit it · Pause <span className="text-white/70 font-medium">2.2s</span> to end a word · AI replies <span className="text-white/70 font-medium">1.5s</span> after you stop
                </p>
              </div>
            </div>
          </div>

          {/* ── RIGHT: Mode + transcript/conversation ── */}
          <div className="relative flex w-80 flex-shrink-0 flex-col border-l border-white/8">

            {/* Mode selector */}
            <div className="px-4 pt-4 pb-3 border-b border-white/8">
              <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-white/40">Mode</p>
              <div className="flex rounded-xl border border-white/10 bg-white/5 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => { setSignMode("chat"); clearSignTranscript(); prevSignTranscriptRef.current = "" }}
                  className={`flex flex-1 flex-col items-center rounded-lg px-3 py-2.5 transition-all ${signMode === "chat" ? "bg-cyan-500/20 text-cyan-300" : "text-white/40 hover:bg-white/8 hover:text-white/70"}`}
                >
                  <MessageSquare className="h-4 w-4 mb-1" />
                  <span className="font-sans text-xs font-semibold">Chat</span>
                  <span className="font-mono text-[9px] mt-0.5 opacity-70">Sign → AI replies here</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setSignMode("converse"); clearSignTranscript(); prevSignTranscriptRef.current = "" }}
                  className={`flex flex-1 flex-col items-center rounded-lg px-3 py-2.5 transition-all ${signMode === "converse" ? "bg-violet-500/20 text-violet-300" : "text-white/40 hover:bg-white/8 hover:text-white/70"}`}
                >
                  <Volume2 className="h-4 w-4 mb-1" />
                  <span className="font-sans text-xs font-semibold">Conversation</span>
                  <span className="font-mono text-[9px] mt-0.5 opacity-70">Sign → AI speaks back</span>
                </button>
              </div>
              {/* Mode description */}
              <p className="mt-2 font-sans text-[11px] text-white/40 leading-snug">
                {signMode === "chat"
                  ? "Sign letters/phrases — AI responds right here after a short pause. Panel stays open."
                  : "Sign naturally — AI responds and speaks back 1.5s after you stop signing."}
              </p>
            </div>

            {/* Language toggle — for conversation mode */}
            {signMode === "converse" && (
              <div className="px-4 py-2.5 border-b border-white/8 flex items-center gap-2">
                <span className="font-mono text-[10px] text-white/40 mr-1">AI replies in</span>
                <button
                  onClick={() => setVoicePopupLang("en")}
                  className={`rounded-lg px-3 py-1 font-sans text-xs font-semibold transition-colors ${voicePopupLang === "en" ? "bg-cyan-500/25 text-cyan-200" : "bg-white/8 text-white/40 hover:text-white/70"}`}
                >English</button>
                <button
                  onClick={() => setVoicePopupLang("hi")}
                  className={`rounded-lg px-3 py-1 font-sans text-xs font-semibold transition-colors ${voicePopupLang === "hi" ? "bg-violet-500/25 text-violet-200" : "bg-white/8 text-white/40 hover:text-white/70"}`}
                >हिंदी</button>
              </div>
            )}

            {/* Content area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0" style={{ scrollbarWidth: "none" }}>
              {signMode === "chat" ? (
                /* ── CHAT MODE: in-panel conversation ── */
                <>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-white/30">Sign Chat</p>

                  {/* Past messages */}
                  {signPanelMessages.map(msg => (
                    <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[92%] rounded-xl px-3 py-2 font-sans text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-cyan-500/20 text-cyan-100"
                          : "border border-white/10 bg-white/8 text-white/85"
                      }`}>
                        {msg.content}
                      </div>
                    </div>
                  ))}

                  {/* AI typing indicator */}
                  {signPanelLoading && !signPanelMessages.find(m => m.role === "assistant" && m.id === signPanelMessages[signPanelMessages.length - 1]?.id) && (
                    <div className="flex justify-start">
                      <div className="rounded-xl border border-white/10 bg-white/8 px-3 py-2.5">
                        <div className="flex gap-1">
                          {[0,1,2].map(i => (
                            <div key={i} className="h-1.5 w-1.5 rounded-full bg-white/40" style={{ animation: `typingBounce 1.2s infinite ease-in-out ${i*0.15}s` }} />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Current transcript being built */}
                  {(signResult.transcript || signResult.currentWord) && (
                    <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/5 px-3 py-2">
                      <p className="font-mono text-[9px] text-cyan-400/60 mb-1 uppercase tracking-wider">Signing…</p>
                      {signResult.transcript && (
                        <p className="font-sans text-xs text-white/50 leading-relaxed">{signResult.transcript}</p>
                      )}
                      {signResult.currentWord && (
                        <p className="font-sans text-base font-bold text-white leading-snug">
                          {signResult.currentWord}
                          <span className="ml-0.5 inline-block animate-pulse text-cyan-400">▌</span>
                        </p>
                      )}
                    </div>
                  )}

                  {signPanelMessages.length === 0 && !signResult.transcript && !signResult.currentWord && (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
                      <p className="text-2xl mb-2">🤟</p>
                      <p className="font-sans text-sm text-white/50">Sign a message — AI replies here</p>
                    </div>
                  )}
                  <div ref={signPanelEndRef} />
                  <div ref={signTranscriptEndRef} />
                </>
              ) : (
                /* ── CONVERSATION MODE: AI chat history ── */
                <>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-white/30">Conversation</p>
                  {voicePopupMessages.length === 0 && !voicePopupTyping ? (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
                      <p className="text-2xl mb-2">🤟</p>
                      <p className="font-sans text-sm text-white/50">Start signing — AI will reply when you pause</p>
                    </div>
                  ) : (
                    voicePopupMessages.map((msg) => (
                      <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[90%] rounded-xl px-3 py-2 font-sans text-sm leading-relaxed ${
                          msg.role === "user"
                            ? "bg-cyan-500/20 text-cyan-100"
                            : "border border-white/10 bg-white/8 text-white/85"
                        }`}>
                          {msg.content}
                        </div>
                      </div>
                    ))
                  )}
                  {voicePopupTyping && (
                    <div className="flex justify-start">
                      <div className="rounded-xl border border-white/10 bg-white/8 px-3 py-2.5">
                        <div className="flex gap-1">
                          {[0,1,2].map(i => (
                            <div key={i} className="h-1.5 w-1.5 rounded-full bg-white/40" style={{ animation: `typingBounce 1.2s infinite ease-in-out ${i*0.15}s` }} />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {/* Current word being built */}
                  {signResult.currentWord && signMode === "converse" && (
                    <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/5 px-3 py-2">
                      <p className="font-mono text-[10px] text-cyan-400/60 mb-1">Building…</p>
                      <p className="font-sans text-base font-bold text-cyan-300">
                        {signResult.currentWord}
                        <span className="ml-0.5 animate-pulse text-cyan-400">▌</span>
                      </p>
                    </div>
                  )}
                  {voicePopupSpeaking && (
                    <div className="flex items-center gap-2 rounded-xl bg-violet-500/10 px-3 py-2">
                      <Volume2 className="h-3.5 w-3.5 text-violet-400 animate-pulse" />
                      <span className="font-mono text-[10px] text-violet-300">AI is speaking…</span>
                    </div>
                  )}
                  <div ref={signTranscriptEndRef} />
                </>
              )}
            </div>

            {/* A-Z Reference Guide — visual hand shape cards */}
            {showSignRef && (
              <div className="border-t border-white/8 bg-black/30 max-h-72 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
                {/* Phrases section */}
                <div className="px-4 pt-3 pb-2">
                  <p className="font-mono text-[9px] font-semibold uppercase tracking-widest text-white/35 mb-2">Common Phrases</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { sign: "👋", label: "Hello", how: "Open palm, fingers spread, wave" },
                      { sign: "👍", label: "Yes", how: "Thumb up, fingers curled" },
                      { sign: "👎", label: "No", how: "Thumb down, fingers curled" },
                      { sign: "👌", label: "OK", how: "Thumb+index circle, 3 fingers up" },
                      { sign: "✌️", label: "Peace", how: "Index+middle up & spread" },
                      { sign: "🤟", label: "I Love You", how: "Thumb+index+pinky up" },
                      { sign: "✋", label: "Stop", how: "Flat palm facing forward" },
                      { sign: "🤙", label: "Call Me", how: "Thumb+pinky out, others curled" },
                      { sign: "🤘", label: "Rock On", how: "Index+pinky up, no thumb" },
                      { sign: "✊", label: "Power", how: "Closed fist facing forward" },
                    ].map(({ sign, label, how }) => (
                      <div key={label} className="flex items-center gap-2 rounded-lg bg-white/6 px-2.5 py-2">
                        <span className="text-xl shrink-0">{sign}</span>
                        <div className="min-w-0">
                          <span className="block font-sans text-xs font-bold text-white/85">{label}</span>
                          <span className="block font-mono text-[9px] text-white/35 leading-tight truncate">{how}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                {/* Numbers */}
                <div className="px-4 pb-2">
                  <p className="font-mono text-[9px] font-semibold uppercase tracking-widest text-white/35 mb-2">Numbers</p>
                  <div className="flex gap-1.5 flex-wrap">
                    {[
                      { n: "1", h: "Index only" },
                      { n: "2", h: "Index+mid tight" },
                      { n: "3", h: "+ring" },
                      { n: "4", h: "4 fingers" },
                      { n: "5", h: "All 5 spread" },
                      { n: "6", h: "Thumb+pinky" },
                      { n: "8", h: "Thumb+mid" },
                      { n: "9", h: "Thumb+idx circle" },
                    ].map(({ n, h }) => (
                      <div key={n} className="flex-1 rounded-lg bg-white/6 py-2 text-center">
                        <span className="block font-sans text-lg font-black text-emerald-300">{n}</span>
                        <span className="block font-mono text-[8px] text-white/35 leading-tight mt-0.5 px-1">{h}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {/* Alphabet */}
                <div className="px-4 pb-3">
                  <p className="font-mono text-[9px] font-semibold uppercase tracking-widest text-white/35 mb-2">Alphabet A–Z</p>
                  <div className="grid grid-cols-5 gap-1">
                    {[
                      { l: "A", e: "✊", h: "Fist+thumb side" },
                      { l: "B", e: "🖐", h: "4 up, thumb in" },
                      { l: "C", e: "🤏", h: "Curved C shape" },
                      { l: "D", e: "☝️", h: "Index+thumb circle" },
                      { l: "E", e: "🤚", h: "Fingers bent in" },
                      { l: "F", e: "👌", h: "Pinch+3 up" },
                      { l: "G", e: "👉", h: "Index sideways" },
                      { l: "H", e: "✌️", h: "2 sideways" },
                      { l: "I", e: "🤙", h: "Pinky only" },
                      { l: "K", e: "🤞", h: "2+thumb up" },
                      { l: "L", e: "👆", h: "L-shape" },
                      { l: "M", e: "🤜", h: "3 bent over" },
                      { l: "N", e: "🤛", h: "2 bent over" },
                      { l: "O", e: "👌", h: "All circle" },
                      { l: "R", e: "🤞", h: "Crossed 2" },
                      { l: "S", e: "✊", h: "Fist+thumb over" },
                      { l: "T", e: "🤙", h: "Thumb in index" },
                      { l: "U", e: "✌️", h: "2 together" },
                      { l: "V", e: "✌️", h: "2 spread" },
                      { l: "W", e: "🖖", h: "3 spread" },
                      { l: "X", e: "☝️", h: "Index hooked" },
                      { l: "Y", e: "🤙", h: "Thumb+pinky" },
                    ].map(({ l, e, h }) => (
                      <div key={l} className="rounded-lg bg-white/6 py-2 text-center">
                        <span className="block text-base leading-none mb-0.5">{e}</span>
                        <span className="block font-sans text-sm font-black text-cyan-300">{l}</span>
                        <span className="block font-mono text-[7px] text-white/30 leading-tight mt-0.5 px-0.5">{h}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Calibration overlay */}
            {showCalibration && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-2xl bg-black/90 p-6 backdrop-blur-xl">
                {calibStep !== "done" ? (
                  <>
                    <div className="mb-4 text-center">
                      <p className="font-mono text-[10px] uppercase tracking-widest text-cyan-400/60 mb-2">Step {calibStep === "flat" ? "1/3" : calibStep === "fist" ? "2/3" : "3/3"} · Personal Calibration</p>
                      <div className="text-5xl mb-3">{calibStep === "flat" ? "🖐" : calibStep === "fist" ? "✊" : "✌️"}</div>
                      <p className="font-sans text-lg font-bold text-white mb-1">
                        {calibStep === "flat" ? "Hold a FLAT HAND" : calibStep === "fist" ? "Make a FIST" : "Make a PEACE sign"}
                      </p>
                      <p className="font-sans text-sm text-white/50">
                        {calibStep === "flat" ? "All fingers extended, palm facing camera" : calibStep === "fist" ? "All fingers tightly curled, palm facing" : "Index + middle spread, palm facing"}
                      </p>
                    </div>
                    {calibCountdown > 0 ? (
                      <div className="text-4xl font-black text-cyan-400">{calibCountdown}</div>
                    ) : (
                      <div className="w-full max-w-48">
                        <div className="flex justify-between mb-1">
                          <span className="font-mono text-[10px] text-white/40">Capturing…</span>
                          <span className="font-mono text-[10px] text-cyan-400">{Math.round(calibProgress * 100)}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full rounded-full bg-cyan-400 transition-all duration-200" style={{ width: `${calibProgress * 100}%` }} />
                        </div>
                        <p className="mt-2 font-mono text-[10px] text-white/30 text-center">Hold still…</p>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="text-5xl mb-4">🎯</div>
                    <p className="font-sans text-lg font-bold text-white mb-2">Calibrated!</p>
                    <p className="font-sans text-sm text-white/50 text-center mb-6">Sign detection is now tuned to your hand geometry. Detection will be significantly more accurate.</p>
                    <button
                      type="button"
                      onClick={() => setShowCalibration(false)}
                      className="rounded-xl bg-cyan-500/30 px-6 py-2.5 font-sans text-sm font-semibold text-cyan-200 hover:bg-cyan-500/45"
                    >
                      Start Signing
                    </button>
                  </>
                )}
                {calibStep !== "done" && (
                  <button type="button" onClick={() => { setShowCalibration(false); if (calibTimerRef.current) clearTimeout(calibTimerRef.current) }} className="mt-6 font-sans text-xs text-white/30 hover:text-white/60">
                    Cancel
                  </button>
                )}
              </div>
            )}

            {/* Bottom actions */}
            <div className="border-t border-white/8 p-4 space-y-2">
              {signMode === "chat" ? (
                <>
                  {/* Auto-send countdown bar */}
                  {signAutoSendCountdown !== null && (
                    <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/8 px-3 py-2.5">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-mono text-[10px] text-cyan-400/70 uppercase tracking-wider">Auto-sending in</span>
                        <span className="font-mono text-sm font-bold text-cyan-300">{signAutoSendCountdown}s</span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cyan-400 transition-all duration-1000 ease-linear"
                          style={{ width: `${(signAutoSendCountdown / 2) * 100}%` }}
                        />
                      </div>
                      <p className="mt-1.5 font-sans text-[10px] text-white/35">Keep signing to reset · tap Send Now to go immediately</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={submitSignTranscript}
                    disabled={(!signResult.transcript && !signResult.currentWord) || signPanelLoading}
                    className="flex w-full h-11 items-center justify-center gap-2.5 rounded-xl bg-cyan-500/25 font-sans text-sm font-semibold text-cyan-200 transition-all hover:bg-cyan-500/35 disabled:pointer-events-none disabled:opacity-35 active:scale-98"
                  >
                    {signPanelLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {signPanelLoading ? "AI thinking…" : signAutoSendCountdown !== null ? "Send Now" : "Ask AI"}
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => { clearSignTranscript(); if (signAutoSendTimerRef.current) { clearTimeout(signAutoSendTimerRef.current); signAutoSendTimerRef.current = null } if (signCountdownIntervalRef.current) { clearInterval(signCountdownIntervalRef.current); signCountdownIntervalRef.current = null } setSignAutoSendCountdown(null) }}
                      className="flex flex-1 h-9 items-center justify-center rounded-xl border border-white/10 font-sans text-xs text-white/40 transition-colors hover:bg-white/5 hover:text-white/70"
                    >
                      Clear signing
                    </button>
                    <button
                      type="button"
                      onClick={() => setSignPanelMessages([])}
                      disabled={signPanelMessages.length === 0}
                      className="flex flex-1 h-9 items-center justify-center rounded-xl border border-white/10 font-sans text-xs text-white/40 transition-colors hover:bg-white/5 hover:text-white/70 disabled:opacity-30 disabled:pointer-events-none"
                    >
                      Clear chat
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowCalibration(true); beginCalibration() }}
                    className="flex w-full h-9 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/20 font-sans text-xs font-medium text-cyan-400/70 transition-colors hover:bg-cyan-500/10 hover:text-cyan-300"
                  >
                    🎯 {userCalibration.capturedAt > 0 ? "Re-calibrate my hands" : "Calibrate for my hands"}
                  </button>
                </>
              ) : (
                <>
                  <div className="rounded-xl bg-violet-500/10 border border-violet-500/20 px-3 py-2.5 text-center">
                    <p className="font-sans text-xs text-violet-300/80 font-medium">Auto-sends when you pause</p>
                    <p className="font-mono text-[10px] text-white/35 mt-0.5">Hold signs → pause 1.5s → AI speaks back</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { clearSignTranscript(); prevSignTranscriptRef.current = "" }}
                    className="flex w-full h-9 items-center justify-center rounded-xl border border-white/10 font-sans text-xs text-white/40 transition-colors hover:bg-white/5 hover:text-white/70"
                  >
                    Clear conversation
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCalibration(true); beginCalibration() }}
                    className="flex w-full h-9 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/20 font-sans text-xs font-medium text-cyan-400/70 transition-colors hover:bg-cyan-500/10 hover:text-cyan-300"
                  >
                    🎯 {userCalibration.capturedAt > 0 ? "Re-calibrate my hands" : "Calibrate for my hands"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── voice pop-up: Voice Assistant — STT → AI → TTS ─── */}
      {showVoicePopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur-sm" style={{ animation: "fadeIn 0.2s ease-out" }}>
          <div className="flex h-full max-h-[88vh] w-full max-w-lg flex-col rounded-2xl border border-foreground/10 bg-card shadow-2xl overflow-hidden" style={{ animation: "fadeInUp 0.3s ease-out forwards" }}>
            <div className="flex items-center justify-between border-b border-foreground/10 bg-card px-4 py-3">
              <div>
                <h3 className="font-sans text-sm font-semibold text-foreground">Voice Assistant</h3>
                <p className="font-mono text-[10px] text-foreground/50">Speak · AI understands · Speaks back</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-md px-2 py-1 font-mono text-[10px] transition-colors ${
                  voicePopupSpeaking ? "bg-emerald-500/15 text-emerald-400" :
                  voicePopupRecording ? "bg-blue-500/15 text-blue-400" :
                  voicePopupTyping ? "bg-amber-500/15 text-amber-400" :
                  "bg-foreground/10 text-foreground/70"
                }`}>
                  {voicePopupSpeaking ? "Speaking…" : voicePopupRecording ? "Listening…" : voicePopupTyping ? "Processing…" : "Ready"}
                </span>
                <span className="font-mono text-[10px] text-foreground/40">Lang</span>
                <button
                  type="button"
                  onClick={() => setVoicePopupLang("en")}
                  className={`rounded-lg px-2.5 py-1 font-sans text-xs font-medium transition-colors ${voicePopupLang === "en" ? "bg-foreground/15 text-foreground" : "text-foreground/50 hover:bg-foreground/5"}`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setVoicePopupLang("hi")}
                  className={`rounded-lg px-2.5 py-1 font-sans text-xs font-medium transition-colors ${voicePopupLang === "hi" ? "bg-foreground/15 text-foreground" : "text-foreground/50 hover:bg-foreground/5"}`}
                >
                  HI
                </button>
                <button
                  type="button"
                  onClick={() => setShowVoicePopup(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/50 transition-colors hover:bg-foreground/10 hover:text-foreground"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <p className="px-4 py-2 font-sans text-xs text-foreground/70 bg-background/30 border-b border-foreground/5">
              {voiceSupported
                ? "Speech-to-Text listens → AI understands & replies → Text-to-Speech speaks back. Tap the mic to talk in real time."
                : "Voice input needs Chrome or Edge. Use text chat below, or open this app in Chrome for Conversational AI."}
            </p>
            {!voiceSupported && (
              <p className="mx-4 mb-2 rounded-lg bg-amber-500/15 px-3 py-2 font-sans text-xs text-amber-700 dark:text-amber-400">
                For voice: use Chrome or Edge on desktop. Safari and Firefox have limited support.
              </p>
            )}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
              {voicePopupMessages.length === 0 && !voicePopupTyping && (
                <p className="py-6 text-center font-sans text-sm text-foreground/50">
                  {voiceSupported
                    ? (voicePopupLang === "hi" ? "माइक पर टैप करके बोलें — मैं सुनूंगा और जवाब दूंगा।" : "Tap the mic to speak — I'll listen and respond with voice.")
                    : "Switch to Chrome for voice, or use the main chat with text."}
                </p>
              )}
              {voicePopupMessages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 shadow-sm ${msg.role === "user" ? "bg-foreground text-background" : "border border-foreground/15 bg-muted/30 text-foreground"}`}>
                    <p className={`font-sans text-[14px] leading-relaxed ${msg.role === "user" ? "text-background" : "text-foreground"}`}>{msg.content}</p>
                  </div>
                </div>
              ))}
              {voicePopupTyping && (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-foreground/10 bg-foreground/5 px-4 py-2.5">
                    <div className="flex gap-1">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-1.5 w-1.5 rounded-full bg-foreground/40" style={{ animation: `typingBounce 1.2s infinite ease-in-out ${i * 0.15}s` }} />
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {voicePopupLiveTranscript && !voicePopupTyping && (
                <p className="rounded-lg bg-foreground/5 px-3 py-2 font-sans text-sm text-foreground/70 italic">
                  “…{voicePopupLiveTranscript}”
                </p>
              )}
              {voicePopupNoInputHint && (
                <p className="rounded-lg bg-amber-500/15 px-3 py-2 font-sans text-xs text-amber-700 dark:text-amber-400">
                  {voicePopupLang === "hi" ? "कुछ बोलें, फिर माइक टैप करें।" : "Say something, then tap the mic to send."}
                </p>
              )}
              <div ref={voiceMessagesEndRef} />
            </div>
            <div className="border-t border-foreground/10 bg-background/30 p-4">
              <div className="relative flex justify-center">
                {voicePopupRecording && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="h-24 w-24 rounded-full bg-red-400/20 animate-pulse" aria-hidden />
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleVoicePopupRecording}
                  disabled={!voiceSupported}
                  className={`relative z-10 mx-auto flex h-20 w-20 items-center justify-center rounded-full transition-all duration-300 ${
                    !voiceSupported
                      ? "cursor-not-allowed bg-foreground/5 text-foreground/30"
                      : voicePopupRecording
                        ? "bg-red-500/25 text-red-500 ring-4 ring-red-400/30 scale-105"
                        : "bg-foreground/10 text-foreground hover:bg-foreground/15 hover:scale-105"
                  }`}
                  aria-label={voicePopupRecording ? "Stop and send" : "Start speaking"}
                >
                  {voicePopupRecording ? <MicOff className="h-10 w-10" /> : <Mic className="h-10 w-10" />}
                </button>
              </div>
              <p className="mt-2 text-center font-sans text-xs text-foreground/60">
                {!voiceSupported
                  ? "Use Chrome or Edge for voice"
                  : voicePopupSpeaking
                    ? (voicePopupLang === "hi" ? "जवाब दे रहा हूँ…" : "Responding… mic paused")
                    : voicePopupRecording
                      ? (voicePopupLang === "hi" ? "सुन रहा हूँ… बोलें, फिर रुकने के लिए टैप करें" : "Listening… speak, then tap to stop")
                      : (voicePopupLang === "hi" ? "बोलने के लिए टैप करें" : "Tap to speak")}
              </p>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes typingBounce {
          0%, 80%, 100% {
            transform: scale(0.6);
            opacity: 0.4;
          }
          40% {
            transform: scale(1);
            opacity: 1;
          }
        }
        @keyframes voicePulse {
          0% {
            transform: scale(1);
            opacity: 0.6;
          }
          100% {
            transform: scale(1.5);
            opacity: 0;
          }
        }
        @keyframes waveform {
          from {
            height: 4px;
          }
          to {
            height: 28px;
          }
        }
        @keyframes barGrow {
          from {
            width: 0%;
          }
        }
        @keyframes slideInRight {
          from {
            opacity: 0;
            transform: translateX(12px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes slideRight {
          0% { transform: translateX(-100%); }
          50% { transform: translateX(100%); }
          100% { transform: translateX(100%); }
        }
        @keyframes slideInLeft {
          from { opacity: 0; transform: translateX(-12px); }
          to { opacity: 1; transform: translateX(0); }
        }
        div::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </main>
  )
}
