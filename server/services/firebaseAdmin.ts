import admin from 'firebase-admin'
import fs from 'fs'
import path from 'path'

// ─── Firebase Admin (privileged — bypasses Firestore security rules) ────────────
//
//  With a service account, the Admin SDK reads/writes Firestore with full
//  privileges regardless of security rules. That lets us lock the rules to
//  deny-all for public clients while the trusted server keeps working.
//
//  Credential source (first that exists wins):
//    1. FIREBASE_SERVICE_ACCOUNT   — full JSON string (use this on Render)
//    2. GOOGLE_APPLICATION_CREDENTIALS — path to a JSON file
//    3. server/serviceAccountKey.json  — local dev file (gitignored)
//
//  If none is found, we fall back to a credential-less app (projectId only):
//  ID-token verification still works, but Firestore admin writes will fail —
//  a clear signal that the service account isn't wired up.
//

const projectId = process.env.FIREBASE_PROJECT_ID || 'parakeet-clone'

function loadServiceAccount(): admin.ServiceAccount | undefined {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (raw?.trim()) {
    try {
      return JSON.parse(raw) as admin.ServiceAccount
    } catch {
      console.error('[firebaseAdmin] FIREBASE_SERVICE_ACCOUNT is set but not valid JSON')
    }
  }

  // Try each candidate path; use the first that actually exists. (A stale
  // GOOGLE_APPLICATION_CREDENTIALS pointing at a missing file must not win.)
  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.join(process.cwd(), 'server', 'serviceAccountKey.json'),
  ].filter((p): p is string => !!p?.trim())

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as admin.ServiceAccount
    } catch {
      console.error(`[firebaseAdmin] Failed to read/parse service account at ${filePath}`)
    }
  }

  return undefined
}

const serviceAccount = loadServiceAccount()

const adminApp = admin.apps.length
  ? admin.apps[0]!
  : admin.initializeApp(
      serviceAccount
        ? { credential: admin.credential.cert(serviceAccount), projectId }
        : { projectId }
    )

if (serviceAccount) {
  console.log('[firebaseAdmin] service account loaded — Firestore admin access enabled')
} else {
  console.warn('[firebaseAdmin] no service account — Firestore writes will fail (token verify still works)')
}

export const adminDb = admin.firestore(adminApp)
export const FieldValue = admin.firestore.FieldValue
export const Timestamp = admin.firestore.Timestamp

export interface GoogleIdentity {
  uid: string
  email: string
  name: string
}

export async function verifyGoogleToken(idToken: string): Promise<GoogleIdentity> {
  const decoded = await admin.auth(adminApp).verifyIdToken(idToken)
  const email = decoded.email
  if (!email) throw new Error('Google account has no email')
  return {
    uid: decoded.uid,
    email,
    name: (decoded.name as string) || email.split('@')[0],
  }
}
