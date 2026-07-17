import Groq from 'groq-sdk'
import fs from 'fs'
import path from 'path'
import os from 'os'
import type { TranscriptResult, Language } from '../../shared/types'

let groqClient: Groq | null = null

export function initWhisperGroq(apiKey: string) {
  groqClient = new Groq({ apiKey })
}

function getClient(): Groq {
  if (!groqClient) {
    const key = process.env.GROQ_API_KEY
    if (key) { groqClient = new Groq({ apiKey: key }); return groqClient }
    throw new Error('Groq not initialized. Set GROQ_API_KEY.')
  }
  return groqClient
}

// In an interview, almost everything the interviewer says is worth answering.
// We skip only very short filler phrases.
const SKIP_PHRASES = [
  'okay', 'ok', 'sure', 'great', 'alright', 'right', 'yes', 'no',
  'good', 'nice', 'perfect', 'sounds good', 'thank you', 'thanks',
  'i see', 'got it', 'understood', 'mm', 'hmm', 'uh huh',
]

export function detectQuestion(text: string): boolean {
  const lower = text.trim().toLowerCase()
  if (lower.length < 8) return false                          // too short — skip
  if (SKIP_PHRASES.some(p => lower === p)) return false       // pure filler — skip
  return true                                                 // everything else → answer
}

export async function transcribeAudio(
  audioBuffer: Buffer,
  language: Language = 'en',
  mimeType: string = 'audio/webm'
): Promise<TranscriptResult> {
  const client = getClient()

  // Map mimeType to file extension Groq accepts
  let ext = '.webm'
  if (mimeType.includes('wav'))  ext = '.wav'
  else if (mimeType.includes('mp4') || mimeType.includes('mpeg')) ext = '.mp4'
  else if (mimeType.includes('ogg')) ext = '.ogg'
  else if (mimeType.includes('mp3')) ext = '.mp3'

  const tmpPath = path.join(os.tmpdir(), `aicracker-${Date.now()}${ext}`)
  fs.writeFileSync(tmpPath, audioBuffer)

  console.log(`[whisper] transcribing ${(audioBuffer.length / 1024).toFixed(1)}KB ${ext} (lang: ${language})`)

  try {
    // Note: verbose_json without timestamp_granularities — Groq whisper-large-v3-turbo
    // does NOT support word-level timestamps via API
    const response = await client.audio.transcriptions.create({
      file: fs.createReadStream(tmpPath) as any,
      model: 'whisper-large-v3',
      language,
      response_format: 'json',
      temperature: 0,
      prompt: 'This is a job interview conversation. The interviewer is asking questions about work experience, skills, and background.',
    })

    const text = (response as any).text?.trim() || ''
    console.log(`[whisper] result: "${text.slice(0, 80)}${text.length > 80 ? '…' : ''}"`)

    return {
      text,
      words: [],
      isQuestion: detectQuestion(text),
      language,
    }
  } catch (err: any) {
    console.error('[whisper] Groq error:', err.message)
    throw err
  } finally {
    try { fs.unlinkSync(tmpPath) } catch {}
  }
}
