import { initializeApp, getApps } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey:            process.env.FIREBASE_API_KEY            || 'AIzaSyDtJKm1mePhVYaJ8eMdeej2o6xukkCeP0o',
  authDomain:        process.env.FIREBASE_AUTH_DOMAIN        || 'parakeet-clone.firebaseapp.com',
  projectId:         process.env.FIREBASE_PROJECT_ID         || 'parakeet-clone',
  storageBucket:     process.env.FIREBASE_STORAGE_BUCKET     || 'parakeet-clone.firebasestorage.app',
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '989917048291',
  appId:             process.env.FIREBASE_APP_ID             || '1:989917048291:web:0422302aa6448bad0f04d6',
}

// Singleton — don't re-initialize if already done (tsx watch hot-reload)
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig)

export const db = getFirestore(app)
