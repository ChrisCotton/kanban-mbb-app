export const MAX_INSIGHT_ENTRIES = 20
export const TRANSCRIPT_CHAR_LIMIT = 2000

export interface JournalEntryForInsights {
  id: string
  created_at: string
  transcription: string | null
  transcription_status: string
  use_transcript_for_insights: boolean
}

export interface EligibleTranscript {
  id: string
  created_at: string
  transcription: string
}

export interface WeekCount {
  week_start: string
  count: number
}

export interface SentimentPoint {
  entry_date: string
  score: number
}

export interface WeekSentiment {
  week_start: string
  average_score: number
  count: number
}

function windowStart(now: Date, windowDays: number): number {
  return now.getTime() - windowDays * 24 * 60 * 60 * 1000
}

function isEligible(entry: JournalEntryForInsights, sinceMs: number): boolean {
  if (entry.transcription_status !== 'completed') return false
  if (!entry.use_transcript_for_insights) return false
  if (!entry.transcription || entry.transcription.trim().length === 0) return false
  const created = new Date(entry.created_at).getTime()
  return !Number.isNaN(created) && created >= sinceMs
}

/** Monday of the UTC week containing `iso`, as YYYY-MM-DD. */
export function utcWeekStart(iso: string): string {
  const date = new Date(iso)
  const day = date.getUTCDay()
  const mondayOffset = (day + 6) % 7
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  start.setUTCDate(start.getUTCDate() - mondayOffset)
  return start.toISOString().slice(0, 10)
}

export function selectEligibleEntries(
  entries: JournalEntryForInsights[],
  options: { now: Date; windowDays: number; limit?: number; transcriptCharLimit?: number }
): EligibleTranscript[] {
  const sinceMs = windowStart(options.now, options.windowDays)
  const limit = options.limit ?? MAX_INSIGHT_ENTRIES
  const transcriptCharLimit = options.transcriptCharLimit ?? TRANSCRIPT_CHAR_LIMIT

  return entries
    .filter((entry) => isEligible(entry, sinceMs))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit)
    .map((entry) => ({
      id: entry.id,
      created_at: entry.created_at,
      transcription: entry.transcription!.trim().slice(0, transcriptCharLimit),
    }))
}

export function activityByWeek(
  entries: JournalEntryForInsights[],
  options: { now: Date; windowDays: number }
): WeekCount[] {
  const sinceMs = windowStart(options.now, options.windowDays)
  const counts = new Map<string, number>()

  for (const entry of entries) {
    if (!isEligible(entry, sinceMs)) continue
    const week = utcWeekStart(entry.created_at)
    counts.set(week, (counts.get(week) ?? 0) + 1)
  }

  return Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week_start, count]) => ({ week_start, count }))
}

export function sentimentByWeek(points: SentimentPoint[]): WeekSentiment[] {
  const buckets = new Map<string, { total: number; count: number }>()

  for (const point of points) {
    const week = utcWeekStart(point.entry_date)
    const current = buckets.get(week) ?? { total: 0, count: 0 }
    current.total += point.score
    current.count += 1
    buckets.set(week, current)
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week_start, bucket]) => ({
      week_start,
      average_score: Math.round((bucket.total / bucket.count) * 100) / 100,
      count: bucket.count,
    }))
}
