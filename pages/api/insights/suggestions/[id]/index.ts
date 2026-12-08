import type { NextApiRequest, NextApiResponse } from 'next'
import { getApiSupabaseClient } from '../../../../../lib/supabase-api'
import { normalizeSuggestionText } from '../../../../../lib/insights/edit-content'
import { requireSessionUser } from '../../../../../lib/insights/session'

function suggestionId(req: NextApiRequest): string | null {
  const raw = req.query.id
  if (typeof raw === 'string' && raw) return raw
  if (Array.isArray(raw) && raw[0]) return raw[0]
  return null
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.setHeader('Allow', ['PATCH', 'DELETE'])
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const userId = await requireSessionUser(req, res)
  if (!userId) return

  const id = suggestionId(req)
  if (!id) return res.status(400).json({ error: 'Suggestion id is required' })

  const supabase = getApiSupabaseClient()
  const { data: suggestion, error } = await supabase
    .from('journal_insight_suggestions')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (error || !suggestion) {
    return res.status(404).json({ error: 'Suggestion not found' })
  }
  if (suggestion.status !== 'pending') {
    return res.status(409).json({ error: 'Suggestion is no longer pending' })
  }

  if (req.method === 'DELETE') {
    const { error: deleteError } = await supabase
      .from('journal_insight_suggestions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)

    if (deleteError) {
      return res.status(500).json({ error: 'Failed to remove suggestion' })
    }
    return res.status(200).json({ success: true })
  }

  const text = normalizeSuggestionText(
    req.body?.title !== undefined ? req.body.title : suggestion.title,
    req.body?.description !== undefined ? req.body.description : suggestion.description
  )
  if ('error' in text) return res.status(400).json({ error: text.error })

  const { data: updated, error: updateError } = await supabase
    .from('journal_insight_suggestions')
    .update({ title: text.title, description: text.description })
    .eq('id', id)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (updateError || !updated) {
    return res.status(500).json({ error: 'Failed to update suggestion' })
  }

  return res.status(200).json({ success: true, data: updated })
}
