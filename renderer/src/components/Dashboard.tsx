import React, { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import { apiFetch } from '../api'
import SessionView from './SessionView'
import ResumeUpload from './ResumeUpload'
import HistoryView from './HistoryView'
import Settings from './Settings'

const TABS = [
  { id: 'session', label: 'Session', icon: '🎙' },
  { id: 'profile', label: 'Profile', icon: '👤' },
  { id: 'history', label: 'History', icon: '📋' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
] as const

export default function Dashboard() {
  const {
    activeTab, setActiveTab,
    setProfile, setApiKeyStatus,
    sessionActive, micActive,
    currentUser, logoutUser,
  } = useAppStore()

  // Load profile + key status on mount
  useEffect(() => {
    apiFetch('/profile').then(r => r.json()).then(setProfile).catch(() => {})
    apiFetch('/keys')
      .then(r => r.json())
      .then(d => setApiKeyStatus(!!d.hasGroq, !!d.hasOpenAI, !!d.hasAnthropic))
      .catch(() => {})
  }, [])

  // Wire up Electron IPC events
  useEffect(() => {
    const api = (window as any).electronAPI
    if (!api) return

    api.on('mic:status', (_e: any, { active }: { active: boolean }) => {
      useAppStore.getState().setMicActive(active)
    })
    api.on('meeting:detected', () => {
      useAppStore.getState().setActiveTab('session')
    })
    api.on('app:ready', () => {
      console.log('[app] Electron ready')
    })
  }, [])

  return (
    <div className="flex flex-col h-screen bg-gray-950 text-gray-100">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-gray-800 bg-gray-950/80 backdrop-blur shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-bold">
            A
          </div>
          <span className="text-sm font-semibold text-gray-200">AIcracker</span>
          {currentUser && (
            <span className="text-xs text-gray-600 hidden sm:inline">{currentUser.name}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {sessionActive && (
            <div className="flex items-center gap-1.5 text-xs">
              <div className={`w-2 h-2 rounded-full ${micActive ? 'bg-emerald-400 animate-pulse' : 'bg-red-500'}`} />
              <span className={micActive ? 'text-emerald-400' : 'text-red-400'}>
                {micActive ? 'Live' : 'Muted'}
              </span>
            </div>
          )}
          {sessionActive && (
            <div className="px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-xs text-emerald-400">
              Active
            </div>
          )}
          <button
            onClick={logoutUser}
            className="text-xs text-gray-600 hover:text-gray-400 px-2 py-1 rounded hover:bg-gray-800 transition-colors"
            title="Logout"
          >
            ↩ Logout
          </button>
        </div>
      </header>

      {/* Tab content */}
      <main className="flex-1 overflow-y-auto">
        {activeTab === 'session'  && <SessionView />}
        {activeTab === 'profile'  && <ResumeUpload />}
        {activeTab === 'history'  && <HistoryView />}
        {activeTab === 'settings' && <Settings />}
      </main>

      {/* Bottom nav */}
      <nav className="flex border-t border-gray-800 bg-gray-950 shrink-0">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 flex flex-col items-center py-2.5 gap-0.5 text-xs transition-colors ${
              activeTab === tab.id
                ? 'text-indigo-400 bg-indigo-950/30'
                : 'text-gray-500 hover:text-gray-400'
            }`}
          >
            <span className="text-base leading-none">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
