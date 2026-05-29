import React from 'react'
import Dashboard from './components/Dashboard'
import { useAppStore } from './store/useAppStore'

export default function App() {
  const theme = useAppStore(s => s.theme)

  return (
    <div className={theme === 'light' ? 'light' : ''} style={{ height: '100vh' }}>
      <Dashboard />
    </div>
  )
}
