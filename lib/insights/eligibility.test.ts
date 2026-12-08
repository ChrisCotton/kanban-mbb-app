import {
  activityByWeek,
  selectEligibleEntries,
  sentimentByWeek,
} from './eligibility'

const NOW = new Date('2026-12-06T12:00:00.000Z')

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: 'entry-1',
    created_at: '2026-12-05T12:00:00.000Z',
    transcription: 'I shipped the kanban filter.',
    transcription_status: 'completed',
    use_transcript_for_insights: true,
    ...overrides,
  }
}

describe('selectEligibleEntries', () => {
  it('keeps completed transcripts flagged for insights inside the window, newest first, capped at 20', () => {
    const entries = [
      entry({ id: 'old', created_at: '2026-10-01T00:00:00.000Z' }),
      entry({ id: 'pending', transcription_status: 'pending' }),
      entry({ id: 'unchecked', use_transcript_for_insights: false }),
      entry({ id: 'blank', transcription: '   ' }),
      entry({ id: 'audio-only', transcription: null, transcription_status: 'completed' }),
      ...Array.from({ length: 22 }, (_, index) =>
        entry({
          id: `keep-${index}`,
          created_at: new Date(NOW.getTime() - index * 60 * 60 * 1000).toISOString(),
          transcription: 'x'.repeat(2500),
        })
      ),
    ]

    const selected = selectEligibleEntries(entries, { now: NOW, windowDays: 30 })

    expect(selected).toHaveLength(20)
    expect(selected.map((item) => item.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `keep-${index}`)
    )
    expect(selected[0].transcription).toHaveLength(2000)
    expect(selected.every((item) => !['old', 'pending', 'unchecked', 'blank', 'audio-only'].includes(item.id))).toBe(true)
  })
})

describe('activityByWeek', () => {
  it('counts every eligible entry by Monday UTC week and does not apply the 20-entry cap', () => {
    const entries = [
      entry({ id: 'a', created_at: '2026-12-01T10:00:00.000Z' }),
      entry({ id: 'b', created_at: '2026-12-03T10:00:00.000Z' }),
      entry({ id: 'c', created_at: '2026-11-24T10:00:00.000Z' }),
      entry({ id: 'skip', use_transcript_for_insights: false, created_at: '2026-12-02T10:00:00.000Z' }),
      ...Array.from({ length: 21 }, (_, index) =>
        entry({
          id: `extra-${index}`,
          created_at: '2026-12-04T10:00:00.000Z',
        })
      ),
    ]

    expect(activityByWeek(entries, { now: NOW, windowDays: 30 })).toEqual([
      { week_start: '2026-11-23', count: 1 },
      { week_start: '2026-11-30', count: 23 },
    ])
  })
})

describe('sentimentByWeek', () => {
  it('averages scores by the entry week', () => {
    expect(
      sentimentByWeek([
        { entry_date: '2026-12-01T00:00:00.000Z', score: 0.2 },
        { entry_date: '2026-12-03T00:00:00.000Z', score: 0.6 },
        { entry_date: '2026-11-24T00:00:00.000Z', score: -0.4 },
      ])
    ).toEqual([
      { week_start: '2026-11-23', average_score: -0.4, count: 1 },
      { week_start: '2026-11-30', average_score: 0.4, count: 2 },
    ])
  })
})
