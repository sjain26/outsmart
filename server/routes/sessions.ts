import { Router } from 'express'
import {
  createSession, endSession, getSessions, getSessionById,
  getProfile, updateProfile, getApiKeys, saveApiKeys,
} from '../services/db'
import { initGroq, initOpenAI, initAnthropic } from '../services/llm'
import { authenticate, type AuthRequest } from '../middleware/authenticate'
import type { Request, Response } from 'express'

const router = Router()
router.use(authenticate)

// ─── Sessions ─────────────────────────────────────────────────────────────────

router.post('/sessions/start', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    const { jobTitle, company } = req.body
    const sessionId = await createSession(userId, jobTitle, company)
    res.json({ sessionId, startedAt: new Date().toISOString() })
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

router.post('/sessions/:id/end', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    await endSession(userId, req.params.id)
    res.json({ success: true })
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

router.get('/sessions', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    res.json(await getSessions(userId))
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

router.get('/sessions/:id', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    const session = await getSessionById(userId, req.params.id)
    if (!session) { res.status(404).json({ error: 'Session not found' }); return }
    res.json(session)
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

// ─── Profile ──────────────────────────────────────────────────────────────────

router.get('/profile', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    res.json(await getProfile(userId))
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

router.put('/profile', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    await updateProfile(userId, req.body)
    res.json(await getProfile(userId))
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

// ─── API Keys ─────────────────────────────────────────────────────────────────

router.get('/keys', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    const keys = await getApiKeys(userId)
    res.json({
      hasGroq:      !!keys.groqKey,
      groqKeyMasked: keys.groqKey ? `gsk_...${keys.groqKey.slice(-4)}` : '',
      hasOpenAI:    !!keys.openaiKey,
      openaiKeyMasked: keys.openaiKey ? `sk-...${keys.openaiKey.slice(-4)}` : '',
      hasAnthropic: !!keys.anthropicKey,
      anthropicKeyMasked: keys.anthropicKey ? `sk-ant-...${keys.anthropicKey.slice(-4)}` : '',
    })
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

router.post('/keys', async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    const { groqKey, openaiKey, anthropicKey } = req.body
    await saveApiKeys(userId, { groqKey, openaiKey, anthropicKey })

    const keys = await getApiKeys(userId)
    if (keys.groqKey)     initGroq(keys.groqKey)
    if (keys.openaiKey)   initOpenAI(keys.openaiKey)
    if (keys.anthropicKey) initAnthropic(keys.anthropicKey)

    res.json({ success: true })
  } catch (err: any) { res.status(500).json({ error: err.message }) }
})

export default router
