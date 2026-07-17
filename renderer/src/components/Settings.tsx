import React, { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { apiFetch } from '../api'
import type { AIModel, OverlayPosition, AppTheme } from '@shared/types'

export default function Settings() {
  const {
    model, setModel,
    overlayPosition, setOverlayPosition,
    overlayOpacity, setOverlayOpacity,
    theme, setTheme,
    setApiKeyStatus,
    hasOpenAIKey, hasAnthropicKey,
  } = useAppStore()

  const [groqKey, setGroqKey] = useState('')
  const [openaiKey, setOpenaiKey] = useState('')
  const [anthropicKey, setAnthropicKey] = useState('')
  const [keyStatus, setKeyStatus] = useState({
    groqKeyMasked: '', hasGroq: false,
    openaiKeyMasked: '', hasOpenAI: false,
    anthropicKeyMasked: '', hasAnthropic: false,
  })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    apiFetch('/keys')
      .then(r => r.json())
      .then(data => {
        setKeyStatus(data)
        setApiKeyStatus(!!data.hasGroq, !!data.hasOpenAI, !!data.hasAnthropic)
      })
      .catch(() => {})
  }, [])

  const handleSaveKeys = async () => {
    setSaving(true)
    try {
      const body: Record<string, string> = {}
      if (groqKey)     body.groqKey = groqKey
      if (openaiKey)   body.openaiKey = openaiKey
      if (anthropicKey) body.anthropicKey = anthropicKey

      await apiFetch('/keys', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      const data = await apiFetch('/keys').then(r => r.json())
      setKeyStatus(data)
      setApiKeyStatus(!!data.hasGroq, !!data.hasOpenAI, !!data.hasAnthropic)
      setGroqKey(''); setOpenaiKey(''); setAnthropicKey('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (err: any) {
      alert('Failed to save keys: ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSavePrefs = async () => {
    setSaving(true)
    try {
      await apiFetch('/profile', {
        method: 'PUT',
        body: JSON.stringify({ preferredModel: model, overlayPosition, overlayOpacity }),
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (err: any) {
      alert('Failed to save settings: ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 p-4">
      {/* API Keys */}
      <section>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          API Keys
        </h3>

        <div className="space-y-3">
          {/* Groq — default/required */}
          <div>
            <label className="text-xs text-gray-400 block mb-1">
              Groq API Key
              <span className="ml-1 text-gray-600">(default — required)</span>
              {keyStatus.hasGroq && (
                <span className="ml-2 text-emerald-500">✓ {keyStatus.groqKeyMasked}</span>
              )}
            </label>
            <input
              type="password"
              value={groqKey}
              onChange={e => setGroqKey(e.target.value)}
              placeholder="gsk_..."
              className="input w-full text-sm font-mono"
              autoComplete="off"
            />
            <p className="text-xs text-gray-600 mt-1">
              Free at <span className="text-indigo-400">console.groq.com</span>
            </p>
          </div>

          {/* OpenAI — optional */}
          <div>
            <label className="text-xs text-gray-400 block mb-1">
              OpenAI API Key
              <span className="ml-1 text-gray-600">(optional — GPT-4o + Vision)</span>
              {keyStatus.hasOpenAI && (
                <span className="ml-2 text-emerald-500">✓ {keyStatus.openaiKeyMasked}</span>
              )}
            </label>
            <input
              type="password"
              value={openaiKey}
              onChange={e => setOpenaiKey(e.target.value)}
              placeholder="sk-..."
              className="input w-full text-sm font-mono"
              autoComplete="off"
            />
            <p className="text-xs text-gray-600 mt-1">
              <span className="text-indigo-400">platform.openai.com</span> · Coding mode ke liye bhi kaam aata hai
            </p>
          </div>

          {/* Anthropic — optional */}
          <div>
            <label className="text-xs text-gray-400 block mb-1">
              Anthropic API Key
              <span className="ml-1 text-gray-600">(optional — Claude Sonnet)</span>
              {keyStatus.hasAnthropic && (
                <span className="ml-2 text-emerald-500">✓ {keyStatus.anthropicKeyMasked}</span>
              )}
            </label>
            <input
              type="password"
              value={anthropicKey}
              onChange={e => setAnthropicKey(e.target.value)}
              placeholder="sk-ant-..."
              className="input w-full text-sm font-mono"
              autoComplete="off"
            />
            <p className="text-xs text-gray-600 mt-1">
              <span className="text-indigo-400">console.anthropic.com</span>
            </p>
          </div>

          <button
            onClick={handleSaveKeys}
            disabled={saving || (!groqKey && !openaiKey && !anthropicKey)}
            className="btn btn-primary w-full text-sm"
          >
            {saving ? 'Saving…' : 'Save Keys'}
          </button>
        </div>
      </section>

      <div className="divider" />

      {/* Model selector */}
      <section>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          AI Model
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {(['gpt4o', 'claude'] as AIModel[]).map(m => (
            <button
              key={m}
              onClick={() => setModel(m)}
              className={`rounded-lg border p-3 text-left transition-all ${
                model === m
                  ? 'border-indigo-500 bg-indigo-950/60 text-white'
                  : 'border-gray-700 bg-gray-900/40 text-gray-400 hover:border-gray-600'
              }`}
            >
              <div className="text-sm font-medium">
                {m === 'gpt4o' ? 'GPT-4o' : 'Claude Sonnet'}
              </div>
              <div className="text-xs mt-0.5 text-gray-500">
                {m === 'gpt4o'
                  ? (hasOpenAIKey ? 'OpenAI · Best quality' : 'Groq Llama 3.1 · fallback')
                  : (hasAnthropicKey ? 'Anthropic · Thoughtful' : 'Groq Llama 3.3 · fallback')}
              </div>
            </button>
          ))}
        </div>
      </section>

      <div className="divider" />

      {/* Overlay settings */}
      <section>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          Overlay
        </h3>

        <div className="space-y-4">
          <div>
            <label className="text-xs text-gray-400 block mb-2">Position</label>
            <div className="grid grid-cols-2 gap-2">
              {(['top-right', 'top-left', 'bottom-right', 'bottom-left'] as OverlayPosition[]).map(pos => (
                <button
                  key={pos}
                  onClick={() => setOverlayPosition(pos)}
                  className={`rounded-md border px-3 py-1.5 text-xs transition-all ${
                    overlayPosition === pos
                      ? 'border-indigo-500 bg-indigo-950/60 text-white'
                      : 'border-gray-700 text-gray-400 hover:border-gray-600'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-400 block mb-2">
              Opacity: {Math.round(overlayOpacity * 100)}%
            </label>
            <input
              type="range"
              min="0.7"
              max="1.0"
              step="0.05"
              value={overlayOpacity}
              onChange={e => setOverlayOpacity(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>
        </div>
      </section>

      <div className="divider" />

      {/* Hotkeys reference */}
      <section>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">
          Hotkeys
        </h3>
        <div className="space-y-2">
          {[
            ['⌘⇧H', 'Toggle overlay visibility'],
            ['⌘⇧M', 'Toggle microphone'],
            ['⌘⇧N', 'Clear current answer'],
          ].map(([key, desc]) => (
            <div key={key} className="flex items-center justify-between">
              <span className="text-xs text-gray-400">{desc}</span>
              <kbd className="px-2 py-0.5 rounded bg-gray-800 border border-gray-700 text-xs font-mono text-gray-300">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </section>

      <div className="divider" />

      {/* Theme */}
      <section>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-3">Theme</h3>
        <div className="grid grid-cols-2 gap-2">
          {(['dark', 'light'] as AppTheme[]).map(t => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`rounded-lg border p-2 text-sm font-medium capitalize transition-all ${
                theme === t
                  ? 'border-indigo-500 bg-indigo-950/60 text-white'
                  : 'border-gray-700 text-gray-400 hover:border-gray-600'
              }`}
            >
              {t === 'dark' ? '🌙 Dark' : '☀️ Light'}
            </button>
          ))}
        </div>
      </section>

      <button
        onClick={handleSavePrefs}
        disabled={saving}
        className={`btn ${saved ? 'btn-success' : 'btn-primary'} w-full mt-2`}
      >
        {saving ? 'Saving…' : saved ? '✓ Saved!' : 'Save Preferences'}
      </button>
    </div>
  )
}
