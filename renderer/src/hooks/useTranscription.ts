// With Web Speech API, transcription happens client-side.
// This hook is kept for any manual/fallback HTTP transcription needs.
import { useCallback } from 'react'
import { useAppStore } from '../store/useAppStore'

export function useTranscription() {
  const { setIsTranscribing, addTranscript, setCurrentQuestion } = useAppStore()

  // Called by useAudioCapture when a final transcript arrives
  const handleFinalTranscript = useCallback((text: string, isQuestion: boolean) => {
    setIsTranscribing(false)
    const entry = {
      id: `${Date.now()}-${Math.random()}`,
      text,
      isQuestion,
      timestamp: Date.now(),
    }
    addTranscript(entry)
    if (isQuestion) setCurrentQuestion(text)
  }, [setIsTranscribing, addTranscript, setCurrentQuestion])

  return { handleFinalTranscript }
}
