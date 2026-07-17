import { Router } from 'express'
import multer from 'multer'
import { transcribeAudio } from '../services/whisper'
import { getProfile } from '../services/db'
import { authenticate, type AuthRequest } from '../middleware/authenticate'
import type { Request, Response } from 'express'
import type { Language } from '../../shared/types'

const router = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } })

router.post('/', authenticate, upload.single('audio'), async (req: Request, res: Response) => {
  try {
    if (!req.file) { res.status(400).json({ error: 'No audio file provided' }); return }
    const userId = (req as AuthRequest).userId
    const profile = await getProfile(userId)
    const language = (req.body.language as Language) || profile.language || 'en'
    const result = await transcribeAudio(req.file.buffer, language)
    res.json(result)
  } catch (err: any) {
    console.error('[transcribe]', err)
    res.status(500).json({ error: err.message || 'Transcription failed' })
  }
})

export default router
