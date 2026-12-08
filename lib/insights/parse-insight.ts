import type { EligibleTranscript } from './eligibility'

export interface InsightTheme {
  name: string
  description: string
}

export interface SuggestedGoal {
  title: string
  description: string
}

export interface EntrySentiment {
  entry_id: string
  entry_date: string
  score: number
  label: string
}

export interface InsightPayload {
  summary: string
  themes: InsightTheme[]
  patterns: string[]
  recommendations: string[]
  suggested_goals: SuggestedGoal[]
  entry_sentiments: EntrySentiment[]
}

const MAX_GOALS = 5
const MAX_TITLE = 255

function unwrapJson(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
}

function clampScore(score: number): number {
  return Math.max(-1, Math.min(1, score))
}

export function parseInsightResponse(
  raw: string,
  entries: Pick<EligibleTranscript, 'id' | 'created_at'>[]
): InsightPayload {
  let parsed: unknown
  try {
    parsed = JSON.parse(unwrapJson(raw))
  } catch {
    throw new Error('Model did not return JSON')
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Model did not return JSON')
  }

  const record = parsed as Record<string, unknown>
  if (typeof record.summary !== 'string' || record.summary.trim().length === 0) {
    throw new Error('Model response is missing a summary')
  }

  const dates = new Map(entries.map((entry) => [entry.id, entry.created_at]))

  const themes = Array.isArray(record.themes)
    ? record.themes.flatMap((theme) => {
        if (!theme || typeof theme !== 'object') return []
        const item = theme as Record<string, unknown>
        if (typeof item.name !== 'string' || typeof item.description !== 'string') return []
        if (!item.name.trim()) return []
        return [{ name: item.name.trim(), description: item.description.trim() }]
      })
    : []

  const suggested_goals = (Array.isArray(record.suggested_goals) ? record.suggested_goals : []).flatMap((goal) => {
    if (!goal || typeof goal !== 'object') return []
    const item = goal as Record<string, unknown>
    if (typeof item.title !== 'string' || !item.title.trim()) return []
    const description = typeof item.description === 'string' ? item.description.trim() : ''
    return [{ title: item.title.trim().slice(0, MAX_TITLE), description }]
  }).slice(0, MAX_GOALS)

  const entry_sentiments = (Array.isArray(record.entry_sentiments) ? record.entry_sentiments : []).flatMap((point) => {
    if (!point || typeof point !== 'object') return []
    const item = point as Record<string, unknown>
    if (typeof item.entry_id !== 'string' || !dates.has(item.entry_id)) return []
    if (typeof item.score !== 'number' || Number.isNaN(item.score)) return []
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : 'neutral'
    return [{
      entry_id: item.entry_id,
      entry_date: dates.get(item.entry_id) as string,
      score: clampScore(item.score),
      label,
    }]
  })

  return {
    summary: record.summary.trim(),
    themes,
    patterns: asStringList(record.patterns),
    recommendations: asStringList(record.recommendations),
    suggested_goals,
    entry_sentiments,
  }
}
