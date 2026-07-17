import { useAppStore } from './store/useAppStore'

export const BASE = 'http://localhost:3001/api'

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
