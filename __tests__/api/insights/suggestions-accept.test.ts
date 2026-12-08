import handler from '../../../pages/api/insights/suggestions/[id]/accept'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { GoalsService } from '../../../src/services/goals.service'
import { createInsightsSupabase } from './supabase-mock'

jest.mock('../../../lib/supabase-api', () => ({
  getApiSupabaseClient: jest.fn(),
}))

jest.mock('../../../src/services/goals.service')

const suggestion = {
  id: 'sug-1',
  user_id: 'test-user-id',
  title: 'Morning note',
  description: 'Write before opening the board.',
  status: 'pending',
  goal_id: null,
  report_id: 'report-1',
}

function mockRes() {
  const json = jest.fn()
  const status = jest.fn(() => ({ json }))
  return { json, status, res: { status, json, setHeader: jest.fn() } as any }
}

describe('POST /api/insights/suggestions/[id]/accept', () => {
  const createGoal = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    ;(GoalsService as jest.MockedClass<typeof GoalsService>).mockImplementation(() => ({ createGoal } as any))
  })

  it('creates a goal and stores its id on the suggestion', async () => {
    createGoal.mockResolvedValue({ id: 'goal-1', title: suggestion.title })
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_suggestions: [
        { data: suggestion, error: null },
        { data: { ...suggestion, status: 'accepted', goal_id: 'goal-1' }, error: null },
      ],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, json, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, query: { id: 'sug-1' } } as any,
      res
    )

    expect(createGoal).toHaveBeenCalledWith(
      {
        title: 'Morning note',
        description: 'Write before opening the board.',
        status: 'active',
        progress_type: 'manual',
      },
      'test-user-id'
    )
    expect(calls.some((call) => call.op === 'update' && (call.payload as any).goal_id === 'goal-1')).toBe(true)
    expect(status).toHaveBeenCalledWith(200)
    expect(json.mock.calls[0][0].data.goal_id).toBe('goal-1')
  })

  it('leaves the suggestion pending when goal creation fails', async () => {
    createGoal.mockRejectedValue(new Error('insert failed'))
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_suggestions: [{ data: suggestion, error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, query: { id: 'sug-1' } } as any,
      res
    )

    expect(status).toHaveBeenCalledWith(500)
    expect(calls.some((call) => call.op === 'update')).toBe(false)
  })

  it('creates the goal from the edited title instead of the original', async () => {
    createGoal.mockResolvedValue({ id: 'goal-2', title: 'Edited title' })
    const { supabase } = createInsightsSupabase({
      journal_insight_suggestions: [
        { data: suggestion, error: null },
        { data: { ...suggestion, title: 'Edited title' }, error: null },
        { data: { ...suggestion, title: 'Edited title', status: 'accepted', goal_id: 'goal-2' }, error: null },
      ],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, res } = mockRes()

    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer token' },
        query: { id: 'sug-1' },
        body: { title: ' Edited title ', description: 'Updated text' },
      } as any,
      res
    )

    expect(createGoal).toHaveBeenCalledWith(
      {
        title: 'Edited title',
        description: 'Updated text',
        status: 'active',
        progress_type: 'manual',
      },
      'test-user-id'
    )
    expect(status).toHaveBeenCalledWith(200)
  })
})
