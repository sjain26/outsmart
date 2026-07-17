import React, { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { useAppStore } from '../store/useAppStore'
import { useLLMStream } from '../hooks/useLLMStream'

export default function OverlayPanel() {
  const {
    currentQuestion,
    streamingAnswer,
    isGenerating,
    model,
  } = useAppStore()

  useLLMStream()

  const answerRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    if (answerRef.current) {
      answerRef.current.scrollTop = answerRef.current.scrollHeight
    }
  }, [streamingAnswer])

  useEffect(() => {
    const api = (window as any).electronAPI
    if (!api) return
    const clearHandler = () => useAppStore.getState().clearAnswer()
    const toggleHandler = (_e: any, data: { visible: boolean }) => setVisible(data.visible)
    api.on('llm:clear', clearHandler)
    api.on('overlay:toggle', toggleHandler)
    return () => {
      api.off('llm:clear', clearHandler)
      api.off('overlay:toggle', toggleHandler)
    }
  }, [])

  const hasContent = streamingAnswer || isGenerating || currentQuestion
  if (!visible || !hasContent) return null

  const { hasOpenAIKey, hasAnthropicKey } = useAppStore()
  const modelLabel = model === 'gpt4o'
    ? (hasOpenAIKey ? 'GPT-4o · OpenAI' : 'Llama 3.1 · Groq')
    : (hasAnthropicKey ? 'Claude · Anthropic' : 'Llama 3.3 · Groq')

  return (
    <div
      style={{
        position: 'fixed',
        top: 8,
        right: 8,
        width: 420,
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        background: 'rgba(10, 10, 16, 0.92)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRadius: 14,
        border: '1px solid rgba(255,255,255,0.10)',
        boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
        overflow: 'hidden',
        pointerEvents: 'none',
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.2s ease',
      }}
    >
      {/* Color bar top */}
      <div style={{
        height: 2,
        background: 'linear-gradient(90deg, #6366f1 0%, #a855f7 50%, #ec4899 100%)',
        flexShrink: 0,
      }} />

      <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden' }}>

        {/* Question */}
        {currentQuestion && (
          <div style={{
            background: 'rgba(99,102,241,0.12)',
            border: '1px solid rgba(99,102,241,0.25)',
            borderRadius: 8,
            padding: '7px 10px',
          }}>
            <div style={{ fontSize: 10, color: '#818cf8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 3 }}>
              Question Detected
            </div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.75)', lineHeight: 1.45, fontStyle: 'italic' }}>
              {currentQuestion}
            </div>
          </div>
        )}

        {/* Answer */}
        {(streamingAnswer || isGenerating) && (
          <div
            ref={answerRef}
            style={{
              maxHeight: '65vh',
              overflowY: 'auto',
              scrollbarWidth: 'none',
            }}
          >
            {isGenerating && !streamingAnswer && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'rgba(255,255,255,0.4)', padding: '4px 0' }}>
                <Spinner />
                <span style={{ fontSize: 12 }}>Generating answer…</span>
              </div>
            )}

            {streamingAnswer && (
              <div style={{
                fontSize: 13.5,
                lineHeight: 1.7,
                color: '#e2e8f0',
              }}>
                <MarkdownAnswer text={streamingAnswer} />
                {isGenerating && (
                  <span style={{
                    display: 'inline-block',
                    width: 8,
                    height: 14,
                    background: '#818cf8',
                    marginLeft: 2,
                    verticalAlign: 'text-bottom',
                    animation: 'blink 0.7s step-end infinite',
                  }} />
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderTop: '1px solid rgba(255,255,255,0.07)',
          paddingTop: 8,
          flexShrink: 0,
        }}>
          <span style={{
            fontSize: 10,
            fontWeight: 600,
            padding: '2px 7px',
            borderRadius: 5,
            background: 'rgba(16,185,129,0.15)',
            color: '#34d399',
            border: '1px solid rgba(16,185,129,0.3)',
          }}>
            {modelLabel}
          </span>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.25)', letterSpacing: '0.04em' }}>
            ⌘⇧H hide · ⌘⇧N clear
          </span>
        </div>
      </div>

      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes spin { to{transform:rotate(360deg)} }
      `}</style>
    </div>
  )
}

// ─── Markdown renderer with proper styling ────────────────────────────────────

function MarkdownAnswer({ text }: { text: string }) {
  return (
    <ReactMarkdown
      components={{
        p: ({ children }) => (
          <p style={{ margin: '0 0 8px', lineHeight: 1.65 }}>{children}</p>
        ),
        ul: ({ children }) => (
          <ul style={{ margin: '4px 0 8px', paddingLeft: 18 }}>{children}</ul>
        ),
        ol: ({ children }) => (
          <ol style={{ margin: '4px 0 8px', paddingLeft: 18 }}>{children}</ol>
        ),
        li: ({ children }) => (
          <li style={{ marginBottom: 4, lineHeight: 1.5 }}>{children}</li>
        ),
        strong: ({ children }) => (
          <strong style={{ color: '#f1f5f9', fontWeight: 600 }}>{children}</strong>
        ),
        code: ({ children, className }) => {
          const isBlock = className?.includes('language-')
          return isBlock ? (
            <code style={{
              display: 'block',
              background: 'rgba(0,0,0,0.45)',
              padding: '8px 10px',
              borderRadius: 6,
              fontSize: 12,
              fontFamily: 'Consolas, monospace',
              overflowX: 'auto',
              lineHeight: 1.55,
              margin: '6px 0',
              color: '#a5f3fc',
            }}>{children}</code>
          ) : (
            <code style={{
              background: 'rgba(255,255,255,0.1)',
              padding: '1px 5px',
              borderRadius: 4,
              fontSize: '0.88em',
              fontFamily: 'Consolas, monospace',
              color: '#a5f3fc',
            }}>{children}</code>
          )
        },
        pre: ({ children }) => (
          <pre style={{ margin: '6px 0', overflow: 'visible' }}>{children}</pre>
        ),
        h3: ({ children }) => (
          <h3 style={{ fontSize: 13, fontWeight: 600, color: '#c7d2fe', margin: '10px 0 4px' }}>{children}</h3>
        ),
        h4: ({ children }) => (
          <h4 style={{ fontSize: 12.5, fontWeight: 600, color: '#c7d2fe', margin: '8px 0 3px' }}>{children}</h4>
        ),
        blockquote: ({ children }) => (
          <blockquote style={{
            borderLeft: '3px solid #6366f1',
            paddingLeft: 10,
            margin: '6px 0',
            color: 'rgba(255,255,255,0.6)',
            fontStyle: 'italic',
          }}>{children}</blockquote>
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  )
}

function Spinner() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
      style={{ animation: 'spin 0.8s linear infinite', flexShrink: 0 }}>
      <circle cx="12" cy="12" r="10" stroke="rgba(255,255,255,0.15)" strokeWidth="3" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke="#818cf8" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
