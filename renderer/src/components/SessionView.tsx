import React, { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { useAudioCapture } from '../hooks/useAudioCapture'
import { useLLMStream } from '../hooks/useLLMStream'
import ReactMarkdown from 'react-markdown'

const API = 'http://localhost:3001/api'

export default function SessionView() {
  const {
    sessionActive, sessionId, micActive, isTranscribing,
    transcriptLog = [], currentQuestion, streamingAnswer, isGenerating,
    jobTitle, company,
    setSessionActive, setCurrentQuestion, clearAnswer, sessionStartTime,
  } = useAppStore()

  const { sendQuestion } = useLLMStream()
  const { startCapture, stopCapture } = useAudioCapture()

  const canvasRef  = useRef<HTMLCanvasElement>(null)
  const animRef    = useRef<number>(0)
  const inputRef   = useRef<HTMLInputElement>(null)
  const answerRef  = useRef<HTMLDivElement>(null)

  const [elapsed,  setElapsed]  = useState(0)
  const [typedQ,   setTypedQ]   = useState('')
  const [audioMode, setAudioMode] = useState<'system' | 'mic'>('system')
  const [codingMode, setCodingMode] = useState(false)
  const [codingLang, setCodingLang] = useState('Python')
  const hasGroqKey = useAppStore(s => s.hasOpenAIKey)

  // ── Timer ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!sessionActive || !sessionStartTime) return
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - sessionStartTime) / 1000)), 1000)
    return () => clearInterval(t)
  }, [sessionActive, sessionStartTime])

  const fmt = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  // Auto-scroll answer
  useEffect(() => {
    if (answerRef.current) answerRef.current.scrollTop = answerRef.current.scrollHeight
  }, [streamingAnswer])

  // ── Waveform ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!micActive || !canvas) return
    const ctx = canvas.getContext('2d')!
    let t = 0
    const draw = () => {
      animRef.current = requestAnimationFrame(draw)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const bars = 40, w = canvas.width / bars
      for (let i = 0; i < bars; i++) {
        const h = isTranscribing
          ? Math.abs(Math.sin(t * 5 + i * 0.4)) * canvas.height * 0.8 + 4
          : Math.sin(t * 1.2 + i * 0.25) * 5 + 7
        ctx.fillStyle = `hsla(${220 + i * 2}, 70%, ${isTranscribing ? 60 : 35}%, ${isTranscribing ? 0.9 : 0.35})`
        ctx.beginPath()
        ;(ctx as any).roundRect?.(i * w + 1, canvas.height - h, w - 2, h, 2) || ctx.rect(i * w + 1, canvas.height - h, w - 2, h)
        ctx.fill()
      }
      t += 0.05
    }
    draw()
    return () => cancelAnimationFrame(animRef.current)
  }, [micActive, isTranscribing])

  // ── Start / Stop ───────────────────────────────────────────────────────────
  const handleStart = async () => {
    let cid: number | null = null
    try {
      const res  = await fetch(`${API}/sessions/start`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobTitle, company }),
      })
      cid = (await res.json()).sessionId
      await startCapture(audioMode)
      setSessionActive(true, cid!)
      setElapsed(0)
      ;(window as any).electronAPI?.overlayShow()
    } catch (err: any) {
      if (cid) fetch(`${API}/sessions/${cid}/end`, { method: 'POST' }).catch(() => {})
      const m = (err.message || '').toLowerCase()
      if (!m.includes('cancel') && !m.includes('abort')) alert(`Start failed: ${err.message}`)
    }
  }

  const handleStop = async () => {
    stopCapture()
    if (sessionId) await fetch(`${API}/sessions/${sessionId}/end`, { method: 'POST' }).catch(() => {})
    setSessionActive(false)
    clearAnswer()
    setElapsed(0)
    ;(window as any).electronAPI?.overlayHide()
  }

  const handleSend = (q?: string) => {
    const question = (q ?? typedQ).trim()
    if (!question) return
    setCurrentQuestion(question)
    sendQuestion(question, sessionId ?? undefined)
    setTypedQ('')
    inputRef.current?.focus()
  }

  const handleClear = () => {
    clearAnswer()
    setCurrentQuestion('')
  }

  return (
    <div className="flex flex-col gap-3 p-4 h-full overflow-y-auto pb-2">

      {/* Key missing warning */}
      {!hasGroqKey && (
        <div className="rounded-lg bg-amber-950/50 border border-amber-700/40 p-3 flex gap-2 items-start text-xs">
          <span>⚠️</span>
          <span className="text-amber-300">
            Groq key nahi —{' '}
            <button className="underline" onClick={() => useAppStore.getState().setActiveTab('settings')}>Settings</button>
            {' '}mein dalo
          </span>
        </div>
      )}

      {/* Job fields */}
      <div className="flex gap-2">
        <input className="input flex-1 text-sm" placeholder="Job title" value={jobTitle}
          onChange={e => useAppStore.getState().setJobTitle(e.target.value)} disabled={sessionActive} />
        <input className="input flex-1 text-sm" placeholder="Company" value={company}
          onChange={e => useAppStore.getState().setCompany(e.target.value)} disabled={sessionActive} />
      </div>

      {/* Audio mode */}
      {!sessionActive && (
        <div className="grid grid-cols-2 gap-2">
          {([
            ['system', '🖥', 'System Audio', 'Zoom/Meet speakers se'],
            ['mic',    '🎙', 'Microphone',   'Direct mic se'],
          ] as const).map(([m, icon, label, sub]) => (
            <button key={m} onClick={() => setAudioMode(m)}
              className={`rounded-xl border p-3 text-left transition-all ${
                audioMode === m
                  ? 'border-indigo-500 bg-indigo-950/60'
                  : 'border-gray-700 bg-gray-900/30 hover:border-gray-600'
              }`}
            >
              <div className="text-base mb-0.5">{icon}</div>
              <div className="text-sm font-semibold text-gray-200">{label}</div>
              <div className="text-xs text-gray-500 mt-0.5">{sub}</div>
            </button>
          ))}
        </div>
      )}

      {/* Start / Stop */}
      <button onClick={sessionActive ? handleStop : handleStart}
        className={`btn w-full py-3 text-base font-bold ${sessionActive ? 'btn-danger' : 'btn-primary'}`}>
        {sessionActive ? '⏹ Stop Interview' : '▶ Start Interview'}
      </button>

      {/* Status + timer */}
      {sessionActive && (
        <div className="flex items-center gap-2 text-xs">
          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${micActive ? 'bg-emerald-400 animate-pulse' : 'bg-gray-600'}`} />
          <span className={isTranscribing ? 'text-emerald-300' : 'text-emerald-500/60'}>
            {isTranscribing ? 'Listening…' : 'Waiting for speech'}
          </span>
          <span className="ml-auto font-mono text-gray-400">{fmt(elapsed)}</span>
        </div>
      )}

      {/* Waveform */}
      {sessionActive && micActive && (
        <canvas ref={canvasRef} width={340} height={38} className="w-full rounded-lg bg-gray-900/40" />
      )}

      {/* ── QUESTION BOX ─────────────────────────────────────────────────── */}
      <div className={`rounded-xl border transition-all ${
        currentQuestion ? 'border-indigo-600/50 bg-indigo-950/40' : 'border-gray-700/50 bg-gray-900/30'
      } p-3`}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs text-indigo-400 font-semibold uppercase tracking-wider flex-1">
            {currentQuestion ? '❓ Question' : '✏️ Type Question'}
          </span>
          {currentQuestion && (
            <button onClick={handleClear}
              className="text-xs text-gray-500 hover:text-red-400 transition-colors px-2 py-0.5 rounded hover:bg-red-950/30">
              ✕ Clear
            </button>
          )}
        </div>

        {/* Detected / typed question display */}
        {currentQuestion && (
          <p className="text-sm text-gray-200 leading-relaxed mb-2 cursor-pointer"
            onClick={() => setTypedQ(currentQuestion)}
            title="Click to edit">
            {currentQuestion}
          </p>
        )}

        {/* Input row */}
        <div className="flex gap-2">
          <input
            ref={inputRef}
            className="input flex-1 text-sm"
            placeholder={sessionActive ? 'Ya seedha type karo…' : 'Interview shuru karo ya seedha type karo'}
            value={typedQ}
            onChange={e => setTypedQ(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
          />
          <button onClick={() => handleSend()}
            disabled={!typedQ.trim()}
            className="btn btn-primary px-4 text-sm disabled:opacity-40">
            ↵ Send
          </button>
        </div>
      </div>

      {/* ── ANSWER BOX ───────────────────────────────────────────────────── */}
      {(streamingAnswer || isGenerating) && (
        <div className="rounded-xl border border-gray-700/40 bg-gray-900/50 flex flex-col">
          <div className="flex items-center gap-2 px-3 pt-3 pb-2 border-b border-gray-800/60">
            <span className="text-xs text-gray-400 uppercase tracking-wider flex-1 font-semibold">
              {isGenerating ? '⏳ Generating…' : '✅ Answer'}
            </span>
            <button onClick={handleClear}
              className="text-xs text-gray-600 hover:text-gray-400 px-2 py-0.5 rounded hover:bg-gray-800">
              ✕ Clear
            </button>
          </div>

          <div ref={answerRef}
            className="px-3 py-3 overflow-y-auto max-h-56 text-sm text-gray-200 leading-relaxed"
            style={{ scrollbarWidth: 'thin' }}>
            {isGenerating && !streamingAnswer && (
              <span className="text-gray-500 animate-pulse">Generating answer…</span>
            )}
            {streamingAnswer && (
              <div className="prose prose-invert prose-sm max-w-none">
                <ReactMarkdown
                  components={{
                    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc pl-4 mb-2 space-y-1">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-4 mb-2 space-y-1">{children}</ol>,
                    li: ({ children }) => <li className="leading-snug">{children}</li>,
                    strong: ({ children }) => <strong className="text-white font-semibold">{children}</strong>,
                    code: ({ children, className }) =>
                      className ? (
                        <code className="block bg-black/40 text-cyan-300 text-xs p-2 rounded my-1 overflow-x-auto font-mono">{children}</code>
                      ) : (
                        <code className="bg-white/10 text-cyan-300 text-xs px-1 rounded font-mono">{children}</code>
                      ),
                    h3: ({ children }) => <h3 className="text-indigo-300 font-semibold text-sm mt-2 mb-1">{children}</h3>,
                  }}
                >
                  {streamingAnswer}
                </ReactMarkdown>
                {isGenerating && (
                  <span className="inline-block w-1.5 h-[14px] bg-indigo-400 animate-pulse align-text-bottom ml-0.5" />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Coding mode */}
      {sessionActive && (
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer select-none">
            <input type="checkbox" checked={codingMode} onChange={e => setCodingMode(e.target.checked)} />
            Coding Mode
          </label>
          {codingMode && (
            <>
              <select value={codingLang} onChange={e => setCodingLang(e.target.value)}
                className="input text-xs py-1 flex-1">
                {['Python','JavaScript','TypeScript','Java','C++','Go','Rust','C#'].map(l => <option key={l}>{l}</option>)}
              </select>
              <button onClick={async () => {
                const api = (window as any).electronAPI
                if (!api) return
                const { sendCodingScreenshot } = await import('../hooks/useLLMStream').then(m => ({ sendCodingScreenshot: null as any }))
                const dataUrl = await api.captureScreen()
                // trigger via socket directly
                const { getSocket } = await import('../hooks/useLLMStream')
                getSocket()?.emit('coding:screenshot', {
                  screenshotBase64: dataUrl.replace(/^data:image\/\w+;base64,/, ''),
                  language: codingLang,
                  sessionId: sessionId ?? undefined,
                })
              }} className="btn btn-ghost text-xs px-3 py-1">📸</button>
            </>
          )}
        </div>
      )}

      {/* Transcript log */}
      {transcriptLog.length > 0 && (
        <div>
          <div className="text-xs text-gray-600 uppercase tracking-wider mb-1">Recent transcript</div>
          <div className="max-h-24 overflow-y-auto space-y-1" style={{ scrollbarWidth: 'thin' }}>
            {transcriptLog.slice(-6).map(e => (
              <div key={e.id}
                className="text-xs px-2 py-1.5 rounded cursor-pointer hover:opacity-80 transition-opacity leading-snug"
                style={{ background: e.isQuestion ? 'rgba(99,102,241,0.15)' : 'rgba(255,255,255,0.04)' }}
                onClick={() => { setCurrentQuestion(e.text); setTypedQ(e.text) }}
                title="Click to re-send this question"
              >
                {e.isQuestion && <span className="text-indigo-400 mr-1">❓</span>}
                <span className={e.isQuestion ? 'text-indigo-200' : 'text-gray-500'}>{e.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
