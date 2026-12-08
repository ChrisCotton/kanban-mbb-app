import { parseInsightResponse } from './parse-insight'

const entries = [
  { id: 'entry-a', created_at: '2026-12-01T00:00:00.000Z' },
  { id: 'entry-b', created_at: '2026-12-03T00:00:00.000Z' },
]

const payload = {
  summary: 'You kept shipping.',
  themes: [{ name: 'Focus', description: 'Short work blocks' }],
  patterns: ['Morning notes'],
  recommendations: ['Keep the Tuesday review'],
  suggested_goals: [
    { title: 'Daily note', description: 'Five minutes' },
    { title: 'B', description: '' },
    { title: 'C', description: '' },
    { title: 'D', description: '' },
    { title: 'E', description: '' },
    { title: 'F extra', description: 'drop me' },
  ],
  entry_sentiments: [
    { entry_id: 'entry-a', score: 2, label: 'positive' },
    { entry_id: 'unknown', score: 0.1, label: 'skip' },
  ],
}

describe('parseInsightResponse', () => {
  it('parses fenced JSON, caps goals at 5, clamps scores, and keeps known entries', () => {
    const parsed = parseInsightResponse('```json\n' + JSON.stringify(payload) + '\n```', entries)

    expect(parsed.summary).toBe('You kept shipping.')
    expect(parsed.suggested_goals).toHaveLength(5)
    expect(parsed.suggested_goals.map((goal) => goal.title)).not.toContain('F extra')
    expect(parsed.entry_sentiments).toEqual([
      {
        entry_id: 'entry-a',
        entry_date: '2026-12-01T00:00:00.000Z',
        score: 1,
        label: 'positive',
      },
    ])
  })

  it('throws when the model does not return an object with a summary', () => {
    expect(() => parseInsightResponse('not json', entries)).toThrow(/json/i)
    expect(() => parseInsightResponse('{"themes":[]}', entries)).toThrow(/summary/i)
  })
})
