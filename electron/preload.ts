import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'

// Expose a safe, typed API to the renderer via window.electronAPI
contextBridge.exposeInMainWorld('electronAPI', {
  // ── Overlay controls ──────────────────────────────────────────────────────
  overlayShow: () => ipcRenderer.send('overlay:show'),
  overlayHide: () => ipcRenderer.send('overlay:hide'),
  overlayToggle: () => ipcRenderer.send('overlay:toggle'),

  // ── Microphone ───────────────────────────────────────────────────────────
  micToggle: () => ipcRenderer.send('mic:toggle'),

  // ── Session lifecycle ────────────────────────────────────────────────────
  sessionStart: (data: { jobTitle?: string; company?: string }) =>
    ipcRenderer.invoke('session:start', data),
  sessionEnd: (sessionId: number) =>
    ipcRenderer.invoke('session:end', { sessionId }),

  // ── Desktop sources (for screen picker + coding mode) ────────────────────
  getDesktopSources: () => ipcRenderer.invoke('desktop:sources'),
  captureScreen: () => ipcRenderer.invoke('coding:capture'),

  // ── Settings ─────────────────────────────────────────────────────────────
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings: Record<string, unknown>) =>
    ipcRenderer.invoke('settings:set', settings),

  // ── Event listeners ───────────────────────────────────────────────────────
  on: (channel: string, listener: (event: IpcRendererEvent, ...args: any[]) => void) => {
    const allowed = [
      'transcription:result',
      'llm:stream-chunk',
      'llm:stream-done',
      'session:start',
      'session:end',
      'mic:status',
      'meeting:detected',
      'overlay:toggle',
      'app:ready',
      'llm:clear',
    ]
    if (allowed.includes(channel)) {
      ipcRenderer.on(channel, listener)
    }
  },

  off: (channel: string, listener: (event: IpcRendererEvent, ...args: any[]) => void) => {
    ipcRenderer.removeListener(channel, listener)
  },

  once: (channel: string, listener: (event: IpcRendererEvent, ...args: any[]) => void) => {
    ipcRenderer.once(channel, listener)
  },

  // ── Platform info ─────────────────────────────────────────────────────────
  platform: process.platform,
})
