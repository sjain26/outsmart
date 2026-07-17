import React, { useEffect, useState } from 'react'
import Dashboard from './components/Dashboard'
import AuthScreen from './components/AuthScreen'
import { useAppStore } from './store/useAppStore'
import { BASE } from './api'

export default function App() {
  const { theme, isAuthenticated, loginUser } = useAppStore()
  const [restoring, setRestoring] = useState(true)

  // Restore session from localStorage on startup
  useEffect(() => {
    const token = localStorage.getItem('auth_token')
    if (!token) {
      setRestoring(false)
      return
    }

    fetch(`${BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : null)
      .then(user => {
        if (user?.id) loginUser(token, user)
      })
      .catch(() => {})
      .finally(() => setRestoring(false))
  }, [])

  if (restoring) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="text-gray-600 text-sm">Loading…</div>
      </div>
    )
  }

  return (
    <div className={theme === 'light' ? 'light' : ''} style={{ height: '100vh' }}>
      {isAuthenticated ? <Dashboard /> : <AuthScreen />}
    </div>
  )
}
