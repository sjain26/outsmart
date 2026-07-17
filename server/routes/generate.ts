import { Router } from 'express'
import { generateAnswerOnce } from '../services/llm'
import { getProfile, saveQAPair } from '../services/db'
import { authenticate, type AuthRequest } from '../middleware/authenticate'
import type { Request, Response } from 'express'
import type { GenerateRequest } from '../../shared/types'

const router = Router()

router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    const { question, context, sessionId } = req.body as GenerateRequest

    if (!question?.trim()) { res.status(400).json({ error: 'Question is required' }); return }

    const profile = await getProfile(userId)
    const mergedContext: typeof context = {
      resume:   context?.resume   ?? profile.resumeText,
      jd:       context?.jd       ?? profile.defaultJd,
      language: context?.language ?? profile.language,
      model:    context?.model    ?? profile.preferredModel,
      jobTitle: context?.jobTitle,
      company:  context?.company,
    }

    const startTime = Date.now()
    const answer = await generateAnswerOnce(question, mergedContext)
    const latencyMs = Date.now() - startTime

    if (sessionId) {
      await saveQAPair(userId, { sessionId, question, answer, modelUsed: mergedContext.model, latencyMs })
    }

    res.json({ answer, latencyMs })
  } catch (err: any) {
    console.error('[generate]', err)
    res.status(500).json({ error: err.message || 'Generation failed' })
  }
})

export default router
