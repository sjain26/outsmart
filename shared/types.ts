// ─── AI Models ────────────────────────────────────────────────────────────────

export type AIModel = 'gpt4o' | 'claude'

export type OverlayPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'

export type Language = 'en' | 'hi' | 'es' | 'fr' | 'de' | 'ja'

export type AppTheme = 'dark' | 'light'

// ─── Transcript / QA ──────────────────────────────────────────────────────────

export interface TranscriptWord {
  word: string
  start: number
  end: number
}

export interface TranscriptResult {
  text: string
  words: TranscriptWord[]
  isQuestion: boolean
  language: string
}

export interface QAPair {
  id?: string
  sessionId: string
  question: string
  answer: string
  modelUsed: AIModel
  latencyMs: number
  timestamp: string
}

// ─── Session ──────────────────────────────────────────────────────────────────

export interface Session {
  id: string
  startedAt: string
  endedAt?: string
  jobTitle?: string
  company?: string
  durationSeconds?: number
  qaPairs?: QAPair[]
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string
  name: string
  email: string
  createdAt: string
}

export interface AuthResponse {
  token: string
  user: AuthUser
}

// ─── User Profile ─────────────────────────────────────────────────────────────

export interface UserProfile {
  id: string
  name: string
  email: string
  resumeText: string
  defaultJd: string
  preferredModel: AIModel
  overlayPosition: OverlayPosition
  overlayOpacity: number
  language: Language
  credits: number
  createdAt: string
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export interface AppSettings {
  openaiKey: string
  anthropicKey: string
  model: AIModel
  overlayPosition: OverlayPosition
  overlayOpacity: number
  theme: AppTheme
  language: Language
  hotkeys: {
    toggleOverlay: string
    toggleMic: string
    nextAnswer: string
  }
}

// ─── Context for LLM ─────────────────────────────────────────────────────────

export interface ContextData {
  resume: string
  jd: string
  jobTitle?: string
  company?: string
  language: Language
  model: AIModel
}

// ─── Socket.io Event Payloads ─────────────────────────────────────────────────

export interface TranscriptionResultEvent {
  text: string
  isQuestion: boolean
  timestamp: number
}

export interface LLMChunkEvent {
  token: string
  sessionId?: string
}

export interface LLMDoneEvent {
  fullAnswer: string
  latencyMs: number
  sessionId?: string
}

export interface SessionStartEvent {
  sessionId: string
  startedAt: string
}

export interface SessionEndEvent {
  sessionId: string
  endedAt: string
  durationSeconds: number
}

// ─── IPC Channel Names ────────────────────────────────────────────────────────

export const IPC = {
  OVERLAY_SHOW: 'overlay:show',
  OVERLAY_HIDE: 'overlay:hide',
  OVERLAY_TOGGLE: 'overlay:toggle',
  TRANSCRIPTION_RESULT: 'transcription:result',
  LLM_STREAM_CHUNK: 'llm:stream-chunk',
  LLM_STREAM_DONE: 'llm:stream-done',
  SESSION_START: 'session:start',
  SESSION_END: 'session:end',
  MIC_TOGGLE: 'mic:toggle',
  MIC_STATUS: 'mic:status',
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  PROFILE_GET: 'profile:get',
  PROFILE_SET: 'profile:set',
  CODING_MODE_CAPTURE: 'coding:capture',
  MEETING_DETECTED: 'meeting:detected',
  APP_READY: 'app:ready',
} as const

// ─── API Request/Response shapes ──────────────────────────────────────────────

export interface TranscribeRequest {
  language?: Language
  sessionId?: string
}

export interface GenerateRequest {
  question: string
  context: ContextData
  sessionId?: string
}

export interface GenerateResponse {
  answer: string
  latencyMs: number
}

export interface CodingAnalysisRequest {
  screenshotBase64: string
  language: string
  context: ContextData
  sessionId?: string
}

export interface ApiKeysRequest {
  openaiKey?: string
  anthropicKey?: string
}
