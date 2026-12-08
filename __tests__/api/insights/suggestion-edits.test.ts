import postHandler from '../../../pages/api/insights/suggestions/index'
import itemHandler from '../../../pages/api/insights/suggestions/[id]/index'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { createInsightsSupabase } from './supabase-mock'

jest.mock('../../../lib/supabase-api', () => ({
  getApiSupabaseClient: jest.fn(),
}))

function mockRes() {
  const json = jest.fn()
  const status = jest.fn(() => ({ json }))
  return { json, status, res: { status, json, setHeader: jest.fn() } as any }
}

describe('suggestion edits', () => {
  it('adds a pending suggestion to a completed report', async () => {
    const created = { id: 'sug-new', title: 'New goal', description: null, status: 'pending' }
    const { supabase } = createInsightsSupabase({
      journal_insight_reports: [{ data: { id: 'report-1', status: 'completed' }, error: null }],
      journal_insight_suggestions: [{ data: created, error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, json, res } = mockRes()

    await postHandler({
      method: 'POST',
      headers: { authorization: 'Bearer token' },
      body: { report_id: 'report-1', title: ' New goal ', description: '' },
    } as any, res)

    expect(status).toHaveBeenCalledWith(201)
    expect(json.mock.calls[0][0].data.status).toBe('pending')
  })

  it('refuses to update an accepted suggestion', async () => {
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_suggestions: [{
        data: { id: 'sug-1', status: 'accepted', title: 'Done', user_id: 'test-user-id' },
        error: null,
      }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, res } = mockRes()

    await itemHandler({
      method: 'PATCH',
      headers: { authorization: 'Bearer token' },
      query: { id: 'sug-1' },
      body: { title: 'Changed' },
    } as any, res)

    expect(status).toHaveBeenCalledWith(409)
    expect(calls.some((call) => call.op === 'update')).toBe(false)
  })

  it('refuses to delete an accepted suggestion', async () => {
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_suggestions: [{
        data: { id: 'sug-1', status: 'accepted', title: 'Done', user_id: 'test-user-id' },
        error: null,
      }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, res } = mockRes()

    await itemHandler({
      method: 'DELETE',
      headers: { authorization: 'Bearer token' },
      query: { id: 'sug-1' },
    } as any, res)

    expect(status).toHaveBeenCalledWith(409)
    expect(calls.some((call) => call.op === 'delete')).toBe(false)
  })
})
