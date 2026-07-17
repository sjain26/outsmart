import { create } from 'zustand'
import type { AIModel, Language, OverlayPosition, AppTheme, Session, UserProfile, AuthUser } from '@shared/types'

interface TranscriptEntry {
  id: string
  text: string
  isQuestion: boolean
  timestamp: number
}

interface AppState {
  // ── Auth ───────────────────────────────────────────────────────────────────
  isAuthenticated: boolean
  authToken: string | null
  currentUser: AuthUser | null

  // ── Session ────────────────────────────────────────────────────────────────
  sessionActive: boolean
  sessionId: string | null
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
  hasGroqKey: boolean
  hasOpenAIKey: boolean
  hasAnthropicKey: boolean

  // ── History ───────────────────────────────────────────────────────────────
  sessions: Session[]
  activeTab: 'session' | 'profile' | 'history' | 'settings'

  // ── Actions ───────────────────────────────────────────────────────────────
  loginUser: (token: string, user: AuthUser) => void
  logoutUser: () => void
  setSessionActive: (active: boolean, id?: string) => void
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
  setApiKeyStatus: (groq: boolean, openai: boolean, anthropic: boolean) => void
  setSessions: (sessions: Session[]) => void
  setActiveTab: (tab: AppState['activeTab']) => void
  setJobTitle: (t: string) => void
  setCompany: (c: string) => void
  clearAnswer: () => void
  resetSession: () => void
}

export const useAppStore = create<AppState>((set) => ({
  // ── Initial state ──────────────────────────────────────────────────────────
  isAuthenticated: false,
  authToken: null,
  currentUser: null,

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
  hasGroqKey: false,
  hasOpenAIKey: false,
  hasAnthropicKey: false,

  sessions: [],
  activeTab: 'session',

  // ── Actions ────────────────────────────────────────────────────────────────
  loginUser: (token, user) => {
    localStorage.setItem('auth_token', token)
    set({ isAuthenticated: true, authToken: token, currentUser: user })
  },

  logoutUser: () => {
    localStorage.removeItem('auth_token')
    set({
      isAuthenticated: false, authToken: null, currentUser: null,
      profile: null, sessions: [], sessionActive: false, sessionId: null,
      transcriptLog: [], streamingAnswer: '', hasGroqKey: false, hasOpenAIKey: false, hasAnthropicKey: false,
    })
  },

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
  setApiKeyStatus: (groq, openai, anthropic) => set({ hasGroqKey: groq, hasOpenAIKey: openai, hasAnthropicKey: anthropic }),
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
