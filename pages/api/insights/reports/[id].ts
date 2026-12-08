import type { NextApiRequest, NextApiResponse } from 'next'
import { getApiSupabaseClient } from '../../../../lib/supabase-api'
import { normalizeReportEdit } from '../../../../lib/insights/edit-content'
import { requireSessionUser } from '../../../../lib/insights/session'

function reportId(req: NextApiRequest): string | null {
  const raw = req.query.id
  if (typeof raw === 'string' && raw) return raw
  if (Array.isArray(raw) && raw[0]) return raw[0]
  return null
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', ['PATCH'])
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const userId = await requireSessionUser(req, res)
  if (!userId) return

  const id = reportId(req)
  if (!id) return res.status(400).json({ error: 'Report id is required' })

  const supabase = getApiSupabaseClient()
  const { data: report, error } = await supabase
    .from('journal_insight_reports')
    .select('id, status, user_id')
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (error || !report) {
    return res.status(404).json({ error: 'Insight report not found' })
  }
  if (report.status !== 'completed') {
    return res.status(409).json({ error: 'Only a completed report can be edited' })
  }

  const edit = normalizeReportEdit(req.body)
  if ('error' in edit) {
    return res.status(400).json({ error: edit.error })
  }

  const { data: updated, error: updateError } = await supabase
    .from('journal_insight_reports')
    .update({
      summary: edit.summary,
      themes: edit.themes,
      patterns: edit.patterns,
      recommendations: edit.recommendations,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (updateError || !updated) {
    return res.status(500).json({ error: 'Failed to save insight report' })
  }

  return res.status(200).json({ success: true, data: updated })
}
