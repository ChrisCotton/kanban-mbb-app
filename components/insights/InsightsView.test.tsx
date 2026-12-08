import React from 'react'
import { render, screen } from '@testing-library/react'
import InsightsView from './InsightsView'

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({
        data: { session: { access_token: 'token' } },
        error: null,
      })),
    },
  },
}))

function mockInsights(body: unknown) {
  ;(global.fetch as jest.Mock).mockImplementation((url: string) => {
    if (String(url).startsWith('/api/insights')) {
      return Promise.resolve({
        ok: true,
        json: async () => body,
      })
    }
    return Promise.reject(new Error(`Unhandled fetch request: ${url}`))
  })
}

describe('InsightsView', () => {
  it('shows the empty state when no transcripts are eligible', async () => {
    mockInsights({
      success: true,
      report: null,
      suggestions: [],
      failure: null,
      activity_by_week: [],
      eligible_count: 0,
    })

    render(<InsightsView />)

    expect(await screen.findByText(/leave Use for AI Insights checked/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  })

  it('shows Accept for a pending suggested goal', async () => {
    mockInsights({
      success: true,
      report: {
        id: 'report-1',
        status: 'completed',
        summary: 'You kept a steady practice.',
        themes: [{ name: 'Focus', description: 'Short blocks' }],
        patterns: [],
        recommendations: [],
        entry_sentiments: [],
        provider: 'openai_gpt4',
      },
      suggestions: [{
        id: 'sug-1',
        title: 'Morning note',
        description: 'Write before opening the board.',
        status: 'pending',
        goal_id: null,
      }],
      failure: null,
      activity_by_week: [{ week_start: '2026-11-30', count: 2 }],
      eligible_count: 2,
    })

    render(<InsightsView />)

    expect(await screen.findByDisplayValue('You kept a steady practice.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByLabelText('Goal title')).toHaveValue('Morning note')
  })

  it('hides the title field after a suggestion is accepted', async () => {
    mockInsights({
      success: true,
      report: {
        id: 'report-1',
        status: 'completed',
        summary: 'You kept a steady practice.',
        themes: [],
        patterns: [],
        recommendations: [],
        entry_sentiments: [],
        provider: 'openai_gpt4',
      },
      suggestions: [{
        id: 'sug-1',
        title: 'Morning note',
        description: 'Write before opening the board.',
        status: 'accepted',
        goal_id: 'goal-1',
      }],
      failure: null,
      activity_by_week: [{ week_start: '2026-11-30', count: 2 }],
      eligible_count: 2,
    })

    render(<InsightsView />)

    expect(await screen.findByText('Added to goals')).toBeInTheDocument()
    expect(screen.getByText('Morning note')).toBeInTheDocument()
    expect(screen.queryByLabelText('Goal title')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  })
})
