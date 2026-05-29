import Groq from 'groq-sdk'
import type { Socket } from 'socket.io'
import { buildSystemPrompt, buildCodingPrompt } from './contextBuilder'
import type { ContextData } from '../../shared/types'

// ─── Groq client ──────────────────────────────────────────────────────────────

let groqClient: Groq | null = null

export function initGroq(apiKey: string) {
  groqClient = new Groq({ apiKey })
}

function getGroq(): Groq {
  if (!groqClient) {
    // Fall back to env var if not initialized via settings
    const key = process.env.GROQ_API_KEY
    if (key) {
      groqClient = new Groq({ apiKey: key })
    } else {
      throw new Error('Groq not initialized. Set GROQ_API_KEY or save it in Settings.')
    }
  }
  return groqClient
}

// Available Groq models (fast inference)
export const GROQ_MODELS = {
  fast:  'llama-3.1-8b-instant',      // fastest, free tier
  smart: 'llama-3.3-70b-versatile',  // smarter, still fast
  code:  'llama-3.3-70b-versatile',  // coding mode (mixtral was decommissioned)
} as const

function pickModel(model: ContextData['model']): string {
  // Both 'gpt4o' and 'claude' map to different Groq models
  if (model === 'claude') return GROQ_MODELS.smart
  return GROQ_MODELS.fast
}

// ─── Stream answer via Socket.io ──────────────────────────────────────────────

export async function streamAnswer(
  question: string,
  context: ContextData,
  socket: Socket,
  sessionId?: number
): Promise<{ fullAnswer: string; latencyMs: number }> {
  const client = getGroq()
  const systemPrompt = buildSystemPrompt(context)
  const groqModel = pickModel(context.model)
  const startTime = Date.now()
  let fullAnswer = ''

  const stream = await client.chat.completions.create({
    model: groqModel,
    stream: true,
    max_tokens: 600,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: question },
    ],
  })

  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content || ''
    if (token) {
      fullAnswer += token
      socket.emit('llm:stream-chunk', { token, sessionId })
    }
  }

  const latencyMs = Date.now() - startTime
  socket.emit('llm:stream-done', { fullAnswer, latencyMs, sessionId })
  return { fullAnswer, latencyMs }
}

// ─── Coding mode — vision + solution (needs GPT-4o Vision, fallback to text) ──

export async function analyzeCodeQuestion(
  screenshotBase64: string,
  language: string,
  context: ContextData,
  socket: Socket,
  sessionId?: number
): Promise<{ fullAnswer: string; latencyMs: number }> {
  // Groq doesn't support vision yet — use llama with text description fallback
  // If user has OpenAI key it can be wired; for now extract via text prompt
  const client = getGroq()
  const startTime = Date.now()
  let fullAnswer = ''

  const stream = await client.chat.completions.create({
    model: GROQ_MODELS.code,
    stream: true,
    max_tokens: 1000,
    messages: [
      {
        role: 'user',
        content: `${buildCodingPrompt(language)}\n\n[Note: Screenshot was captured but vision is not available. Please ask the user to paste the problem text, or describe the coding problem you see.]`,
      },
    ],
  })

  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content || ''
    if (token) {
      fullAnswer += token
      socket.emit('llm:stream-chunk', { token, sessionId })
    }
  }

  const latencyMs = Date.now() - startTime
  socket.emit('llm:stream-done', { fullAnswer, latencyMs, sessionId })
  return { fullAnswer, latencyMs }
}

// ─── Non-streaming helper ─────────────────────────────────────────────────────

export async function generateAnswerOnce(
  question: string,
  context: ContextData
): Promise<string> {
  const client = getGroq()
  const systemPrompt = buildSystemPrompt(context)

  const response = await client.chat.completions.create({
    model: pickModel(context.model),
    max_tokens: 600,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: question },
    ],
  })

  return response.choices[0]?.message?.content || ''
}
