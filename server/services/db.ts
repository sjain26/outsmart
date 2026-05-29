import { Database } from 'node-sqlite3-wasm'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import { machineIdSync } from 'node-machine-id'
import type { UserProfile, Session, QAPair, AIModel, Language, OverlayPosition } from '../../shared/types'

// ─── Database setup ───────────────────────────────────────────────────────────

const DB_DIR = process.env.DB_DIR || path.join(process.cwd(), 'data')
const DB_PATH = path.join(DB_DIR, 'interview-copilot.db')

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true })
}

// node-sqlite3-wasm uses a .lock dir as a file lock; clean up stale locks on start
const LOCK_DIR = `${DB_PATH}.lock`
if (fs.existsSync(LOCK_DIR)) {
  try { fs.rmdirSync(LOCK_DIR) } catch {}
}

const db = new Database(DB_PATH)
// node-sqlite3-wasm uses exec() for PRAGMA (no pragma() method)
db.exec('PRAGMA journal_mode = WAL')
db.exec('PRAGMA foreign_keys = ON')

// ─── Schema ───────────────────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    resume_text TEXT DEFAULT '',
    default_jd TEXT DEFAULT '',
    preferred_model TEXT DEFAULT 'gpt4o',
    overlay_position TEXT DEFAULT 'top-right',
    overlay_opacity REAL DEFAULT 0.85,
    language TEXT DEFAULT 'en',
    credits INTEGER DEFAULT 3,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    ended_at DATETIME,
    job_title TEXT,
    company TEXT,
    duration_seconds INTEGER
  );

  CREATE TABLE IF NOT EXISTS qa_pairs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    model_used TEXT NOT NULL,
    latency_ms INTEGER DEFAULT 0,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    id INTEGER PRIMARY KEY,
    groq_key_encrypted TEXT,
    openai_key_encrypted TEXT,
    anthropic_key_encrypted TEXT
  );
