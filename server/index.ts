import 'dotenv/config'
import express from 'express'
import http from 'http'
import cors from 'cors'
import { Server as SocketServer } from 'socket.io'

import authRouter    from './routes/auth'
import generateRouter from './routes/generate'
import sessionsRouter from './routes/sessions'

import { streamAnswer, analyzeCodeQuestion, initGroq, initOpenAI, initAnthropic } from './services/llm'
import { transcribeAudio, detectQuestion, initWhisperGroq } from './services/whisper'
import { getProfile, saveQAPair } from './services/db'
import { verifyToken } from './services/auth'
import type { ContextData, Language } from '../shared/types'

// ─── Express + Socket.io setup ────────────────────────────────────────────────

const app = express()
const server = http.createServer(app)

// Accept ALLOWED_ORIGINS as either a JSON array (`["a","b"]`) or plain CSV (`a,b`).
function parseAllowedOrigins(raw?: string): string[] {
  if (!raw?.trim()) return []
  const trimmed = raw.trim()
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed)
      if (Array.isArray(arr)) return arr.map(String).map(s => s.trim()).filter(Boolean)
    } catch { /* fall through to CSV */ }
  }
  return trimmed.split(',').map(s => s.trim()).filter(Boolean)
}

const isDev = process.env.NODE_ENV !== 'production'
const configuredOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS)
// In dev, always allow the Vite renderer + Electron file:// regardless of config.
const devOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'file://']
const allowedOrigins = isDev
  ? Array.from(new Set([...devOrigins, ...configuredOrigins]))
  : configuredOrigins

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

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.use('/api/auth', authRouter)
app.use('/api/generate', generateRouter)
app.use('/api', sessionsRouter)

// ─── Socket.io auth middleware ────────────────────────────────────────────────

io.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined
  if (!token) return next(new Error('Authentication required'))
  try {
    const payload = verifyToken(token)
    ;(socket as any).userId = payload.userId
    next()
  } catch {
    next(new Error('Invalid or expired token'))
  }
})

// ─── Socket.io events ─────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  const userId: string = (socket as any).userId
  console.log(`[socket] connected: ${socket.id} (user ${userId})`)

  // ── Audio blob → Whisper → LLM stream ────────────────────────────────────
  socket.on('audio:blob', async (data: {
    buffer: ArrayBuffer
    mimeType?: string
    sessionId?: string
    language?: Language
  }) => {
    try {
      const profile = await getProfile(userId)
      const lang = data.language || profile.language || 'en'
      const audioBuffer = Buffer.from(data.buffer)
      if (audioBuffer.length < 8000) return

      const transcript = await transcribeAudio(audioBuffer, lang, data.mimeType || 'audio/webm')
      if (!transcript.text.trim()) return

      socket.emit('transcription:result', { text: transcript.text, isQuestion: transcript.isQuestion, timestamp: Date.now() })
      if (!transcript.isQuestion) return

      const context: ContextData = {
        resume: profile.resumeText, jd: profile.defaultJd,
        language: profile.language, model: profile.preferredModel,
      }
      const { fullAnswer, latencyMs } = await streamAnswer(transcript.text, context, socket, data.sessionId)

      if (data.sessionId && fullAnswer) {
        await saveQAPair(userId, {
          sessionId: data.sessionId, question: transcript.text,
          answer: fullAnswer, modelUsed: profile.preferredModel, latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket audio:blob]', err.message)
      socket.emit('error', { message: err.message })
    }
  })

  // ── Web Speech API transcript → LLM ──────────────────────────────────────
  socket.on('transcript:text', async (data: { text: string; isFinal: boolean; sessionId?: string }) => {
    if (!data.isFinal || !data.text.trim()) return
    try {
      const profile = await getProfile(userId)
      const isQuestion = detectQuestion(data.text)
      socket.emit('transcription:result', { text: data.text, isQuestion, timestamp: Date.now() })
      if (!isQuestion) return

      const context: ContextData = {
        resume: profile.resumeText, jd: profile.defaultJd,
        language: profile.language, model: profile.preferredModel,
      }
      const { fullAnswer, latencyMs } = await streamAnswer(data.text, context, socket, data.sessionId)

      if (data.sessionId && fullAnswer) {
        await saveQAPair(userId, {
          sessionId: data.sessionId, question: data.text,
          answer: fullAnswer, modelUsed: profile.preferredModel, latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket transcript:text]', err)
      socket.emit('error', { message: err.message })
    }
  })

  // ── Manual question → LLM ────────────────────────────────────────────────
  socket.on('question:text', async (data: { question: string; sessionId?: string }) => {
    try {
      const profile = await getProfile(userId)
      const context: ContextData = {
        resume: profile.resumeText, jd: profile.defaultJd,
        language: profile.language, model: profile.preferredModel,
      }
      const { fullAnswer, latencyMs } = await streamAnswer(data.question, context, socket, data.sessionId)

      if (data.sessionId && fullAnswer) {
        await saveQAPair(userId, {
          sessionId: data.sessionId, question: data.question,
          answer: fullAnswer, modelUsed: profile.preferredModel, latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket question:text]', err)
      socket.emit('error', { message: err.message })
    }
  })

  // ── Coding screenshot → Vision ────────────────────────────────────────────
  socket.on('coding:screenshot', async (data: { screenshotBase64: string; language?: string; sessionId?: string }) => {
    try {
      const profile = await getProfile(userId)
      const context: ContextData = {
        resume: profile.resumeText, jd: profile.defaultJd,
        language: profile.language, model: 'gpt4o',
      }
      const { fullAnswer, latencyMs } = await analyzeCodeQuestion(
        data.screenshotBase64, data.language || 'Python', context, socket, data.sessionId
      )
      if (data.sessionId && fullAnswer) {
        await saveQAPair(userId, {
          sessionId: data.sessionId, question: '[Coding Screenshot]',
          answer: fullAnswer, modelUsed: 'gpt4o', latencyMs,
        })
      }
    } catch (err: any) {
      console.error('[socket coding:screenshot]', err)
      socket.emit('error', { message: err.message })
    }
  })

  socket.on('disconnect', () => console.log(`[socket] disconnected: ${socket.id}`))
})

// ─── Initialize AI clients from env vars (fallback) ──────────────────────────

function initAIClients() {
  try {
    const groqKey = process.env.GROQ_API_KEY
    if (groqKey) { initGroq(groqKey); initWhisperGroq(groqKey); console.log('[init] Groq ready') }

    const openaiKey = process.env.OPENAI_API_KEY
    if (openaiKey) { initOpenAI(openaiKey); console.log('[init] OpenAI ready') }

    const anthropicKey = process.env.ANTHROPIC_API_KEY
    if (anthropicKey) { initAnthropic(anthropicKey); console.log('[init] Anthropic ready') }
  } catch {
    console.warn('[init] AI clients not initialized from env')
  }
}

// ─── Start server ─────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3001
// Dev: bind dual-stack ('::' accepts both IPv6 ::1 and IPv4 127.0.0.1) so the
// browser's `localhost` (often IPv6) doesn't get ERR_CONNECTION_REFUSED.
const HOST = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '::'

server.listen(PORT, HOST, () => {
  console.log(`[server] listening on ${HOST}:${PORT} (http://localhost:${PORT})`)
  initAIClients()
})

export { io }
