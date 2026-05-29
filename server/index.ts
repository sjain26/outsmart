import 'dotenv/config'
import express from 'express'
import http from 'http'
import cors from 'cors'
import { Server as SocketServer } from 'socket.io'

import generateRouter from './routes/generate'
import sessionsRouter from './routes/sessions'

import { streamAnswer, analyzeCodeQuestion, initGroq } from './services/llm'
import { transcribeAudio, detectQuestion, initWhisperGroq } from './services/whisper'
import { getProfile, getApiKeys, saveQAPair } from './services/db'
import type { ContextData, Language } from '../shared/types'

// ─── Express + Socket.io setup ────────────────────────────────────────────────

const app = express()
const server = http.createServer(app)

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:5173', 'file://']

const io = new SocketServer(server, {
  cors: {
    origin: allowedOrigins.includes('*') ? true : allowedOrigins,
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 50 * 1024 * 1024,
})

app.use(cors({ origin: allowedOrigins.includes('*') ? true : allowedOrigins }))
app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ extended: true, limit: '50mb' }))

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use('/api/generate', generateRouter)
app.use('/api', sessionsRouter)

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// ─── Socket.io events ─────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('[socket] client connected:', socket.id)

  // ── System audio blob → Groq Whisper → detect question → LLM stream ────────
  socket.on('audio:blob', async (data: {
    buffer: ArrayBuffer
    mimeType?: string
    sessionId?: number
    language?: Language
  }) => {
    try {
      const profile = getProfile()
      const lang = data.language || profile.language || 'en'
      const audioBuffer = Buffer.from(data.buffer)

      // Skip tiny/corrupt blobs — valid WebM with speech needs at least 8KB
      if (audioBuffer.length < 8000) return

      const transcript = await transcribeAudio(audioBuffer, lang, data.mimeType || 'audio/webm')

      if (!transcript.text.trim()) return

      socket.emit('transcription:result', {
        text: transcript.text,
        isQuestion: transcript.isQuestion,
        timestamp: Date.now(),
      })

      if (!transcript.isQuestion) return

      const context: ContextData = {
        resume: profile.resumeText,
        jd: profile.defaultJd,
        language: profile.language,
        model: profile.preferredModel,
      }

      const { fullAnswer, latencyMs } = await streamAnswer(
        transcript.text, context, socket, data.sessionId
      )

      if (data.sessionId && fullAnswer) {
        saveQAPair({
          sessionId: data.sessionId,
          question: transcript.text,
          answer: fullAnswer,
          modelUsed: profile.preferredModel,
          latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket audio:blob]', err.message)
      socket.emit('error', { message: err.message })
    }
  })

  // ── Transcript text from Web Speech API → detect question → LLM stream ────
  socket.on('transcript:text', async (data: { text: string; isFinal: boolean; sessionId?: number }) => {
    if (!data.isFinal || !data.text.trim()) return
    try {
      const profile = getProfile()
      const isQuestion = detectQuestion(data.text)

      socket.emit('transcription:result', {
        text: data.text,
        isQuestion,
        timestamp: Date.now(),
      })

      if (!isQuestion) return

      const context: ContextData = {
        resume: profile.resumeText,
        jd: profile.defaultJd,
        language: profile.language,
        model: profile.preferredModel,
      }

      const { fullAnswer, latencyMs } = await streamAnswer(data.text, context, socket, data.sessionId)

      if (data.sessionId && fullAnswer) {
        saveQAPair({
          sessionId: data.sessionId,
          question: data.text,
          answer: fullAnswer,
          modelUsed: profile.preferredModel,
          latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket transcript:text]', err)
      socket.emit('error', { message: err.message })
    }
  })

  // ── Manual question text → LLM stream ────────────────────────────────────
  socket.on('question:text', async (data: { question: string; sessionId?: number }) => {
    try {
      const profile = getProfile()
      const context: ContextData = {
        resume: profile.resumeText,
        jd: profile.defaultJd,
        language: profile.language,
        model: profile.preferredModel,
      }

      const { fullAnswer, latencyMs } = await streamAnswer(
        data.question,
        context,
        socket,
        data.sessionId
      )

      if (data.sessionId && fullAnswer) {
        saveQAPair({
          sessionId: data.sessionId,
          question: data.question,
          answer: fullAnswer,
          modelUsed: profile.preferredModel,
          latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket question:text]', err)
      socket.emit('error', { message: err.message })
    }
  })

  // ── Coding screenshot → Vision → LLM stream ──────────────────────────────
  socket.on('coding:screenshot', async (data: {
    screenshotBase64: string
    language?: string
    sessionId?: number
  }) => {
    try {
      const profile = getProfile()
      const context: ContextData = {
        resume: profile.resumeText,
        jd: profile.defaultJd,
        language: profile.language,
        model: 'gpt4o', // vision requires GPT-4o
      }

      const { fullAnswer, latencyMs } = await analyzeCodeQuestion(
        data.screenshotBase64,
        data.language || 'Python',
        context,
        socket,
        data.sessionId
      )

      if (data.sessionId && fullAnswer) {
        saveQAPair({
          sessionId: data.sessionId,
          question: '[Coding Screenshot]',
          answer: fullAnswer,
          modelUsed: 'gpt4o',
          latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket coding:screenshot]', err)
      socket.emit('error', { message: err.message })
    }
  })

  socket.on('disconnect', () => {
    console.log('[socket] client disconnected:', socket.id)
  })
})

// ─── Initialize AI clients from stored keys ───────────────────────────────────

function initAIClients() {
  try {
    const keys = getApiKeys()
    // Prefer DB-stored key, fall back to env var
    const groqKey = keys.groqKey || process.env.GROQ_API_KEY
    if (groqKey) {
      initGroq(groqKey)
      initWhisperGroq(groqKey)   // same key for Whisper transcription
      console.log('[init] Groq client ready (LLM + Whisper)')
    }
  } catch (err) {
    console.warn('[init] Could not initialize AI clients (keys not set yet)')
  }
}

// ─── Start server ─────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3001
const HOST = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'

server.listen(PORT, HOST, () => {
  console.log(`[server] running on http://${HOST}:${PORT}`)
  initAIClients()
})

export { io }