`)

// Seed default rows (no ? params — use literal SQL, no args to .get())
const existingUser = db.prepare('SELECT id FROM users WHERE id = 1').get()
if (!existingUser) {
  db.prepare('INSERT INTO users (id) VALUES (1)').run()
}
const existingKeys = db.prepare('SELECT id FROM api_keys WHERE id = 1').get()
if (!existingKeys) {
  db.prepare('INSERT INTO api_keys (id) VALUES (1)').run()
}

// ─── Encryption ───────────────────────────────────────────────────────────────

function deriveKey(): Buffer {
  const machineId = machineIdSync(true)
  const salt = process.env.ENCRYPTION_SALT || 'interview-copilot-salt-32chars!!'
  return crypto.scryptSync(machineId, salt, 32)
}

function encrypt(text: string): string {
  if (!text) return ''
  const key = deriveKey()
  const iv = crypto.randomBytes(16)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return [iv.toString('hex'), authTag.toString('hex'), encrypted.toString('hex')].join(':')
}

function decrypt(data: string): string {
  if (!data) return ''
  try {
    const [ivHex, authTagHex, encryptedHex] = data.split(':')
    const key = deriveKey()
    const iv = Buffer.from(ivHex, 'hex')
    const authTag = Buffer.from(authTagHex, 'hex')
    const encrypted = Buffer.from(encryptedHex, 'hex')
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)
    return decipher.update(encrypted).toString('utf8') + decipher.final('utf8')
  } catch {
    return ''
  }
}

// ─── User Profile ─────────────────────────────────────────────────────────────

export function getProfile(): UserProfile {
  const row = db.prepare('SELECT * FROM users WHERE id = 1').get() as any
  return {
    id: row.id,
    resumeText: row.resume_text || '',
    defaultJd: row.default_jd || '',
    preferredModel: (row.preferred_model || 'gpt4o') as AIModel,
    overlayPosition: (row.overlay_position || 'top-right') as OverlayPosition,
    overlayOpacity: row.overlay_opacity ?? 0.85,
    language: (row.language || 'en') as Language,
    credits: row.credits ?? 3,
    createdAt: row.created_at,
  }
}

export function updateProfile(profile: Partial<Omit<UserProfile, 'id' | 'createdAt'>>) {
  const fields: string[] = []
  const values: any[] = []

  if (profile.resumeText !== undefined) { fields.push('resume_text = ?'); values.push(profile.resumeText) }
  if (profile.defaultJd !== undefined) { fields.push('default_jd = ?'); values.push(profile.defaultJd) }
  if (profile.preferredModel !== undefined) { fields.push('preferred_model = ?'); values.push(profile.preferredModel) }
  if (profile.overlayPosition !== undefined) { fields.push('overlay_position = ?'); values.push(profile.overlayPosition) }
  if (profile.overlayOpacity !== undefined) { fields.push('overlay_opacity = ?'); values.push(profile.overlayOpacity) }
  if (profile.language !== undefined) { fields.push('language = ?'); values.push(profile.language) }
  if (profile.credits !== undefined) { fields.push('credits = ?'); values.push(profile.credits) }

  if (fields.length === 0) return
  values.push(1)
  db.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).run(values)
}

export function decrementCredits(): number {
  db.prepare('UPDATE users SET credits = MAX(0, credits - 1) WHERE id = 1').run()
  const row = db.prepare('SELECT credits FROM users WHERE id = 1').get() as any
  return row.credits
}

// ─── API Keys ─────────────────────────────────────────────────────────────────

export function getApiKeys(): { groqKey: string } {
  const row = db.prepare('SELECT * FROM api_keys WHERE id = 1').get() as any
  return {
    groqKey: row?.groq_key_encrypted ? decrypt(row.groq_key_encrypted) : '',
  }
}

export function saveApiKeys(groqKey?: string) {
  if (groqKey === undefined) return
  db.prepare('UPDATE api_keys SET groq_key_encrypted = ? WHERE id = 1').run([encrypt(groqKey)])
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export function createSession(jobTitle?: string, company?: string): number {
  const result = db.prepare(
    'INSERT INTO sessions (job_title, company) VALUES (?, ?)'
  ).run([jobTitle || null, company || null])
  return result.lastInsertRowid as number
}

export function endSession(sessionId: number) {
  db.prepare(`
    UPDATE sessions
    SET ended_at = datetime('now'),
        duration_seconds = CAST((julianday('now') - julianday(started_at)) * 86400 AS INTEGER)
    WHERE id = ?
  `).run([sessionId])
}

export function getSessions(): Session[] {
  const rows = db.prepare(`
    SELECT s.*
    FROM sessions s
    ORDER BY s.started_at DESC
    LIMIT 50
  `).all() as any[]

  return rows.map(row => ({
    id: row.id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    jobTitle: row.job_title,
    company: row.company,
    durationSeconds: row.duration_seconds,
  }))
}

export function getSessionById(sessionId: number): Session | null {
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as any
  if (!row) return null

  const qaPairs = db.prepare(
    'SELECT * FROM qa_pairs WHERE session_id = ? ORDER BY timestamp ASC'
  ).all(sessionId) as any[]

  return {
    id: row.id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    jobTitle: row.job_title,
    company: row.company,
    durationSeconds: row.duration_seconds,
    qaPairs: qaPairs.map(q => ({
      id: q.id,
      sessionId: q.session_id,
      question: q.question,
      answer: q.answer,
      modelUsed: q.model_used as AIModel,
      latencyMs: q.latency_ms,
      timestamp: q.timestamp,
    })),
  }
}

// ─── QA Pairs ─────────────────────────────────────────────────────────────────

export function saveQAPair(pair: Omit<QAPair, 'id' | 'timestamp'>): number {
  const result = db.prepare(`
    INSERT INTO qa_pairs (session_id, question, answer, model_used, latency_ms)
    VALUES (?, ?, ?, ?, ?)
  `).run([pair.sessionId, pair.question, pair.answer, pair.modelUsed, pair.latencyMs])
  return result.lastInsertRowid as number
}

export default db
