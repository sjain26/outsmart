import { useEffect, useRef, useCallback } from 'react'
import { io, Socket } from 'socket.io-client'
import { useAppStore } from '../store/useAppStore'

const SERVER_URL = 'http://localhost:3001'

// ─── Socket singleton — created with auth token, recreated on login ───────────

let sharedSocket: Socket | null = null

export function getSocket(): Socket | null {
  return sharedSocket
}

export function initSocket(token: string): Socket {
  if (sharedSocket) {
    sharedSocket.disconnect()
    sharedSocket = null
  }
  sharedSocket = io(SERVER_URL, {
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    auth: { token },
  })
  return sharedSocket
}

export function disconnectSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect()
    sharedSocket = null
  }
}

// ─── LLM stream hook ──────────────────────────────────────────────────────────

export function useLLMStream() {
  const {
    startStreaming,
    appendStreamToken,
    finishStreaming,
    addTranscript,
    setCurrentQuestion,
    authToken,
  } = useAppStore()

  useEffect(() => {
    if (!authToken) return
    const socket = initSocket(authToken)

    socket.on('connect', () => console.log('[socket] connected'))
    socket.on('disconnect', (reason) => console.warn('[socket] disconnected:', reason))

    socket.on('transcription:result', (data: { text: string; isQuestion: boolean; timestamp: number }) => {
      if (data.text?.trim()) {
        addTranscript({
          id: `${data.timestamp}-${Math.random()}`,
          text: data.text,
          isQuestion: data.isQuestion,
          timestamp: data.timestamp,
        })
        if (data.isQuestion) {
          setCurrentQuestion(data.text)
          startStreaming()
        }
      }
    })

    socket.on('llm:stream-chunk', (data: { token: string }) => {
      appendStreamToken(data.token)
    })

    socket.on('llm:stream-done', (data: { fullAnswer: string; latencyMs: number }) => {
      finishStreaming(data.fullAnswer)
    })

    socket.on('error', (data: { message: string }) => {
      console.error('[socket] server error:', data.message)
      finishStreaming('')
    })

    return () => {
      socket.off('transcription:result')
      socket.off('llm:stream-chunk')
      socket.off('llm:stream-done')
      socket.off('error')
    }
  }, [authToken, startStreaming, appendStreamToken, finishStreaming, addTranscript, setCurrentQuestion])

  const sendQuestion = useCallback((question: string, sessionId?: string) => {
    const socket = getSocket()
    if (!socket?.connected) {
      console.warn('[socket] not connected, cannot send question')
      return
    }
    startStreaming()
    socket.emit('question:text', { question, sessionId })
  }, [startStreaming])

  const sendCodingScreenshot = useCallback((screenshotBase64: string, language: string, sessionId?: string) => {
    const socket = getSocket()
    if (!socket?.connected) return
    startStreaming()
    socket.emit('coding:screenshot', { screenshotBase64, language, sessionId })
  }, [startStreaming])

  return { sendQuestion, sendCodingScreenshot, socket: sharedSocket }
}
