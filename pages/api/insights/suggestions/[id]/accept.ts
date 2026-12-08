import type { NextApiRequest, NextApiResponse } from 'next'
import { GoalsService } from '../../../../../src/services/goals.service'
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
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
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

  let title = suggestion.title as string
  let description = (suggestion.description as string | null) || null
  const body = req.body ?? {}
  if (body.title !== undefined || body.description !== undefined) {
    const text = normalizeSuggestionText(
      body.title !== undefined ? body.title : title,
      body.description !== undefined ? body.description : description
    )
    if ('error' in text) return res.status(400).json({ error: text.error })
    const { error: editError } = await supabase
      .from('journal_insight_suggestions')
      .update({ title: text.title, description: text.description })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single()
    if (editError) {
      return res.status(500).json({ error: 'Failed to save suggestion text' })
    }
    title = text.title
    description = text.description
  }

  try {
    const service = new GoalsService(supabase)
    const goal = await service.createGoal({
      title,
      description: description || undefined,
      status: 'active',
      progress_type: 'manual',
    }, userId)

    const { data: updated, error: updateError } = await supabase
      .from('journal_insight_suggestions')
      .update({ status: 'accepted', goal_id: goal.id })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single()

    if (updateError || !updated) {
      return res.status(500).json({ error: 'Goal was created but the suggestion could not be updated' })
    }

    return res.status(200).json({ success: true, data: updated, goal })
  } catch (createError: any) {
    return res.status(500).json({
      error: 'Failed to create goal',
      details: createError?.message,
    })
  }
}
