import Groq from 'groq-sdk'
import OpenAI from 'openai'
import Anthropic from '@anthropic-ai/sdk'
import type { Socket } from 'socket.io'
import { buildSystemPrompt, buildCodingPrompt } from './contextBuilder'
import type { ContextData } from '../../shared/types'

// ─── Clients ──────────────────────────────────────────────────────────────────

let groqClient: Groq | null = null
let openaiClient: OpenAI | null = null
let anthropicClient: Anthropic | null = null

export function initGroq(apiKey: string) { groqClient = new Groq({ apiKey }) }
export function initOpenAI(apiKey: string) { openaiClient = new OpenAI({ apiKey }) }
export function initAnthropic(apiKey: string) { anthropicClient = new Anthropic({ apiKey }) }

function getGroq(): Groq {
  if (!groqClient) {
    const key = process.env.GROQ_API_KEY
    if (key) { groqClient = new Groq({ apiKey: key }); return groqClient }
    throw new Error('Groq not initialized. Set GROQ_API_KEY or save it in Settings.')
  }
  return groqClient
}

// ─── Model constants ──────────────────────────────────────────────────────────

export const GROQ_MODELS = {
  fast:  'llama-3.1-8b-instant',
  smart: 'llama-3.3-70b-versatile',
  code:  'llama-3.3-70b-versatile',
} as const

// ─── Groq streaming (default fallback) ───────────────────────────────────────

async function streamGroq(
  question: string,
  context: ContextData,
  socket: Socket,
  sessionId?: string,
  modelOverride?: string
): Promise<{ fullAnswer: string; latencyMs: number }> {
  const client = getGroq()
  const systemPrompt = buildSystemPrompt(context)
  const groqModel = modelOverride ?? (context.model === 'claude' ? GROQ_MODELS.smart : GROQ_MODELS.fast)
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

// ─── OpenAI streaming ─────────────────────────────────────────────────────────

async function streamOpenAI(
  question: string,
  context: ContextData,
  socket: Socket,
  sessionId?: string
): Promise<{ fullAnswer: string; latencyMs: number }> {
  const client = openaiClient!
  const systemPrompt = buildSystemPrompt(context)
  const startTime = Date.now()
  let fullAnswer = ''

  const stream = await client.chat.completions.create({
    model: 'gpt-4o',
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

// ─── Anthropic streaming ──────────────────────────────────────────────────────

async function streamAnthropic(
  question: string,
  context: ContextData,
  socket: Socket,
  sessionId?: string
): Promise<{ fullAnswer: string; latencyMs: number }> {
  const client = anthropicClient!
  const systemPrompt = buildSystemPrompt(context)
  const startTime = Date.now()
  let fullAnswer = ''

  const stream = client.messages.stream({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 600,
    system: systemPrompt,
    messages: [{ role: 'user', content: question }],
  })

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      const token = (event.delta as any).text || ''
      if (token) {
        fullAnswer += token
        socket.emit('llm:stream-chunk', { token, sessionId })
      }
    }
  }
  await stream.finalMessage()

  const latencyMs = Date.now() - startTime
  socket.emit('llm:stream-done', { fullAnswer, latencyMs, sessionId })
  return { fullAnswer, latencyMs }
}

// ─── Main export: provider routing with Groq fallback ────────────────────────

export async function streamAnswer(
  question: string,
  context: ContextData,
  socket: Socket,
  sessionId?: string
): Promise<{ fullAnswer: string; latencyMs: number }> {
  if (context.model === 'gpt4o' && openaiClient) {
    return streamOpenAI(question, context, socket, sessionId)
  }
  if (context.model === 'claude' && anthropicClient) {
    return streamAnthropic(question, context, socket, sessionId)
  }
  return streamGroq(question, context, socket, sessionId)
}

// ─── Coding mode — GPT-4o Vision if available, else Groq text fallback ───────

export async function analyzeCodeQuestion(
  screenshotBase64: string,
  language: string,
  context: ContextData,
  socket: Socket,
  sessionId?: string
): Promise<{ fullAnswer: string; latencyMs: number }> {
  if (openaiClient) {
    const startTime = Date.now()
    let fullAnswer = ''

    const stream = await openaiClient.chat.completions.create({
      model: 'gpt-4o',
      stream: true,
      max_tokens: 1000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:image/png;base64,${screenshotBase64}` } },
            { type: 'text', text: buildCodingPrompt(language) },
          ],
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

  // Groq fallback — no vision, ask user to describe the problem
  return streamGroq(
    `${buildCodingPrompt(language)}\n\n[Screenshot capture hua lekin vision available nahi — user se problem text paste karwao]`,
    { ...context, model: 'gpt4o' },
    socket,
    sessionId,
    GROQ_MODELS.code
  )
}

// ─── Non-streaming helper ─────────────────────────────────────────────────────

export async function generateAnswerOnce(
  question: string,
  context: ContextData
): Promise<string> {
  if (context.model === 'gpt4o' && openaiClient) {
    const response = await openaiClient.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 600,
      messages: [
        { role: 'system', content: buildSystemPrompt(context) },
        { role: 'user', content: question },
      ],
    })
    return response.choices[0]?.message?.content || ''
  }

  if (context.model === 'claude' && anthropicClient) {
    const response = await anthropicClient.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 600,
      system: buildSystemPrompt(context),
      messages: [{ role: 'user', content: question }],
    })
    return (response.content[0] as any)?.text || ''
  }

  const client = getGroq()
  const response = await client.chat.completions.create({
    model: context.model === 'claude' ? GROQ_MODELS.smart : GROQ_MODELS.fast,
    max_tokens: 600,
    messages: [
      { role: 'system', content: buildSystemPrompt(context) },
      { role: 'user', content: question },
    ],
  })
  return response.choices[0]?.message?.content || ''
}
