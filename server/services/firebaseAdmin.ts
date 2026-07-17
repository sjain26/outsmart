import admin from 'firebase-admin'

// ─── Firebase Admin (verification only) ────────────────────────────────────────
//
//  We only need this to VERIFY Google ID tokens issued by Firebase Auth on the
//  client. verifyIdToken() checks the signature against Google's public certs and
//  validates `aud`/`iss` against the project ID — it does NOT require a service
//  account private key. So a credential-less app initialized with just the
//  projectId is enough. (A service account is only needed for privileged
//  operations like createCustomToken or admin Firestore writes.)
//

const projectId = process.env.FIREBASE_PROJECT_ID || 'parakeet-clone'

const adminApp = admin.apps.length
  ? admin.apps[0]!
  : admin.initializeApp({ projectId })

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
