import { app, BrowserWindow, ipcMain, globalShortcut, desktopCapturer, screen } from 'electron'
import path from 'path'
import { fork, ChildProcess } from 'child_process'
import {
  createOverlayWindow,
  showOverlay,
  hideOverlay,
  toggleOverlay,
  sendToOverlay,
  getOverlayWindow,
} from './stealth'

// ─── State ────────────────────────────────────────────────────────────────────

let mainWindow: BrowserWindow | null = null
let serverProcess: ChildProcess | null = null
let sessionActive = false
let micActive = false
let meetingDetectionInterval: NodeJS.Timeout | null = null

const RENDERER_DEV_URL = 'http://localhost:5173'
const PORT = 3001

// ─── Server process ───────────────────────────────────────────────────────────

function startServer(): Promise<void> {
  // In development, `npm run dev:server` already starts the server.
  // Only fork in production (packaged app).
  if (process.env.NODE_ENV === 'development') {
    console.log('[main] dev mode — server already running via dev:server')
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    // __dirname = dist/electron/electron/ → ../../server/server/index.js
    const serverPath = path.join(__dirname, '../../server/server/index.js')
    const env = { ...process.env, PORT: String(PORT) }

    serverProcess = fork(serverPath, [], { env, stdio: 'inherit' })
    serverProcess.on('error', reject)

    // Give server time to boot
    setTimeout(resolve, 2000)
  })
}

// ─── Main window ─────────────────────────────────────────────────────────────

function createMainWindow(): BrowserWindow {
  mainWindow = new BrowserWindow({
    width: 400,
    height: 640,
    minWidth: 360,
    minHeight: 500,
    title: 'AIcracker',
    backgroundColor: '#0f0f14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
  })

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL(RENDERER_DEV_URL)
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../renderer/index.html'))
  }

  // Stealth: main window is invisible to screen capture too (WDA_MONITOR on Windows)
  // The user can see it on their own screen, but it won't appear in Zoom/Meet screen share
  if (process.platform === 'win32') {
    mainWindow.setContentProtection(true)
  }

  // Grant microphone + display-media permissions without prompting
  mainWindow.webContents.session.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      const allowed = ['media', 'audioCapture', 'displayCapture', 'screen']
      callback(allowed.includes(permission))
    }
  )

  // Allow Firebase Google sign-in popup (window.open → Google consent screen).
  // Google blocks OAuth from Electron's default user-agent ("disallowed_useragent"),
  // so open the popup with a stock Chrome UA.
  const CHROME_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes('accounts.google.com') || url.includes('firebaseapp.com/__/auth')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 500,
          height: 640,
          autoHideMenuBar: true,
          webPreferences: { nodeIntegration: false, contextIsolation: true },
        },
      }
    }
    return { action: 'allow' }
  })

  mainWindow.webContents.on('did-create-window', (child) => {
    child.webContents.setUserAgent(CHROME_UA)
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  return mainWindow
}

// ─── Global hotkeys ───────────────────────────────────────────────────────────

function registerHotkeys() {
  // Toggle overlay visibility
  globalShortcut.register('CommandOrControl+Shift+H', () => {
    const isVisible = toggleOverlay()
    mainWindow?.webContents.send('overlay:toggle', { visible: isVisible })
    sendToOverlay('overlay:toggle', { visible: isVisible })
  })

  // Toggle microphone
  globalShortcut.register('CommandOrControl+Shift+M', () => {
    micActive = !micActive
    mainWindow?.webContents.send('mic:status', { active: micActive })
  })

  // Next / clear answer
  globalShortcut.register('CommandOrControl+Shift+N', () => {
    sendToOverlay('llm:clear', {})
    mainWindow?.webContents.send('llm:clear', {})
  })
}

// ─── IPC handlers ─────────────────────────────────────────────────────────────

function registerIPC() {
  ipcMain.on('overlay:show', () => showOverlay())
  ipcMain.on('overlay:hide', () => hideOverlay())
  ipcMain.on('overlay:toggle', () => toggleOverlay())

  ipcMain.on('mic:toggle', () => {
    micActive = !micActive
    mainWindow?.webContents.send('mic:status', { active: micActive })
    getOverlayWindow()?.webContents.send('mic:status', { active: micActive })
  })

  ipcMain.handle('session:start', async (_event, data: { jobTitle?: string; company?: string }) => {
    sessionActive = true
    showOverlay()
    return { sessionId: Date.now(), startedAt: new Date().toISOString(), ...data }
  })

  ipcMain.handle('session:end', async (_event, { sessionId }: { sessionId: number }) => {
    sessionActive = false
    hideOverlay()
    return { sessionId, endedAt: new Date().toISOString() }
  })

  // Forward transcription results from server → overlay
  ipcMain.on('transcription:result', (_event, payload) => {
    sendToOverlay('transcription:result', payload)
    mainWindow?.webContents.send('transcription:result', payload)
  })

  // Forward LLM chunks from server → overlay + main window
  ipcMain.on('llm:stream-chunk', (_event, payload) => {
    sendToOverlay('llm:stream-chunk', payload)
    mainWindow?.webContents.send('llm:stream-chunk', payload)
  })

  ipcMain.on('llm:stream-done', (_event, payload) => {
    sendToOverlay('llm:stream-done', payload)
    mainWindow?.webContents.send('llm:stream-done', payload)
  })

  // Desktop capture for coding mode
  ipcMain.handle('coding:capture', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1920, height: 1080 },
    })
    const primarySource = sources[0]
    if (!primarySource) throw new Error('No screen source found')
    return primarySource.thumbnail.toDataURL()
  })

  // Return all screen/window sources with thumbnails for the picker UI
  ipcMain.handle('desktop:sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: false,
    })
    return sources.map(s => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.toDataURL(),
    }))
  })

  ipcMain.handle('settings:get', () => ({ port: PORT }))
  ipcMain.handle('settings:set', (_event, settings) => {
    // Forwarded to server via HTTP; nothing to handle here
    return { success: true }
  })
}

