import { Router } from 'express'
import {
  createSession,
  endSession,
  getSessions,
  getSessionById,
  getProfile,
  updateProfile,
  getApiKeys,
  saveApiKeys,
} from '../services/db'
import { initGroq } from '../services/llm'

const router = Router()

// ─── Sessions ─────────────────────────────────────────────────────────────────

router.post('/sessions/start', (req, res) => {
  try {
    const { jobTitle, company } = req.body
    const sessionId = createSession(jobTitle, company)
    res.json({ sessionId, startedAt: new Date().toISOString() })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/sessions/:id/end', (req, res) => {
  try {
    endSession(Number(req.params.id))
    res.json({ success: true })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/sessions', (_req, res) => {
  try {
    res.json(getSessions())
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/sessions/:id', (req, res) => {
  try {
    const session = getSessionById(Number(req.params.id))
    if (!session) {
      res.status(404).json({ error: 'Session not found' })
      return
    }
    res.json(session)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

// ─── Profile ──────────────────────────────────────────────────────────────────

router.get('/profile', (_req, res) => {
  try {
    res.json(getProfile())
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

router.put('/profile', (req, res) => {
  try {
    updateProfile(req.body)
    res.json(getProfile())
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

// ─── API Keys ─────────────────────────────────────────────────────────────────

router.get('/keys', (_req, res) => {
  try {
    const keys = getApiKeys()
    res.json({
      hasGroq: !!keys.groqKey,
      groqKeyMasked: keys.groqKey ? `gsk_...${keys.groqKey.slice(-4)}` : '',
    })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/keys', (req, res) => {
  try {
    const { groqKey } = req.body
    saveApiKeys(groqKey)

    // Re-initialize Groq client with new key
    const keys = getApiKeys()
    if (keys.groqKey) initGroq(keys.groqKey)

    res.json({ success: true })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

export default router
