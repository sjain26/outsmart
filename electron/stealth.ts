import { BrowserWindow, screen } from 'electron'
import path from 'path'

let overlayWindow: BrowserWindow | null = null

export function createOverlayWindow(preloadPath: string, rendererUrl: string): BrowserWindow {
  const { width: screenWidth } = screen.getPrimaryDisplay().workAreaSize

  overlayWindow = new BrowserWindow({
    width: 440,
    height: 320,
    x: screenWidth - 460,
    y: 20,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    resizable: true,
    movable: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
    // On macOS this type excludes the window from screen sharing captures
    type: process.platform === 'linux' ? 'toolbar' : undefined,
  })

  overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  if (process.platform === 'darwin') {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver')
    overlayWindow.setWindowButtonVisibility(false)
  } else if (process.platform === 'win32') {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver')
    // Exclude from screen capture on Windows (Zoom, Teams, Meet won't show it)
    overlayWindow.setContentProtection(true)
  } else {
    overlayWindow.setAlwaysOnTop(true, 'pop-up-menu')
  }

  const overlayUrl = process.env.NODE_ENV === 'development'
    ? `${rendererUrl}/overlay.html`
    : `file://${path.join(__dirname, '../../renderer/overlay.html')}`

  overlayWindow.loadURL(overlayUrl)
  overlayWindow.hide()

  overlayWindow.on('closed', () => {
    overlayWindow = null
  })

  return overlayWindow
}

export function getOverlayWindow(): BrowserWindow | null {
  return overlayWindow
}

export function showOverlay(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.show()
  }
}

export function hideOverlay(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide()
  }
}

export function toggleOverlay(): boolean {
  if (!overlayWindow || overlayWindow.isDestroyed()) return false
  if (overlayWindow.isVisible()) {
    overlayWindow.hide()
    return false
  } else {
    overlayWindow.show()
    return true
  }
}

export function sendToOverlay(channel: string, payload: unknown): void {
  if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.webContents) {
    overlayWindow.webContents.send(channel, payload)
  }
}
