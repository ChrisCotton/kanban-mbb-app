import handler from '../../../pages/api/insights/generate'
import { getApiSupabaseClient } from '../../../lib/supabase-api'
import { createInsightsSupabase } from './supabase-mock'

jest.mock('../../../lib/supabase-api', () => ({
  getApiSupabaseClient: jest.fn(),
}))

const USER = 'test-user-id'
const NOW = new Date('2026-12-06T12:00:00.000Z')

function profile(overrides: Record<string, unknown> = {}) {
  return {
    ai_journal_insight_provider: 'openai_gpt4',
    openai_api_key: 'sk-test',
    anthropic_claude_api_key: null,
    google_gemini_api_key: null,
    ...overrides,
  }
}

function entry(id: string, hoursAgo: number) {
  return {
    id,
    created_at: new Date(NOW.getTime() - hoursAgo * 60 * 60 * 1000).toISOString(),
    transcription: `Transcript ${id} ` + 'word '.repeat(100),
    transcription_status: 'completed',
    use_transcript_for_insights: true,
    title: id,
  }
}

function insightJson(entryId: string) {
  return JSON.stringify({
    summary: 'A steady week.',
    themes: [{ name: 'Shipping', description: 'You finished small tasks.' }],
    patterns: ['You write in the morning'],
    recommendations: ['Block 25 minutes tomorrow'],
    suggested_goals: [{ title: 'Morning note', description: 'Write before opening the board.' }],
    entry_sentiments: [{ entry_id: entryId, score: 0.4, label: 'positive' }],
  })
}

function mockRes() {
  const json = jest.fn()
  const status = jest.fn(() => ({ json }))
  const setHeader = jest.fn()
  return { status, json, setHeader, res: { status, json, setHeader } as any }
}

describe('POST /api/insights/generate', () => {
  const originalFetch = global.fetch
  const originalOpenAiKey = process.env.OPENAI_API_KEY

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    jest.setSystemTime(NOW)
    delete process.env.OPENAI_API_KEY
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.GEMINI_API_KEY
  })

  afterEach(() => {
    global.fetch = originalFetch
    process.env.OPENAI_API_KEY = originalOpenAiKey
    jest.useRealTimers()
  })

  it('returns 401 without a bearer token and does not call the model', async () => {
    const fetchMock = jest.fn()
    global.fetch = fetchMock as any
    const { status, json, res } = mockRes()

    await handler({ method: 'POST', headers: {}, body: { window_days: 30 } } as any, res)

    expect(status).toHaveBeenCalledWith(401)
    expect(json).toHaveBeenCalledWith({ error: 'Authentication required' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects Cognee before calling the model', async () => {
    const { supabase } = createInsightsSupabase({
      user_profile: [{ data: profile({ ai_journal_insight_provider: 'cognee_memory' }), error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const fetchMock = jest.fn()
    global.fetch = fetchMock as any
    const { status, json, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, body: { window_days: 30 } } as any,
      res
    )

    expect(status).toHaveBeenCalledWith(400)
    expect(json.mock.calls[0][0].error).toMatch(/GPT-4|Claude|Gemini/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a missing API key before calling the model', async () => {
    const { supabase } = createInsightsSupabase({
      user_profile: [{ data: profile({ openai_api_key: null }), error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const fetchMock = jest.fn()
    global.fetch = fetchMock as any
    const { status, json, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, body: { window_days: 30, user_id: 'someone-else' } } as any,
      res
    )

    expect(status).toHaveBeenCalledWith(400)
    expect(json.mock.calls[0][0].error).toMatch(/Profile/)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(supabase.auth.getUser).toHaveBeenCalled()
  })

  it('returns 400 when no completed flagged transcripts are in the window', async () => {
    const { supabase, calls } = createInsightsSupabase({
      user_profile: [{ data: profile(), error: null }],
      journal_entries: [{ data: [], error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const fetchMock = jest.fn()
    global.fetch = fetchMock as any
    const { status, json, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, body: { window_days: 30 } } as any,
      res
    )

    expect(status).toHaveBeenCalledWith(400)
    expect(json.mock.calls[0][0].error).toMatch(/transcri/i)
    expect(fetchMock).not.toHaveBeenCalled()
    const entryCall = calls.find((call) => call.table === 'journal_entries')
    expect(entryCall?.filters).toEqual(
      expect.arrayContaining([
        ['user_id', USER],
        ['transcription_status', 'completed'],
        ['use_transcript_for_insights', true],
      ])
    )
  })

  it('sends at most 20 newest transcripts and stores the report plus suggestion', async () => {
    const entries = Array.from({ length: 25 }, (_, index) => entry(`keep-${index}`, index))
    const reportRow = {
      id: 'report-1',
      user_id: USER,
      status: 'completed',
      summary: 'A steady week.',
      themes: [],
      patterns: [],
      recommendations: [],
      entry_sentiments: [],
      provider: 'openai_gpt4',
    }
    const suggestionRow = {
      id: 'sug-1',
      report_id: 'report-1',
      user_id: USER,
      title: 'Morning note',
      description: 'Write before opening the board.',
      status: 'pending',
      goal_id: null,
    }
    const { supabase, calls } = createInsightsSupabase({
      user_profile: [{ data: profile(), error: null }],
      journal_entries: [{ data: entries, error: null }],
      journal_insight_reports: [{ data: reportRow, error: null }],
      journal_insight_suggestions: [{ data: [suggestionRow], error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)

    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: insightJson('keep-0') } }],
      }),
    }))
    global.fetch = fetchMock as any
    const { status, json, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, body: { window_days: 30 } } as any,
      res
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer sk-test')
    const body = JSON.parse(init.body)
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.messages[1].content).toContain('keep-0')
    expect(body.messages[1].content).toContain('keep-19')
    expect(body.messages[1].content).not.toContain('keep-20')
    expect(status).toHaveBeenCalledWith(200)
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({ id: 'report-1' }),
        suggestions: [suggestionRow],
      })
    )
    const reportInsert = calls.find((call) => call.table === 'journal_insight_reports' && call.op === 'insert')
    expect(reportInsert?.payload).toEqual(
      expect.objectContaining({
        user_id: USER,
        status: 'completed',
        provider: 'openai_gpt4',
      })
    )
    expect((reportInsert?.payload as { entry_ids: string[] }).entry_ids).toHaveLength(20)
  })

  it('stores a failed report and returns 502 when the model JSON stays invalid', async () => {
    const { supabase, calls } = createInsightsSupabase({
      user_profile: [{ data: profile(), error: null }],
      journal_entries: [{ data: [entry('keep-0', 1)], error: null }],
      journal_insight_reports: [{ data: { id: 'failed-1', status: 'failed' }, error: null }],
    })
    ;(getApiSupabaseClient as jest.Mock).mockReturnValue(supabase)
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'nope' } }] }),
    }))
    global.fetch = fetchMock as any
    const { status, res } = mockRes()

    await handler(
      { method: 'POST', headers: { authorization: 'Bearer token' }, body: { window_days: 7 } } as any,
      res
    )

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(status).toHaveBeenCalledWith(502)
    const reportInsert = calls.find((call) => call.table === 'journal_insight_reports' && call.op === 'insert')
    expect(reportInsert?.payload).toEqual(
      expect.objectContaining({
        status: 'failed',
        user_id: USER,
      })
    )
  })
})
