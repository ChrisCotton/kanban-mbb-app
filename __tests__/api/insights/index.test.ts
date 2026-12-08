import handler from '../../../pages/api/insights/index'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { createInsightsSupabase } from './supabase-mock'

jest.mock('../../../lib/supabase-api', () => ({
  getApiSupabaseClient: jest.fn(),
}))

describe('GET /api/insights', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-06T12:00:00.000Z'))
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('returns weekly activity for eligible entries and the latest completed report', async () => {
    const completed = {
      id: 'report-old',
      status: 'completed',
      summary: 'Earlier report',
      themes: [{ name: 'Focus', description: 'Short blocks' }],
      patterns: [],
      recommendations: [],
      entry_sentiments: [],
      created_at: '2026-12-01T00:00:00.000Z',
    }
    const { supabase } = createInsightsSupabase({
      journal_insight_reports: [{
        data: [
          { id: 'report-new', status: 'failed', error: 'Model returned invalid JSON', created_at: '2026-12-06T00:00:00.000Z' },
          completed,
        ],
        error: null,
      }],
      journal_insight_suggestions: [{
        data: [{ id: 'sug-1', title: 'Keep notes', status: 'pending', report_id: 'report-old' }],
        error: null,
      }],
      journal_entries: [{
        data: [
          {
            id: 'a',
            created_at: '2026-12-01T10:00:00.000Z',
            transcription: 'one',
            transcription_status: 'completed',
            use_transcript_for_insights: true,
          },
          {
            id: 'b',
            created_at: '2026-12-03T10:00:00.000Z',
            transcription: 'two',
            transcription_status: 'completed',
            use_transcript_for_insights: true,
          },
          {
            id: 'c',
            created_at: '2026-11-24T10:00:00.000Z',
            transcription: 'three',
            transcription_status: 'completed',
            use_transcript_for_insights: true,
          },
        ],
        error: null,
      }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)

    const json = jest.fn()
    const status = jest.fn(() => ({ json }))
    await handler(
      { method: 'GET', headers: { authorization: 'Bearer token' }, query: { window_days: '30' } } as any,
      { status, json, setHeader: jest.fn() } as any
    )

    expect(status).toHaveBeenCalledWith(200)
    expect(json).toHaveBeenCalledWith({
      success: true,
      report: completed,
      suggestions: [{ id: 'sug-1', title: 'Keep notes', status: 'pending', report_id: 'report-old' }],
      failure: { error: 'Model returned invalid JSON', created_at: '2026-12-06T00:00:00.000Z' },
      activity_by_week: [
        { week_start: '2026-11-23', count: 1 },
        { week_start: '2026-11-30', count: 2 },
      ],
      eligible_count: 3,
    })
  })
})
