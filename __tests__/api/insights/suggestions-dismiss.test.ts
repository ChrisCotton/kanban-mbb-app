import handler from '../../../pages/api/insights/suggestions/[id]/dismiss'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { GoalsService } from '../../../src/services/goals.service'
import { createInsightsSupabase } from './supabase-mock'

jest.mock('../../../lib/supabase-api', () => ({
  getApiSupabaseClient: jest.fn(),
}))

jest.mock('../../../src/services/goals.service')

describe('POST /api/insights/suggestions/[id]/dismiss', () => {
  it('marks the suggestion dismissed and does not create a goal', async () => {
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_suggestions: [
        {
          data: {
            id: 'sug-1',
            user_id: 'test-user-id',
            title: 'Morning note',
            description: null,
            status: 'pending',
            goal_id: null,
          },
          error: null,
        },
        { data: { id: 'sug-1', status: 'dismissed', goal_id: null }, error: null },
      ],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const json = jest.fn()
    const status = jest.fn(() => ({ json }))

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, query: { id: 'sug-1' } } as any,
      { status, json, setHeader: jest.fn() } as any
    )

    expect(GoalsService).not.toHaveBeenCalled()
    expect(calls.some((call) => call.op === 'update' && (call.payload as any).status === 'dismissed')).toBe(true)
    expect(calls.some((call) => call.op === 'update' && (call.payload as any).goal_id)).toBe(false)
    expect(status).toHaveBeenCalledWith(200)
  })
})
