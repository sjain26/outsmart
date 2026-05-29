import { useRef, useCallback, useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import { getSocket } from './useLLMStream'

const SILENCE_MS    = 900   // ms of silence before commit
const MIN_SPEECH_MS = 300   // skip chunks shorter than this
const MAX_CHUNK_MS  = 12000

export function useAudioCapture() {
  const streamRef    = useRef<MediaStream | null>(null)
  const recorderRef  = useRef<MediaRecorder | null>(null)
  const chunksRef    = useRef<Blob[]>([])
  const silTimer     = useRef<ReturnType<typeof setTimeout> | null>(null)
  const maxTimer     = useRef<ReturnType<typeof setTimeout> | null>(null)
  const chunkStart   = useRef(0)
  const audioCtxRef  = useRef<AudioContext | null>(null)
  const rafRef       = useRef(0)
  const mimeRef      = useRef('audio/webm')
  const speakingRef  = useRef(false)

  const { setMicActive, sessionId, language } = useAppStore()

  const clearTimers = () => {
    if (silTimer.current)  { clearTimeout(silTimer.current);  silTimer.current  = null }
    if (maxTimer.current)  { clearTimeout(maxTimer.current);  maxTimer.current  = null }
  }

  // ── Send blob to server ───────────────────────────────────────────────────
  const commitChunk = useCallback(() => {
    const rec = recorderRef.current
    if (!rec || rec.state === 'inactive') return
    rec.stop()
  }, [])

  // ── Start a new MediaRecorder segment ────────────────────────────────────
  const startSegment = useCallback((stream: MediaStream) => {
    if (!stream.active || !stream.getAudioTracks().length) return

    chunksRef.current = []
    chunkStart.current = Date.now()

    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
      .find(m => MediaRecorder.isTypeSupported(m)) ?? 'audio/webm'
    mimeRef.current = mime

    const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 128000 })
    recorderRef.current = rec

    rec.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }

    rec.onstop = async () => {
      const elapsed = Date.now() - chunkStart.current
      const blob = new Blob(chunksRef.current, { type: mimeRef.current })
      console.log(`[audio] chunk: ${elapsed}ms, ${blob.size} bytes`)

      if (elapsed >= MIN_SPEECH_MS && blob.size > 8000) {  // min 8KB for valid WebM
        try {
          const buf = await blob.arrayBuffer()
          const socket = getSocket()
          if (socket?.connected) {
            console.log('[audio] sending to server...')
            socket.emit('audio:blob', {
              buffer: buf,
              mimeType: mimeRef.current,
              sessionId: sessionId ?? undefined,
              language,
            })
          } else {
            console.warn('[audio] socket not connected')
          }
        } catch (e) {
          console.error('[audio] send error:', e)
        }
      } else {
        console.log(`[audio] skipped (too short or too small)`)
      }

      if (streamRef.current?.active && useAppStore.getState().micActive) {
        startSegment(streamRef.current)
      }
    }

    rec.start(300)

    if (maxTimer.current) clearTimeout(maxTimer.current)
    maxTimer.current = setTimeout(commitChunk, MAX_CHUNK_MS)
  }, [sessionId, language, commitChunk])

  // ── VAD: frequency-power based ────────────────────────────────────────────
  const startVAD = useCallback((stream: MediaStream) => {
    try {
      const ctx = new AudioContext()
      audioCtxRef.current = ctx
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.6
      src.connect(analyser)

      const freqData = new Uint8Array(analyser.frequencyBinCount)

      const tick = () => {
        rafRef.current = requestAnimationFrame(tick)
        analyser.getByteFrequencyData(freqData)

        let sum = 0
        for (let i = 0; i < freqData.length; i++) sum += freqData[i]
        const avg = sum / freqData.length   // 0-255

        // avg=3-5 is background noise, real speech is avg>8
        const isSpeaking = avg > 8

        if (isSpeaking) {
          if (silTimer.current) { clearTimeout(silTimer.current); silTimer.current = null }
          if (!speakingRef.current) {
            speakingRef.current = true
            console.log(`[vad] speech start (avg=${avg.toFixed(1)})`)
            useAppStore.getState().setIsTranscribing(true)
          }
        } else if (speakingRef.current && !silTimer.current) {
          silTimer.current = setTimeout(() => {
            speakingRef.current = false
            silTimer.current = null
            console.log('[vad] silence — committing chunk')
            useAppStore.getState().setIsTranscribing(false)
            commitChunk()
          }, SILENCE_MS)
        }
      }
      tick()
    } catch (e) {
      console.warn('[vad] AudioContext error:', e)
    }
  }, [commitChunk])

  // ── Main start ────────────────────────────────────────────────────────────
  const startCapture = useCallback(async (mode: 'system' | 'mic') => {
    let stream: MediaStream

    if (mode === 'system') {
      const api = (window as any).electronAPI

      if (api?.getDesktopSources) {
        // ── Electron path: desktopCapturer + getUserMedia ──────────────────
        // This is the RELIABLE Electron system audio approach
        console.log('[audio] Electron: getting desktop sources...')
        const sources: Array<{ id: string; name: string }> = await api.getDesktopSources()
        console.log('[audio] sources:', sources.map(s => `${s.name}(${s.id})`).join(', '))

        // Prefer screen sources over window sources
        const screenSrc = sources.find(s => s.id.startsWith('screen:')) ?? sources[0]
        if (!screenSrc) throw new Error('No screen source found')

        console.log(`[audio] Using source: ${screenSrc.name} (${screenSrc.id})`)

        stream = await (navigator.mediaDevices as any).getUserMedia({
          audio: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: screenSrc.id,
            },
          },
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: screenSrc.id,
              maxWidth: 1,
              maxHeight: 1,
              maxFrameRate: 1,
            },
          },
        })

        console.log(`[audio] stream got — audio: ${stream.getAudioTracks().length}, video: ${stream.getVideoTracks().length}`)
        stream.getVideoTracks().forEach(t => t.stop())
        const audioTracks = stream.getAudioTracks()

        if (!audioTracks.length) {
          stream.getTracks().forEach(t => t.stop())
          throw new Error('System audio track nahi mili. Windows mein "Stereo Mix" enable karo ya headphones use karo.')
        }

        console.log(`[audio] audio track: "${audioTracks[0].label}"`)
        stream = new MediaStream(audioTracks)

      } else {
        // ── Browser path: getDisplayMedia ─────────────────────────────────
        console.log('[audio] Browser: getDisplayMedia...')
        const raw = await navigator.mediaDevices.getDisplayMedia({
          audio: {
            // NO echoCancellation/noiseSuppression for system audio
            // these degrade already-processed Zoom/Meet audio
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: { width: { max: 1 }, height: { max: 1 } } as any,
        })
        raw.getVideoTracks().forEach(t => t.stop())
        const audioTracks = raw.getAudioTracks()
        if (!audioTracks.length) throw new Error('"Share system audio" checkbox check karo screen picker mein')
        stream = new MediaStream(audioTracks)
        console.log(`[audio] system audio track: "${audioTracks[0].label}"`)
      }

    } else {
      // ── Mic mode ──────────────────────────────────────────────────────────
      console.log('[audio] Mic mode: getUserMedia...')
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      })
      console.log(`[audio] mic track: "${stream.getAudioTracks()[0]?.label}"`)
    }

    streamRef.current = stream
    setMicActive(true)
    startVAD(stream)
    startSegment(stream)

    stream.getTracks().forEach(t => { t.onended = () => { console.log('[audio] track ended'); stopCapture() } })
    console.log('[audio] capture started ✓')
  }, [startVAD, startSegment, setMicActive])

  const stopCapture = useCallback(() => {
    clearTimers()
    cancelAnimationFrame(rafRef.current)
    speakingRef.current = false

    try { if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop() } catch {}
    recorderRef.current = null
    chunksRef.current = []

    audioCtxRef.current?.close().catch(() => {})
    audioCtxRef.current = null

    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null

    setMicActive(false)
    useAppStore.getState().setIsTranscribing(false)
    console.log('[audio] capture stopped')
  }, [setMicActive])

  useEffect(() => () => stopCapture(), [stopCapture])

  return { startCapture, stopCapture }
}
