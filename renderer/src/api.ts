import { useAppStore } from './store/useAppStore'

// Backend base URL:
//   • dev (vite)      → local server
//   • packaged/prod   → deployed Render backend
//   • override anytime → set VITE_SERVER_URL at build time
export const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ||
  (import.meta.env.PROD ? 'https://aicracker-backend.onrender.com' : 'http://localhost:3001')

export const BASE = `${SERVER_URL}/api`

export function apiFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  const token = useAppStore.getState().authToken
  return fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers as Record<string, string> | undefined),
    },
  })
}
