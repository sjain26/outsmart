import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, addDoc,
  query, where, orderBy, limit, serverTimestamp, Timestamp,
} from 'firebase/firestore'
import crypto from 'crypto'
import { db } from './firebase'
import type { UserProfile, Session, QAPair, AIModel, Language, OverlayPosition } from '../../shared/types'

// ─── Encryption (API keys still encrypted before storing in Firestore) ─────────

function deriveKey(): Buffer {
  const secret = process.env.SECRET_KEY || 'ai-cracker-default-secret-key-32'
  const salt = process.env.ENCRYPTION_SALT || 'ai-cracker-salt-32chars-here!!!!'
  return crypto.scryptSync(secret, salt, 32)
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

function tsToISO(ts: any): string {
  if (!ts) return new Date().toISOString()
  if (ts instanceof Timestamp) return ts.toDate().toISOString()
  if (ts?.toDate) return ts.toDate().toISOString()
  return new Date().toISOString()
}

// ─── Firestore collection paths ───────────────────────────────────────────────
//
//  users/{userId}                      — profile + auth
//  users/{userId}/apiKeys/default      — encrypted provider keys
//  users/{userId}/sessions/{sessionId} — interview sessions
//  users/{userId}/sessions/{sessionId}/qaPairs/{id} — Q&A
//

// ─── Auth / User management ───────────────────────────────────────────────────

export async function createUser(name: string, email: string, passwordHash: string): Promise<string> {
  const userId = crypto.randomUUID()

  await setDoc(doc(db, 'users', userId), {
    name,
    email: email.toLowerCase().trim(),
    passwordHash,
    resumeText: '',
    defaultJd: '',
    preferredModel: 'gpt4o',
    overlayPosition: 'top-right',
    overlayOpacity: 0.85,
    language: 'en',
    credits: 10,
    createdAt: serverTimestamp(),
  })

  // Empty API keys doc
  await setDoc(doc(db, 'users', userId, 'apiKeys', 'default'), {
    groqKeyEncrypted: '',
    openaiKeyEncrypted: '',
    anthropicKeyEncrypted: '',
  })

  return userId
}

export async function findOrCreateGoogleUser(name: string, email: string, googleUid: string): Promise<string> {
  const existing = await getUserByEmail(email)
  if (existing) return existing.id

  const userId = crypto.randomUUID()

  await setDoc(doc(db, 'users', userId), {
    name,
    email: email.toLowerCase().trim(),
    passwordHash: '',          // Google users have no password
    authProvider: 'google',
    googleUid,
    resumeText: '',
    defaultJd: '',
    preferredModel: 'gpt4o',
    overlayPosition: 'top-right',
    overlayOpacity: 0.85,
    language: 'en',
    credits: 10,
    createdAt: serverTimestamp(),
  })

  await setDoc(doc(db, 'users', userId, 'apiKeys', 'default'), {
    groqKeyEncrypted: '',
    openaiKeyEncrypted: '',
    anthropicKeyEncrypted: '',
  })

  return userId
}

export async function getUserByEmail(email: string): Promise<any> {
  const q = query(
    collection(db, 'users'),
    where('email', '==', email.toLowerCase().trim()),
    limit(1)
  )
  const snap = await getDocs(q)
  if (snap.empty) return null
  const d = snap.docs[0]
  return { id: d.id, ...d.data() }
}

export async function getUserById(userId: string): Promise<any> {
  const snap = await getDoc(doc(db, 'users', userId))
  if (!snap.exists()) return null
  const d = snap.data()!
  return {
    id: snap.id,
    name: d.name,
    email: d.email,
    credits: d.credits,
    createdAt: tsToISO(d.createdAt),
  }
}

export async function emailExists(email: string): Promise<boolean> {
  const q = query(
    collection(db, 'users'),
    where('email', '==', email.toLowerCase().trim()),
    limit(1)
  )
  const snap = await getDocs(q)
  return !snap.empty
}

// ─── User Profile ─────────────────────────────────────────────────────────────

export async function getProfile(userId: string): Promise<UserProfile> {
  const snap = await getDoc(doc(db, 'users', userId))
  if (!snap.exists()) throw new Error('User not found')
  const d = snap.data()!
  return {
    id: snap.id,
    name: d.name || 'User',
    email: d.email || '',
    resumeText: d.resumeText || '',
    defaultJd: d.defaultJd || '',
    preferredModel: (d.preferredModel || 'gpt4o') as AIModel,
    overlayPosition: (d.overlayPosition || 'top-right') as OverlayPosition,
    overlayOpacity: d.overlayOpacity ?? 0.85,
    language: (d.language || 'en') as Language,
    credits: d.credits ?? 10,
    createdAt: tsToISO(d.createdAt),
  }
}

export async function updateProfile(
  userId: string,
  profile: Partial<Omit<UserProfile, 'id' | 'email' | 'createdAt'>>
): Promise<void> {
  const data: Record<string, any> = {}
  if (profile.name !== undefined)            data.name = profile.name
  if (profile.resumeText !== undefined)      data.resumeText = profile.resumeText
  if (profile.defaultJd !== undefined)       data.defaultJd = profile.defaultJd
  if (profile.preferredModel !== undefined)  data.preferredModel = profile.preferredModel
  if (profile.overlayPosition !== undefined) data.overlayPosition = profile.overlayPosition
  if (profile.overlayOpacity !== undefined)  data.overlayOpacity = profile.overlayOpacity
  if (profile.language !== undefined)        data.language = profile.language
  if (profile.credits !== undefined)         data.credits = profile.credits
  if (Object.keys(data).length === 0) return
  await updateDoc(doc(db, 'users', userId), data)
}

export async function decrementCredits(userId: string): Promise<number> {
  const snap = await getDoc(doc(db, 'users', userId))
  const current = snap.data()?.credits ?? 0
  const next = Math.max(0, current - 1)
  await updateDoc(doc(db, 'users', userId), { credits: next })
  return next
}

// ─── API Keys ─────────────────────────────────────────────────────────────────

export async function getApiKeys(userId: string): Promise<{ groqKey: string; openaiKey: string; anthropicKey: string }> {
  const snap = await getDoc(doc(db, 'users', userId, 'apiKeys', 'default'))
  if (!snap.exists()) return { groqKey: '', openaiKey: '', anthropicKey: '' }
  const d = snap.data()!
  return {
    groqKey:     d.groqKeyEncrypted     ? decrypt(d.groqKeyEncrypted)     : '',
    openaiKey:   d.openaiKeyEncrypted   ? decrypt(d.openaiKeyEncrypted)   : '',
    anthropicKey: d.anthropicKeyEncrypted ? decrypt(d.anthropicKeyEncrypted) : '',
  }
}

export async function saveApiKeys(
  userId: string,
  keys: { groqKey?: string; openaiKey?: string; anthropicKey?: string }
): Promise<void> {
  const data: Record<string, any> = {}
  if (keys.groqKey !== undefined)      data.groqKeyEncrypted      = encrypt(keys.groqKey)
  if (keys.openaiKey !== undefined)    data.openaiKeyEncrypted    = encrypt(keys.openaiKey)
  if (keys.anthropicKey !== undefined) data.anthropicKeyEncrypted = encrypt(keys.anthropicKey)
  if (Object.keys(data).length === 0) return
  await setDoc(doc(db, 'users', userId, 'apiKeys', 'default'), data, { merge: true })
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export async function createSession(userId: string, jobTitle?: string, company?: string): Promise<string> {
  const ref = await addDoc(collection(db, 'users', userId, 'sessions'), {
    startedAt: serverTimestamp(),
    endedAt: null,
    jobTitle: jobTitle || null,
    company: company || null,
    durationSeconds: null,
  })
  return ref.id
}

export async function endSession(userId: string, sessionId: string): Promise<void> {
  const docRef = doc(db, 'users', userId, 'sessions', sessionId)
  const snap = await getDoc(docRef)
  if (!snap.exists()) return

  const startedAt = snap.data()!.startedAt?.toDate?.() || new Date()
  const durationSeconds = Math.floor((Date.now() - startedAt.getTime()) / 1000)

  await updateDoc(docRef, {
    endedAt: serverTimestamp(),
    durationSeconds,
  })
}

export async function getSessions(userId: string): Promise<Session[]> {
  const q = query(
    collection(db, 'users', userId, 'sessions'),
    orderBy('startedAt', 'desc'),
    limit(50)
  )
  const snap = await getDocs(q)
  return snap.docs.map(d => {
    const data = d.data()
    return {
      id: d.id,
      startedAt: tsToISO(data.startedAt),
      endedAt: data.endedAt ? tsToISO(data.endedAt) : undefined,
      jobTitle: data.jobTitle,
      company: data.company,
      durationSeconds: data.durationSeconds,
    }
  })
}

export async function getSessionById(userId: string, sessionId: string): Promise<Session | null> {
  const sessionRef = doc(db, 'users', userId, 'sessions', sessionId)
  const sessionSnap = await getDoc(sessionRef)
  if (!sessionSnap.exists()) return null

  const d = sessionSnap.data()!
  const qSnap = await getDocs(
    query(collection(db, 'users', userId, 'sessions', sessionId, 'qaPairs'), orderBy('timestamp', 'asc'))
  )

  return {
    id: sessionSnap.id,
    startedAt: tsToISO(d.startedAt),
    endedAt: d.endedAt ? tsToISO(d.endedAt) : undefined,
    jobTitle: d.jobTitle,
    company: d.company,
    durationSeconds: d.durationSeconds,
    qaPairs: qSnap.docs.map(q => {
      const qd = q.data()
      return {
        id: q.id,
        sessionId: sessionSnap.id,
        question: qd.question,
        answer: qd.answer,
        modelUsed: qd.modelUsed as AIModel,
        latencyMs: qd.latencyMs,
        timestamp: tsToISO(qd.timestamp),
      }
    }),
  }
}

// ─── QA Pairs ─────────────────────────────────────────────────────────────────

export async function saveQAPair(
  userId: string,
  pair: Omit<QAPair, 'id' | 'timestamp'>
): Promise<string> {
  const ref = await addDoc(
    collection(db, 'users', userId, 'sessions', pair.sessionId, 'qaPairs'),
    {
      question: pair.question,
      answer: pair.answer,
      modelUsed: pair.modelUsed,
      latencyMs: pair.latencyMs,
      timestamp: serverTimestamp(),
    }
  )
  return ref.id
}
