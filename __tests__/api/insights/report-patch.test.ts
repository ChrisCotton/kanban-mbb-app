import handler from '../../../pages/api/insights/reports/[id]'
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

const auth = { method: 'PATCH', headers: { authorization: 'Bearer token' }, query: { id: 'report-1' } }

describe('PATCH /api/insights/reports/[id]', () => {
  it('returns 404 when the report is not owned by the session user', async () => {
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_reports: [{ data: null, error: { message: 'not found' } }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, res } = mockRes()

    await handler({ ...auth, body: { summary: 'Edited' } } as any, res)

    expect(status).toHaveBeenCalledWith(404)
    expect(calls.some((call) => call.op === 'update')).toBe(false)
  })

  it('rejects a blank summary', async () => {
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_reports: [{ data: { id: 'report-1', status: 'completed', user_id: 'test-user-id' }, error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, json, res } = mockRes()

    await handler({ ...auth, body: { summary: '   ', themes: [], patterns: [], recommendations: [] } } as any, res)

    expect(status).toHaveBeenCalledWith(400)
    expect(json).toHaveBeenCalledWith({ error: 'Summary is required' })
    expect(calls.some((call) => call.op === 'update')).toBe(false)
  })

  it('rejects a theme that has no name', async () => {
    const saved = { id: 'report-1', summary: 'Edited summary', status: 'completed' }
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_reports: [
        { data: { id: 'report-1', status: 'completed', user_id: 'test-user-id' }, error: null },
        { data: saved, error: null },
      ],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, json, res } = mockRes()

    await handler({
      ...auth,
      body: {
        summary: '  Edited summary  ',
        themes: [
          { name: ' Focus ', description: 'Short blocks' },
          { name: '   ', description: 'drop' },
        ],
        patterns: [' Morning notes ', ''],
        recommendations: ['Keep Tuesday', '  '],
      },
    } as any, res)

    expect(status).toHaveBeenCalledWith(400)
    expect(json).toHaveBeenCalledWith({ error: 'Each theme needs a name' })
  })

  it('drops blank list items and saves the rest', async () => {
    const saved = { id: 'report-1', summary: 'Edited summary', status: 'completed' }
    const { supabase, calls } = createInsightsSupabase({
      journal_insight_reports: [
        { data: { id: 'report-1', status: 'completed', user_id: 'test-user-id' }, error: null },
        { data: saved, error: null },
      ],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const { status, json, res } = mockRes()

    await handler({
      ...auth,
      body: {
        summary: '  Edited summary  ',
        themes: [{ name: ' Focus ', description: 'Short blocks' }],
        patterns: [' Morning notes ', ''],
        recommendations: ['Keep Tuesday', '  '],
      },
    } as any, res)

    expect(status).toHaveBeenCalledWith(200)
    const update = calls.find((call) => call.op === 'update')
    expect(update?.payload).toEqual({
      summary: 'Edited summary',
      themes: [{ name: 'Focus', description: 'Short blocks' }],
      patterns: ['Morning notes'],
      recommendations: ['Keep Tuesday'],
    })
    expect(json.mock.calls[0][0].data).toEqual(saved)
  })
})
