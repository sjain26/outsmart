import React, { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '../store/useAppStore'
import ReactMarkdown from 'react-markdown'
import type { Session } from '@shared/types'

const API = 'http://localhost:3001/api'

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  })
}

function formatDur(s?: number) {
  if (!s) return '—'
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`
}

export default function HistoryView() {
  const { sessions, setSessions, sessionActive, sessionId } = useAppStore()
  const [selected, setSelected] = useState<Session | null>(null)
  const [loading, setLoading] = useState(false)
  const [liveQAs, setLiveQAs] = useState<Session['qaPairs']>([])

  const loadSessions = useCallback(() => {
    fetch(`${API}/sessions`).then(r => r.json()).then(setSessions).catch(() => {})
  }, [setSessions])

  useEffect(() => {
    loadSessions()
  }, [loadSessions])

  // Refresh sessions list when active session ends
  useEffect(() => {
    if (!sessionActive) { loadSessions(); setLiveQAs([]) }
  }, [sessionActive, loadSessions])

  // Poll current session Q&A while active
  useEffect(() => {
    if (!sessionActive || !sessionId) return
    const poll = setInterval(async () => {
      try {
        const data = await fetch(`${API}/sessions/${sessionId}`).then(r => r.json())
        setLiveQAs(data.qaPairs || [])
      } catch {}
    }, 3000)
    return () => clearInterval(poll)
  }, [sessionActive, sessionId])

  const loadSession = async (id: number) => {
    setLoading(true)
    try {
      const s = await fetch(`${API}/sessions/${id}`).then(r => r.json())
      setSelected(s)
    } finally {
      setLoading(false)
    }
  }

  const exportSession = (s: Session) => {
    const lines = [
      `Interview Session — ${formatDate(s.startedAt)}`,
      s.jobTitle ? `Role: ${s.jobTitle}` : '',
      s.company  ? `Company: ${s.company}` : '',
      `Duration: ${formatDur(s.durationSeconds)}`,
      '', '─'.repeat(50), '',
      ...(s.qaPairs || []).flatMap(qa => [
        `Q: ${qa.question}`, '',
        `A: ${qa.answer}`, '',
        `[${qa.modelUsed} · ${qa.latencyMs}ms]`, '',
        '─'.repeat(30), '',
      ]),
    ]
    const blob = new Blob([lines.filter(Boolean).join('\n')], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `interview-${s.id}.txt`
    a.click()
  }

  // ── Live session view ────────────────────────────────────────────────────
  if (sessionActive && sessionId) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b border-gray-800 flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-sm font-medium text-emerald-400">Live Session</span>
          <span className="text-xs text-gray-500 ml-auto">#{sessionId}</span>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {liveQAs?.length === 0 && (
            <div className="text-center text-gray-600 text-sm py-8">
              Interviewer ke bolne ka intezaar hai…
            </div>
          )}
          {(liveQAs || []).map((qa, i) => (
            <QACard key={qa.id ?? i} qa={qa} />
          ))}
        </div>
      </div>
    )
  }

  // ── Session detail view ─────────────────────────────────────────────────
  if (selected) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center gap-2 p-4 border-b border-gray-800 flex-shrink-0">
          <button onClick={() => setSelected(null)} className="btn btn-ghost text-sm px-2 py-1">← Back</button>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-gray-200 truncate">
              {selected.jobTitle
                ? `${selected.jobTitle}${selected.company ? ` @ ${selected.company}` : ''}`
                : 'Interview Session'}
            </div>
            <div className="text-xs text-gray-500 mt-0.5">
              {formatDate(selected.startedAt)} · {formatDur(selected.durationSeconds)} · {selected.qaPairs?.length ?? 0} Q&As
            </div>
          </div>
          <button onClick={() => exportSession(selected)} className="btn btn-ghost text-xs px-3 py-1.5">
            ↓ Export
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading && <div className="text-gray-500 text-sm">Loading…</div>}
          {(selected.qaPairs || []).length === 0 && !loading && (
            <div className="text-gray-600 text-sm text-center py-8">Is session mein koi Q&A record nahi hua</div>
          )}
          {(selected.qaPairs || []).map((qa, i) => (
            <QACard key={qa.id ?? i} qa={qa} />
          ))}
        </div>
      </div>
    )
  }

  // ── Sessions list ────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800 flex-shrink-0">
        <span className="text-xs text-gray-500 uppercase tracking-wider font-semibold">
          Sessions ({sessions.length})
        </span>
        <button onClick={loadSessions} className="text-xs text-gray-600 hover:text-gray-400">↻ Refresh</button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {sessions.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-gray-600 py-12">
            <div className="text-4xl">📋</div>
            <div className="text-sm">Koi session nahi — pehle interview shuru karo</div>
          </div>
        )}

        {sessions.map(s => (
          <button key={s.id} onClick={() => loadSession(s.id)}
            className="w-full text-left px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-200 truncate">
                  {s.jobTitle
                    ? `${s.jobTitle}${s.company ? ` @ ${s.company}` : ''}`
                    : `Session #${s.id}`}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">{formatDate(s.startedAt)}</div>
              </div>
              <div className="text-right flex-shrink-0">
                <div className="text-xs text-gray-500">{formatDur(s.durationSeconds)}</div>
                <div className="text-xs text-indigo-400 mt-0.5">→</div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Q&A card component ──────────────────────────────────────────────────────
function QACard({ qa }: { qa: NonNullable<Session['qaPairs']>[number] }) {
  const [expanded, setExpanded] = useState(true)

  return (
    <div className="rounded-xl border border-gray-800/60 overflow-hidden">
      {/* Question */}
      <div className="px-3 py-2.5 bg-indigo-950/30 border-b border-indigo-900/30">
        <div className="flex items-center gap-2">
          <span className="text-indigo-400 text-sm">❓</span>
          <p className="text-sm text-gray-200 flex-1 leading-snug">{qa.question}</p>
          <button onClick={() => setExpanded(v => !v)}
            className="text-xs text-gray-600 hover:text-gray-400 flex-shrink-0 ml-1">
            {expanded ? '▲' : '▼'}
          </button>
        </div>
      </div>

      {/* Answer */}
      {expanded && (
        <div className="px-3 py-2.5 bg-gray-900/30">
          <div className="prose prose-invert prose-sm max-w-none text-sm text-gray-300">
            <ReactMarkdown
              components={{
                p: ({ children }) => <p className="mb-1.5 last:mb-0 leading-relaxed">{children}</p>,
                ul: ({ children }) => <ul className="list-disc pl-4 mb-1.5 space-y-0.5">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal pl-4 mb-1.5">{children}</ol>,
                li: ({ children }) => <li className="leading-snug">{children}</li>,
                strong: ({ children }) => <strong className="text-white">{children}</strong>,
                code: ({ children, className }) =>
                  className ? (
                    <code className="block bg-black/40 text-cyan-300 text-xs p-2 rounded my-1 font-mono overflow-x-auto">{children}</code>
                  ) : (
                    <code className="bg-white/10 text-cyan-300 text-[11px] px-1 rounded font-mono">{children}</code>
                  ),
              }}
            >
              {qa.answer}
            </ReactMarkdown>
          </div>
          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-gray-800/40">
            <span className="text-[10px] text-gray-600">{qa.modelUsed}</span>
            <span className="text-[10px] text-gray-700">·</span>
            <span className="text-[10px] text-gray-600">{qa.latencyMs}ms</span>
            <span className="text-[10px] text-gray-700 ml-auto">
              {new Date(qa.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
