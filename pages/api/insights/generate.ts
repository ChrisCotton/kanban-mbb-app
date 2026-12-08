import type { NextApiRequest, NextApiResponse } from 'next'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { selectEligibleEntries, type JournalEntryForInsights } from '../../../lib/insights/eligibility'
import { isSupportedProvider, resolveInsightApiKey } from '../../../lib/insights/keys'
import { parseInsightResponse, type InsightPayload } from '../../../lib/insights/parse-insight'
import { buildInsightPrompt, requestInsightText } from '../../../lib/insights/providers'
import { parseWindowDays, requireSessionUser } from '../../../lib/insights/session'

const NO_TRANSCRIPTS =
  'Transcribe a journal entry and leave Use for AI Insights checked on the transcript.'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const userId = await requireSessionUser(req, res)
  if (!userId) return

  const windowDays = parseWindowDays(req.body?.window_days)
  if (!windowDays) {
    return res.status(400).json({ error: 'window_days must be 7, 30, or 90' })
  }

  const supabase = getApiSupabaseClient()
  const { data: profile, error: profileError } = await supabase
    .from('user_profile')
    .select('ai_journal_insight_provider, openai_api_key, anthropic_claude_api_key, google_gemini_api_key')
    .eq('user_id', userId)
    .single()

  if (profileError || !profile) {
    return res.status(400).json({ error: 'Add an insight provider in Profile before generating insights.' })
  }

  const provider = profile.ai_journal_insight_provider as string
  if (provider === 'cognee_memory') {
    return res.status(400).json({
      error: 'Cognee is not available yet. Choose GPT-4, Claude, or Gemini in Profile.',
    })
  }
  if (!isSupportedProvider(provider)) {
    return res.status(400).json({ error: 'Choose GPT-4, Claude, or Gemini in Profile.' })
  }

  const apiKey = resolveInsightApiKey(provider, profile)
  if (!apiKey) {
    return res.status(400).json({ error: 'Add the API key for your insight provider in Profile.' })
  }

  const now = new Date()
  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000)
  const { data: rows, error: entriesError } = await supabase
    .from('journal_entries')
    .select('id, created_at, transcription, transcription_status, use_transcript_for_insights')
    .eq('user_id', userId)
    .eq('transcription_status', 'completed')
    .eq('use_transcript_for_insights', true)
    .gte('created_at', windowStart.toISOString())
    .order('created_at', { ascending: false })

  if (entriesError) {
    return res.status(500).json({ error: 'Failed to load journal entries' })
  }

  const selected = selectEligibleEntries((rows || []) as JournalEntryForInsights[], {
    now,
    windowDays,
  })

  if (selected.length === 0) {
    return res.status(400).json({ error: NO_TRANSCRIPTS })
  }

  const prompt = buildInsightPrompt(selected)
  let lastError = 'Model returned invalid JSON'
  let payload: InsightPayload | null = null

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const text = await requestInsightText(provider, apiKey, prompt)
      payload = parseInsightResponse(text, selected)
      break
    } catch (error: any) {
      lastError = error?.message || lastError
      payload = null
    }
  }

  if (!payload) {
    await supabase.from('journal_insight_reports').insert({
      user_id: userId,
      provider,
      status: 'failed',
      window_start: windowStart.toISOString(),
      window_end: now.toISOString(),
      entry_ids: selected.map((entry) => entry.id),
      summary: null,
      themes: [],
      patterns: [],
      recommendations: [],
      entry_sentiments: [],
      error: lastError,
    }).select('*').single()

    return res.status(502).json({ error: lastError })
  }

  const { data: report, error: reportError } = await supabase
    .from('journal_insight_reports')
    .insert({
      user_id: userId,
      provider,
      status: 'completed',
      window_start: windowStart.toISOString(),
      window_end: now.toISOString(),
      entry_ids: selected.map((entry) => entry.id),
      summary: payload.summary,
      themes: payload.themes,
      patterns: payload.patterns,
      recommendations: payload.recommendations,
      entry_sentiments: payload.entry_sentiments,
      error: null,
    })
    .select('*')
    .single()

  if (reportError || !report) {
    return res.status(500).json({ error: 'Failed to save insight report' })
  }

  let suggestions: unknown[] = []
  if (payload.suggested_goals.length > 0) {
    const { data: saved, error: suggestionError } = await supabase
      .from('journal_insight_suggestions')
      .insert(payload.suggested_goals.map((goal) => ({
        report_id: report.id,
        user_id: userId,
        title: goal.title,
        description: goal.description || null,
        status: 'pending',
      })))
      .select('*')

    if (suggestionError) {
      return res.status(500).json({ error: 'Failed to save goal suggestions' })
    }
    suggestions = saved || []
  }

  return res.status(200).json({
    success: true,
    data: report,
    suggestions,
  })
}
