# Interview Copilot (Parakeet.ai Clone)

AI-powered real-time interview assistant — captures speech, transcribes with Whisper, and streams GPT-4o / Claude answers into a stealth overlay invisible to screen-share.

---

## Architecture

```
interview-copilot/
├── electron/          # Electron main process + stealth overlay
│   ├── main.ts        # Window creation, IPC, global hotkeys
│   ├── preload.ts     # Secure contextBridge API
│   └── stealth.ts     # Transparent always-on-top overlay window
├── renderer/          # React 18 + Vite frontend
│   └── src/
│       ├── components/  Dashboard, SessionView, OverlayPanel, ...
│       ├── hooks/       useAudioCapture, useTranscription, useLLMStream
│       └── store/       Zustand global state
├── server/            # Express + Socket.io backend (port 3001)
│   ├── routes/        transcribe, generate, sessions
│   └── services/      whisper, llm, contextBuilder, db
└── shared/            # TypeScript interfaces shared across all layers
    └── types.ts
```

---

## Prerequisites

- Node.js 20+
- npm 10+

---

## Setup

```bash
cd interview-copilot

# Install dependencies
npm install

# Rebuild native modules (better-sqlite3) for Electron
npm run rebuild

# Copy and configure environment
cp .env.example .env
# Edit .env and set your API keys
```

---

## Development

```bash
npm run dev
```

This starts three processes concurrently:
1. **Vite** (renderer dev server on port 5173)
2. **Express + Socket.io** server on port 3001
3. **Electron** (waits for Vite then opens both windows)

---

## API Keys

Keys are stored **encrypted** in SQLite using AES-256-GCM, keyed from your machine ID.

You can set them via:
- **UI**: Settings tab → API Keys section
- **ENV**: Set `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` in `.env` (dev only)

---

## Features

| Feature | Description |
|---------|-------------|
| 🎙 VAD Transcription | Voice Activity Detection via `@ricky0123/vad-web` → Whisper API |
| 💬 AI Answers | Streaming GPT-4o or Claude Sonnet responses |
| 👻 Stealth Overlay | Transparent always-on-top window excluded from macOS screen capture |
| 📷 Coding Mode | Screenshot + GPT-4o Vision → full solution with complexity |
| 📊 Session History | SQLite-backed Q&A history with export |
| 🔐 Encrypted Keys | AES-256-GCM encryption tied to machine ID |
| 🌐 Multi-language | English, Hindi, Spanish, French, German, Japanese |

---

## Global Hotkeys

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+H` | Toggle overlay visibility |
| `Ctrl+Shift+M` | Toggle microphone on/off |
| `Ctrl+Shift+N` | Clear current answer |

---

## Build & Package

```bash
# Build renderer + electron TS
npm run build

# Package for current platform
npm run package

# Platform-specific
npm run package:mac    # .dmg + .zip (arm64 + x64)
npm run package:win    # .exe NSIS installer
npm run package:linux  # .AppImage
```

---

## Overlay Stealth (macOS)

The overlay uses `type: 'toolbar'` + `setAlwaysOnTop(true, 'screen-saver')` which excludes it from Zoom/Teams/Meet screen sharing on macOS. The window is also click-through (`setIgnoreMouseEvents(true, { forward: true })`) so it never interferes with other apps.

---

## Database Schema

SQLite at `data/interview-copilot.db`:

- `users` — profile, resume, JD, preferences
- `sessions` — interview sessions with timestamps
- `qa_pairs` — questions + AI answers per session
- `api_keys` — encrypted OpenAI + Anthropic keys

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | — | Required for Whisper + GPT-4o |
| `ANTHROPIC_API_KEY` | — | Required for Claude mode |
| `PORT` | `3001` | Express server port |
| `NODE_ENV` | `development` | Controls dev vs prod paths |
| `ENCRYPTION_SALT` | `interview-copilot-salt-32chars!!` | Change before shipping! |
