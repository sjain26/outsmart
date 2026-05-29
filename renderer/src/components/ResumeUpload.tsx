import React, { useState, useCallback } from 'react'
import { useAppStore } from '../store/useAppStore'

const API = 'http://localhost:3001/api'

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi (हिंदी)' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'ja', label: 'Japanese (日本語)' },
]

export default function ResumeUpload() {
  const { profile, setProfile, language, setLanguage } = useAppStore()

  const [resume, setResume] = useState(profile?.resumeText || '')
  const [jd, setJd] = useState(profile?.defaultJd || '')
  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await fetch(`${API}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeText: resume,
          defaultJd: jd,
          language,
        }),
      })
      const updated = await res.json()
      setProfile(updated)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (err: any) {
      alert('Failed to save: ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result as string
      setResume(text || '')
    }
    reader.readAsText(file)
  }, [])

  return (
    <div className="flex flex-col gap-5 p-4">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-sm font-medium text-gray-300">Resume</label>
          <label className="text-xs text-indigo-400 cursor-pointer hover:text-indigo-300">
            Upload .txt
            <input type="file" accept=".txt,.md" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>
        <textarea
          value={resume}
          onChange={e => setResume(e.target.value)}
          placeholder="Paste your resume text here…"
          className="input w-full h-40 resize-none text-sm font-mono"
        />
        <div className="text-xs text-gray-600 mt-1">{resume.length.toLocaleString()} chars</div>
      </div>

      <div>
        <label className="text-sm font-medium text-gray-300 block mb-1.5">
          Job Description
        </label>
        <textarea
          value={jd}
          onChange={e => setJd(e.target.value)}
          placeholder="Paste the job description here…"
          className="input w-full h-32 resize-none text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-sm font-medium text-gray-300 block mb-1.5">Target Role</label>
          <input
            value={jobTitle}
            onChange={e => setJobTitle(e.target.value)}
            placeholder="e.g. Senior Engineer"
            className="input w-full text-sm"
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-300 block mb-1.5">Company</label>
          <input
            value={company}
            onChange={e => setCompany(e.target.value)}
            placeholder="e.g. Acme Corp"
            className="input w-full text-sm"
          />
        </div>
      </div>

      <div>
        <label className="text-sm font-medium text-gray-300 block mb-1.5">
          Interview Language
        </label>
        <select
          value={language}
          onChange={e => setLanguage(e.target.value as any)}
          className="input w-full text-sm"
        >
          {LANGUAGES.map(l => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className={`btn ${saved ? 'btn-success' : 'btn-primary'} w-full`}
      >
        {saving ? 'Saving…' : saved ? '✓ Saved!' : 'Save Profile'}
      </button>
    </div>
  )
}
