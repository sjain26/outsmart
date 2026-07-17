import { Router } from 'express'
import { createUser, getUserByEmail, getUserById, emailExists, findOrCreateGoogleUser } from '../services/db'
import { hashPassword, verifyPassword, signToken } from '../services/auth'
import { verifyGoogleToken } from '../services/firebaseAdmin'
import { authenticate, type AuthRequest } from '../middleware/authenticate'
import type { Request, Response } from 'express'

const router = Router()

// ─── Google Sign-In ─────────────────────────────────────────────────────────
//
//  Client signs in with Firebase Google popup, sends us the Firebase ID token.
//  We verify it, upsert the user, and mint our own app JWT (same as email/pass).
//

router.post('/google', async (req: Request, res: Response) => {
  try {
    const { idToken } = req.body
    if (!idToken) {
      res.status(400).json({ error: 'Google idToken required hai' })
      return
    }

    const identity = await verifyGoogleToken(idToken)
    const userId = await findOrCreateGoogleUser(identity.name, identity.email, identity.uid)
    const token = signToken(userId)
    const user = await getUserById(userId)

    res.json({ token, user })
  } catch (err: any) {
    console.error('[auth/google]', err)
    res.status(401).json({ error: 'Google sign-in verify nahi hua: ' + err.message })
  }
})

// ─── Register ─────────────────────────────────────────────────────────────────

router.post('/register', async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body

    if (!name?.trim() || !email?.trim() || !password) {
      res.status(400).json({ error: 'Name, email aur password required hain' })
      return
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password kam se kam 6 characters ka hona chahiye' })
      return
    }
    if (await emailExists(email)) {
      res.status(409).json({ error: 'Yeh email already registered hai' })
      return
    }

    const passwordHash = hashPassword(password)
    const userId = await createUser(name.trim(), email, passwordHash)
    const token = signToken(userId)
    const user = await getUserById(userId)

    res.status(201).json({ token, user })
  } catch (err: any) {
    console.error('[auth/register]', err)
    res.status(500).json({ error: err.message })
  }
})

// ─── Login ────────────────────────────────────────────────────────────────────

router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body

    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email aur password required hain' })
      return
    }

    const user = await getUserByEmail(email)
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email ya password' })
      return
    }

    const token = signToken(user.id)
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
    })
  } catch (err: any) {
    console.error('[auth/login]', err)
    res.status(500).json({ error: err.message })
  }
})

// ─── Me ───────────────────────────────────────────────────────────────────────

router.get('/me', authenticate, async (req: Request, res: Response) => {
  try {
    const userId = (req as AuthRequest).userId
    const user = await getUserById(userId)
    if (!user) { res.status(404).json({ error: 'User not found' }); return }
    res.json(user)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

export default router
