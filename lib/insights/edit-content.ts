export interface InsightThemeInput {
  name: string
  description: string
}

export interface ReportEdit {
  summary: string
  themes: InsightThemeInput[]
  patterns: string[]
  recommendations: string[]
}

export interface SuggestionText {
  title: string
  description: string | null
}

function cleanStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

export function normalizeReportEdit(body: unknown): ReportEdit | { error: string } {
  const record = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  if (typeof record.summary !== 'string' || record.summary.trim().length === 0) {
    return { error: 'Summary is required' }
  }

  const themes: InsightThemeInput[] = []
  const rawThemes = Array.isArray(record.themes) ? record.themes : []
  for (const theme of rawThemes) {
    if (!theme || typeof theme !== 'object') {
      return { error: 'Each theme needs a name' }
    }
    const item = theme as Record<string, unknown>
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!name) return { error: 'Each theme needs a name' }
    const description = typeof item.description === 'string' ? item.description.trim() : ''
    themes.push({ name, description })
  }

  return {
    summary: record.summary.trim(),
    themes,
    patterns: cleanStrings(record.patterns),
    recommendations: cleanStrings(record.recommendations),
  }
}

export function normalizeSuggestionText(title: unknown, description: unknown): SuggestionText | { error: string } {
  if (typeof title !== 'string' || title.trim().length === 0) {
    return { error: 'Title is required' }
  }
  const trimmed = title.trim()
  if (trimmed.length > 255) {
    return { error: 'Title must be 255 characters or less' }
  }
  const text = typeof description === 'string' ? description.trim() : ''
  return { title: trimmed, description: text.length > 0 ? text : null }
}
