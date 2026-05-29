import { create } from 'zustand'
import type { AIModel, Language, OverlayPosition, AppTheme, Session, UserProfile } from '@shared/types'

interface TranscriptEntry {
  id: string
  text: string
  isQuestion: boolean
  timestamp: number
}

interface AppState {
  // ── Session ────────────────────────────────────────────────────────────────
  sessionActive: boolean
  sessionId: number | null
  sessionStartTime: number | null
  jobTitle: string
  company: string

  // ── Audio / Transcription ──────────────────────────────────────────────────
  micActive: boolean
  isTranscribing: boolean
  transcriptLog: TranscriptEntry[]
  currentQuestion: string

  // ── LLM ───────────────────────────────────────────────────────────────────
  isGenerating: boolean
  streamingAnswer: string
  lastFullAnswer: string

  // ── Overlay ───────────────────────────────────────────────────────────────
  overlayVisible: boolean

  // ── Profile + Settings ────────────────────────────────────────────────────
  profile: UserProfile | null
  model: AIModel
  overlayPosition: OverlayPosition
  overlayOpacity: number
  theme: AppTheme
  language: Language
  hasOpenAIKey: boolean
  hasAnthropicKey: boolean

  // ── History ───────────────────────────────────────────────────────────────
  sessions: Session[]
  activeTab: 'session' | 'profile' | 'history' | 'settings'

  // ── Actions ───────────────────────────────────────────────────────────────
  setSessionActive: (active: boolean, id?: number) => void
  setMicActive: (active: boolean) => void
  setIsTranscribing: (v: boolean) => void
  addTranscript: (entry: TranscriptEntry) => void
  setCurrentQuestion: (q: string) => void
  startStreaming: () => void
  appendStreamToken: (token: string) => void
  finishStreaming: (fullAnswer: string) => void
  setOverlayVisible: (v: boolean) => void
  setProfile: (p: UserProfile) => void
  setModel: (m: AIModel) => void
  setOverlayPosition: (p: OverlayPosition) => void
  setOverlayOpacity: (o: number) => void
  setTheme: (t: AppTheme) => void
  setLanguage: (l: Language) => void
  setApiKeyStatus: (openai: boolean, anthropic: boolean) => void
  setSessions: (sessions: Session[]) => void
  setActiveTab: (tab: AppState['activeTab']) => void
  setJobTitle: (t: string) => void
  setCompany: (c: string) => void
  clearAnswer: () => void
  resetSession: () => void
}

export const useAppStore = create<AppState>((set) => ({
  // ── Initial state ──────────────────────────────────────────────────────────
  sessionActive: false,
  sessionId: null,
  sessionStartTime: null,
  jobTitle: '',
  company: '',

  micActive: false,
  isTranscribing: false,
  transcriptLog: [],
  currentQuestion: '',

  isGenerating: false,
  streamingAnswer: '',
  lastFullAnswer: '',

  overlayVisible: false,

  profile: null,
  model: 'gpt4o',
  overlayPosition: 'top-right',
  overlayOpacity: 0.85,
  theme: 'dark',
  language: 'en',
  hasOpenAIKey: false,
  hasAnthropicKey: false,

  sessions: [],
  activeTab: 'session',

  // ── Actions ────────────────────────────────────────────────────────────────
  setSessionActive: (active, id) => set({
    sessionActive: active,
    sessionId: id ?? null,
    sessionStartTime: active ? Date.now() : null,
    transcriptLog: [],
    streamingAnswer: '',
  }),

  setMicActive: (active) => set({ micActive: active }),
  setIsTranscribing: (v) => set({ isTranscribing: v }),

  addTranscript: (entry) => set((s) => ({
    transcriptLog: [...s.transcriptLog.slice(-49), entry],
  })),

  setCurrentQuestion: (q) => set({ currentQuestion: q }),

  startStreaming: () => set({ isGenerating: true, streamingAnswer: '' }),

  appendStreamToken: (token) => set((s) => ({
    streamingAnswer: s.streamingAnswer + token,
  })),

  finishStreaming: (fullAnswer) => set({
    isGenerating: false,
    lastFullAnswer: fullAnswer,
  }),

  setOverlayVisible: (v) => set({ overlayVisible: v }),

  setProfile: (p) => set({
    profile: p,
    model: p.preferredModel,
    overlayPosition: p.overlayPosition,
    overlayOpacity: p.overlayOpacity,
    language: p.language,
  }),

  setModel: (m) => set({ model: m }),
  setOverlayPosition: (p) => set({ overlayPosition: p }),
  setOverlayOpacity: (o) => set({ overlayOpacity: o }),
  setTheme: (t) => set({ theme: t }),
  setLanguage: (l) => set({ language: l }),
  setApiKeyStatus: (openai, anthropic) => set({ hasOpenAIKey: openai, hasAnthropicKey: anthropic }),
  setSessions: (sessions) => set({ sessions }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setJobTitle: (t) => set({ jobTitle: t }),
  setCompany: (c) => set({ company: c }),
  clearAnswer: () => set({ streamingAnswer: '', lastFullAnswer: '', currentQuestion: '' }),

  resetSession: () => set({
    sessionActive: false,
    sessionId: null,
    sessionStartTime: null,
    micActive: false,
    isTranscribing: false,
    transcriptLog: [],
    currentQuestion: '',
    isGenerating: false,
    streamingAnswer: '',
    lastFullAnswer: '',
  }),
}))