// ─── Auto meeting detection ───────────────────────────────────────────────────

function detectMeetingApps(): boolean {
  // On supported platforms, check window titles for meeting apps
  const meetingKeywords = ['zoom', 'teams', 'meet', 'webex', 'whereby', 'discord', 'skype']
  try {
    // BrowserWindow titles from other apps aren't accessible via Electron API,
    // so we check our own windows and rely on OS-level detection
    // This is a simplified heuristic — production would use ps aux / tasklist
    return false
  } catch {
    return false
  }
}

function startMeetingDetection() {
  meetingDetectionInterval = setInterval(() => {
    const inMeeting = detectMeetingApps()
    if (inMeeting && !sessionActive) {
      sessionActive = true
      showOverlay()
      mainWindow?.webContents.send('meeting:detected', { autoStarted: true })
    }
  }, 2000)
}

// ─── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  await startServer().catch(err => console.warn('[main] Server start error:', err))

  createMainWindow()

  // ── Allow getDisplayMedia with system audio loopback (Windows: WASAPILoopback) ──
  mainWindow?.webContents.session.setDisplayMediaRequestHandler(
    (_request, callback) => {
      desktopCapturer.getSources({ types: ['screen'] }).then(sources => {
        const primary = sources[0]
        if (!primary) { callback({}); return }
        // audio: 'loopback' captures system speakers output on Windows
        callback({ video: primary, audio: 'loopback' as any })
      }).catch(() => callback({}))
    }
  )

  const preloadPath = path.join(__dirname, 'preload.js')
  createOverlayWindow(preloadPath, RENDERER_DEV_URL)

  registerHotkeys()
  registerIPC()
  startMeetingDetection()

  mainWindow?.webContents.on('did-finish-load', () => {
    mainWindow?.webContents.send('app:ready', { port: PORT })
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  if (meetingDetectionInterval) clearInterval(meetingDetectionInterval)
  if (serverProcess) {
    serverProcess.kill()
    serverProcess = null
  }
})

// ─── Security: prevent new window creation ────────────────────────────────────

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
})
