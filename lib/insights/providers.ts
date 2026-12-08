import type { EligibleTranscript } from './eligibility'

export const INSIGHT_MODELS = {
  openai_gpt4: 'gpt-4o',
  anthropic_claude: 'claude-sonnet-5-5',
  google_gemini: 'gemini-2.5-flash',
} as const

export type InsightProviderId = keyof typeof INSIGHT_MODELS

export function buildInsightPrompt(entries: EligibleTranscript[]): string {
  const transcripts = entries
    .map((entry) => `ENTRY ${entry.id}\nDATE ${entry.created_at}\n${entry.transcription}`)
    .join('\n\n')

  return [
    'You analyze personal journal transcripts for the person who wrote them.',
    'Return one JSON object with these keys:',
    'summary (string),',
    'themes (array of objects with name and description),',
    'patterns (array of strings),',
    'recommendations (array of strings),',
    'suggested_goals (array of objects with title and description, at most 5),',
    'entry_sentiments (array of objects with entry_id, score, and label).',
    'score is a number from -1 (negative) to 1 (positive).',
    'Use only the entry ids below. Do not invent entries.',
    '',
    transcripts,
  ].join('\n')
}

function textFromAnthropic(body: any): string {
  const blocks = Array.isArray(body?.content) ? body.content : []
  const text = blocks
    .filter((block: any) => block?.type === 'text' && typeof block.text === 'string')
    .map((block: any) => block.text)
    .join('\n')
    .trim()
  if (!text) throw new Error('Claude returned an empty response')
  return text
}

export async function requestInsightText(
  provider: InsightProviderId,
  apiKey: string,
  prompt: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  if (provider === 'openai_gpt4') {
    const response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: INSIGHT_MODELS.openai_gpt4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Return a single JSON object and nothing else.' },
          { role: 'user', content: prompt },
        ],
      }),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(body?.error?.message || 'OpenAI insight request failed')
    }
    const content = body?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('OpenAI returned an empty response')
    }
    return content
  }

  if (provider === 'anthropic_claude') {
    const response = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: INSIGHT_MODELS.anthropic_claude,
        max_tokens: 4096,
        thinking: { type: 'between_tools' },
        messages: [{ role: 'user', content: prompt }],
      }),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(body?.error?.message || 'Claude insight request failed')
    }
    return textFromAnthropic(body)
  }

  const response = await fetchImpl(
    `https://generativelanguage.googleapis.com/v1beta/models/${INSIGHT_MODELS.google_gemini}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  )
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body?.error?.message || 'Gemini insight request failed')
  }
  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Gemini returned an empty response')
  }
  return text
}
