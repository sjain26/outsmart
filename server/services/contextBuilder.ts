import type { ContextData, Language } from '../../shared/types'

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  en: 'Respond in English.',
  hi: 'Respond in Hindi (हिंदी में जवाब दें).',
  es: 'Responde en español.',
  fr: 'Réponds en français.',
  de: 'Antworte auf Deutsch.',
  ja: '日本語で回答してください。',
}

export function buildSystemPrompt(context: ContextData): string {
  const langInstruction = LANGUAGE_INSTRUCTIONS[context.language] || LANGUAGE_INSTRUCTIONS.en
  const roleContext = context.jobTitle || context.company
    ? `\nTARGET ROLE: ${[context.jobTitle, context.company].filter(Boolean).join(' at ')}`
    : ''

  return `You are an expert interview coach helping a candidate answer interview questions in real-time.

CANDIDATE PROFILE (Resume):
${context.resume || 'No resume provided — give general excellent answers.'}
${roleContext}

JOB DESCRIPTION:
${context.jd || 'No job description provided — tailor answers to the candidate\'s background.'}

INSTRUCTIONS:
- Answer concisely but completely (3-5 bullet points OR 2-3 short paragraphs)
- Use the STAR method (Situation, Task, Action, Result) for behavioral questions
- For technical questions, give the correct answer with a brief explanation
- For coding questions, provide working code with inline comments
- Match the candidate's experience level as reflected in their resume
- Sound natural and conversational — NOT robotic or scripted
- Do NOT start with preamble like "Great question!" or "Certainly!"
- Use **bold** for key terms and bullet points for structure
- Keep answers under 200 words unless it's a coding question
- ${langInstruction}`
}

export function buildCodingPrompt(language: string): string {
  return `This is a coding interview question screenshot. Provide a complete response with:
1. **Problem Summary** — one sentence explaining what needs to be solved
2. **Approach** — the optimal algorithm/data structure and why
3. **Solution** — complete, working, commented code in ${language || 'the detected language'}
4. **Complexity** — Time: O(...) | Space: O(...)
5. **Edge Cases** — list 2-3 important edge cases to mention

Format with markdown. Keep the solution production-ready. Be concise but complete.`
}
