import type { NextApiRequest, NextApiResponse } from 'next'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { activityByWeek, type JournalEntryForInsights } from '../../../lib/insights/eligibility'
import { parseWindowDays, requireSessionUser } from '../../../lib/insights/session'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const userId = await requireSessionUser(req, res)
  if (!userId) return

  const windowDays = parseWindowDays(req.query.window_days, 30)
  if (!windowDays) {
    return res.status(400).json({ error: 'window_days must be 7, 30, or 90' })
  }

  const supabase = getApiSupabaseClient()
  const now = new Date()
  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000)

  const { data: reports, error: reportsError } = await supabase
    .from('journal_insight_reports')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(10)

  if (reportsError) {
    return res.status(500).json({ error: 'Failed to load insight reports' })
  }

  const reportList = reports || []
  const newest = reportList[0]
  const failure = newest?.status === 'failed'
    ? {
        error: newest.error || 'Insight generation failed',
        created_at: newest.created_at,
      }
    : null
  const report = reportList.find((item: { status: string }) => item.status === 'completed') || null

  let suggestions: unknown[] = []
  if (report) {
    const { data, error } = await supabase
      .from('journal_insight_suggestions')
      .select('*')
      .eq('report_id', report.id)
      .eq('user_id', userId)

    if (error) {
      return res.status(500).json({ error: 'Failed to load goal suggestions' })
    }
    suggestions = data || []
  }

  const { data: entries, error: entriesError } = await supabase
    .from('journal_entries')
    .select('id, created_at, transcription, transcription_status, use_transcript_for_insights')
    .eq('user_id', userId)
    .eq('transcription_status', 'completed')
    .eq('use_transcript_for_insights', true)
    .gte('created_at', windowStart.toISOString())

  if (entriesError) {
    return res.status(500).json({ error: 'Failed to load journal activity' })
  }

  const rows = (entries || []) as JournalEntryForInsights[]
  const activity_by_week = activityByWeek(rows, { now, windowDays })

  return res.status(200).json({
    success: true,
    report,
    suggestions,
    failure,
    activity_by_week,
    eligible_count: activity_by_week.reduce((sum, week) => sum + week.count, 0),
  })
}
