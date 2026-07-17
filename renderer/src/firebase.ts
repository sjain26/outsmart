import { initializeApp, getApps } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'

// Firebase *web* config is public by design (safe to ship in the client).
// Must match the server's project so ID tokens verify.
const firebaseConfig = {
  apiKey:            'AIzaSyDtJKm1mePhVYaJ8eMdeej2o6xukkCeP0o',
  authDomain:        'parakeet-clone.firebaseapp.com',
  projectId:         'parakeet-clone',
  storageBucket:     'parakeet-clone.firebasestorage.app',
  messagingSenderId: '989917048291',
  appId:             '1:989917048291:web:0422302aa6448bad0f04d6',
}

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const googleProvider = new GoogleAuthProvider()
