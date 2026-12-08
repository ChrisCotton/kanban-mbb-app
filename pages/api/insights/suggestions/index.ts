import type { NextApiRequest, NextApiResponse } from 'next'
import { getApiSupabaseClient } from '../../../../lib/supabase-api'
import { normalizeSuggestionText } from '../../../../lib/insights/edit-content'
import { requireSessionUser } from '../../../../lib/insights/session'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const userId = await requireSessionUser(req, res)
  if (!userId) return

  const reportId = typeof req.body?.report_id === 'string' ? req.body.report_id : ''
  if (!reportId) return res.status(400).json({ error: 'report_id is required' })

  const text = normalizeSuggestionText(req.body?.title, req.body?.description)
  if ('error' in text) return res.status(400).json({ error: text.error })

  const supabase = getApiSupabaseClient()
  const { data: report, error } = await supabase
    .from('journal_insight_reports')
    .select('id, status')
    .eq('id', reportId)
    .eq('user_id', userId)
    .single()

  if (error || !report) {
    return res.status(404).json({ error: 'Insight report not found' })
  }
  if (report.status !== 'completed') {
    return res.status(409).json({ error: 'Only a completed report can receive suggestions' })
  }

  const { data: created, error: insertError } = await supabase
    .from('journal_insight_suggestions')
    .insert({
      report_id: reportId,
      user_id: userId,
      title: text.title,
      description: text.description,
      status: 'pending',
    })
    .select('*')
    .single()

  if (insertError || !created) {
    return res.status(500).json({ error: 'Failed to add suggestion' })
  }

  return res.status(201).json({ success: true, data: created })
}
