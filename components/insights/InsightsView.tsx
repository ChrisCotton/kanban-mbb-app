import React, { useCallback, useEffect, useState } from 'react'
import { getClientAccessToken } from '@/lib/get-client-access-token'
import { sentimentByWeek } from '@/lib/insights/eligibility'

type WindowDays = 7 | 30 | 90

interface InsightTheme {
  name: string
  description: string
}

interface InsightReport {
  id: string
  status: string
  summary: string | null
  themes: InsightTheme[]
  patterns: string[]
  recommendations: string[]
  entry_sentiments: { entry_id: string; entry_date: string; score: number; label: string }[]
  provider: string
}

interface Suggestion {
  id: string
  title: string
  description: string | null
  status: 'pending' | 'accepted' | 'dismissed'
  goal_id: string | null
}

interface ReportDraft {
  summary: string
  themes: InsightTheme[]
  patterns: string[]
  recommendations: string[]
}

function draftFromReport(report: InsightReport): ReportDraft {
  return {
    summary: report.summary || '',
    themes: (report.themes || []).map((theme) => ({ name: theme.name, description: theme.description })),
    patterns: [...(report.patterns || [])],
    recommendations: [...(report.recommendations || [])],
  }
}

interface InsightsPayload {
  report: InsightReport | null
  suggestions: Suggestion[]
  failure: { error: string; created_at: string } | null
  activity_by_week: { week_start: string; count: number }[]
  eligible_count: number
}

async function authHeaders(): Promise<HeadersInit> {
  const token = await getClientAccessToken()
  if (!token) throw new Error('Authentication required')
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

const WINDOWS: WindowDays[] = [7, 30, 90]

export default function InsightsView() {
  const [windowDays, setWindowDays] = useState<WindowDays>(30)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [actingId, setActingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [payload, setPayload] = useState<InsightsPayload | null>(null)
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null)
  const [savingReport, setSavingReport] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)
  const [reportDirty, setReportDirty] = useState(false)
  const [reportSaved, setReportSaved] = useState(false)
  const savedReportRefresh = React.useRef(false)
  const [newGoalTitle, setNewGoalTitle] = useState('')
  const [newGoalDescription, setNewGoalDescription] = useState('')
  const [addGoalError, setAddGoalError] = useState<string | null>(null)

  const load = useCallback(async (days: WindowDays) => {
    setLoading(true)
    setError(null)
    try {
      const headers = await authHeaders()
      const response = await fetch(`/api/insights?window_days=${days}`, { headers })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Failed to load insights')
      setPayload(body)
    } catch (loadError: any) {
      setError(loadError.message || 'Failed to load insights')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(windowDays)
  }, [load, windowDays])

  useEffect(() => {
    setReportDraft(payload?.report ? draftFromReport(payload.report) : null)
    setReportError(null)
    if (savedReportRefresh.current) {
      savedReportRefresh.current = false
      return
    }
    setReportDirty(false)
    setReportSaved(false)
  }, [payload?.report])

  const changeDraft = (next: ReportDraft) => {
    setReportDraft(next)
    setReportDirty(true)
    setReportSaved(false)
  }

  const generate = async () => {
    setGenerating(true)
    setError(null)
    try {
      const headers = await authHeaders()
      const response = await fetch('/api/insights/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ window_days: windowDays }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Failed to generate insights')
      await load(windowDays)
    } catch (generateError: any) {
      setError(generateError.message || 'Failed to generate insights')
    } finally {
      setGenerating(false)
    }
  }

  const actOnSuggestion = async (
    id: string,
    action: 'accept' | 'dismiss',
    text?: { title: string; description: string }
  ) => {
    setActingId(id)
    setError(null)
    try {
      const headers = await authHeaders()
      const response = await fetch(`/api/insights/suggestions/${id}/${action}`, {
        method: 'POST',
        headers,
        body: action === 'accept' && text ? JSON.stringify(text) : undefined,
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || `Failed to ${action} suggestion`)
      setPayload((current) => {
        if (!current) return current
        return {
          ...current,
          suggestions: current.suggestions.map((suggestion) =>
            suggestion.id === id ? { ...suggestion, ...body.data } : suggestion
          ),
        }
      })
    } catch (actionError: any) {
      setError(actionError.message || `Failed to ${action} suggestion`)
    } finally {
      setActingId(null)
    }
  }

  const saveReport = async () => {
    if (!payload?.report) return
    const draft = reportDraft ?? draftFromReport(payload.report)
    if (!draft.summary.trim()) {
      setReportError('Summary is required')
      return
    }
    if (draft.themes.some((theme) => !theme.name.trim())) {
      setReportError('Each theme needs a name')
      return
    }
    setSavingReport(true)
    setReportError(null)
    try {
      const headers = await authHeaders()
      const response = await fetch(`/api/insights/reports/${payload.report.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(draft),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Failed to save insight report')
      savedReportRefresh.current = true
      setReportSaved(true)
      setReportDirty(false)
      setPayload((current) => current ? { ...current, report: body.data } : current)
    } catch (saveError: any) {
      setReportError(saveError.message || 'Failed to save insight report')
    } finally {
      setSavingReport(false)
    }
  }

  const removeSuggestion = async (id: string) => {
    setActingId(id)
    setError(null)
    try {
      const headers = await authHeaders()
      const response = await fetch(`/api/insights/suggestions/${id}`, { method: 'DELETE', headers })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error || 'Failed to remove suggestion')
      setPayload((current) => current ? {
        ...current,
        suggestions: current.suggestions.filter((suggestion) => suggestion.id !== id),
      } : current)
    } catch (removeError: any) {
      setError(removeError.message || 'Failed to remove suggestion')
    } finally {
      setActingId(null)
    }
  }

  const addGoal = async () => {
    if (!payload?.report) return
    if (!newGoalTitle.trim()) {
      setAddGoalError('Title is required')
      return
    }
    setAddGoalError(null)
    setActingId('new-goal')
    try {
      const headers = await authHeaders()
      const response = await fetch('/api/insights/suggestions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          report_id: payload.report.id,
          title: newGoalTitle,
          description: newGoalDescription,
        }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Failed to add suggestion')
      setPayload((current) => current ? {
        ...current,
        suggestions: [...current.suggestions, body.data],
      } : current)
      setNewGoalTitle('')
      setNewGoalDescription('')
    } catch (addError: any) {
      setAddGoalError(addError.message || 'Failed to add suggestion')
    } finally {
      setActingId(null)
    }
  }

  const report = payload?.report
  const sentiments = report ? sentimentByWeek(report.entry_sentiments || []) : []
  const editing = reportDraft ?? (report ? draftFromReport(report) : null)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        {WINDOWS.map((days) => (
          <button
            key={days}
            type="button"
            onClick={() => setWindowDays(days)}
            className={`px-3 py-1.5 rounded-lg text-sm ${
              windowDays === days ? 'bg-blue-500 text-white' : 'bg-white/10 text-white/80'
            }`}
          >
            {days} days
          </button>
        ))}
        <button
          type="button"
          onClick={generate}
          disabled={generating || loading || (payload?.eligible_count ?? 0) === 0}
          className="ml-auto px-4 py-2 rounded-lg bg-blue-500 hover:bg-blue-600 disabled:bg-blue-500/40 text-white font-medium"
        >
          {generating ? 'Generating...' : 'Generate'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-red-100">
          {error}
        </div>
      )}

      {payload?.failure && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-amber-100">
          The latest generation failed: {payload.failure.error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-white" />
        </div>
      ) : payload && payload.eligible_count === 0 ? (
        <div className="rounded-xl border border-white/20 bg-white/5 p-8 text-center text-white/70">
          Transcribe a journal entry and leave Use for AI Insights checked on the transcript.
        </div>
      ) : (
        <>
          <section className="rounded-xl border border-white/20 bg-white/5 p-5">
            <h2 className="text-lg font-medium text-white mb-4">Trends</h2>
            {payload && payload.activity_by_week.length > 0 ? (
              <ul className="space-y-2 text-white/80">
                {payload.activity_by_week.map((week) => (
                  <li key={week.week_start} className="flex justify-between">
                    <span>Week of {week.week_start}</span>
                    <span>{week.count} {week.count === 1 ? 'entry' : 'entries'}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-white/60">No flagged transcripts in this window.</p>
            )}
            {sentiments.length > 0 && (
              <ul className="mt-4 space-y-2 text-white/80">
                {sentiments.map((week) => (
                  <li key={week.week_start} className="flex justify-between">
                    <span>Sentiment week of {week.week_start}</span>
                    <span>{week.average_score.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            )}
            {report?.themes?.length ? (
              <div className="mt-4">
                <h3 className="text-white font-medium mb-2">Top themes</h3>
                <ul className="space-y-2 text-white/80">
                  {report.themes.map((theme) => (
                    <li key={theme.name}>
                      <span className="text-white">{theme.name}.</span> {theme.description}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {report && editing ? (
            <section className="rounded-xl border border-white/20 bg-white/5 p-5 space-y-4">
              <h2 className="text-lg font-medium text-white">Latest report</h2>
              <label className="block text-sm text-white/70">
                Summary
                <textarea
                  aria-label="Summary"
                  value={editing.summary}
                  onChange={(event) => changeDraft({ ...editing, summary: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white"
                  rows={4}
                />
              </label>
              <div>
                <h3 className="text-white font-medium mb-2">Themes</h3>
                <div className="space-y-2">
                  {editing.themes.map((theme, index) => (
                    <div key={`theme-${index}`} className="flex items-start gap-2">
                      <div className="min-w-0 flex-1 space-y-2">
                        <input
                          aria-label={`Theme ${index + 1} name`}
                          value={theme.name}
                          onChange={(event) => {
                            const themes = editing.themes.slice()
                            themes[index] = { ...theme, name: event.target.value }
                            changeDraft({ ...editing, themes })
                          }}
                          className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white"
                        />
                        <textarea
                          aria-label={`Theme ${index + 1} description`}
                          value={theme.description}
                          rows={3}
                          onChange={(event) => {
                            const themes = editing.themes.slice()
                            themes[index] = { ...theme, description: event.target.value }
                            changeDraft({ ...editing, themes })
                          }}
                          className="w-full resize-y rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => changeDraft({
                          ...editing,
                          themes: editing.themes.filter((_, themeIndex) => themeIndex !== index),
                        })}
                        className="shrink-0 px-3 py-2 rounded-lg bg-white/10 text-white text-sm"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => changeDraft({
                    ...editing,
                    themes: [...editing.themes, { name: '', description: '' }],
                  })}
                  className="mt-2 text-sm text-blue-300"
                >
                  Add theme
                </button>
              </div>
              <EditableStringList
                label="Patterns"
                items={editing.patterns}
                rows={3}
                onChange={(patterns) => changeDraft({ ...editing, patterns })}
              />
              <EditableStringList
                label="Recommendations"
                items={editing.recommendations}
                rows={3}
                onChange={(recommendations) => changeDraft({ ...editing, recommendations })}
              />
              {reportError && <p className="text-red-200 text-sm">{reportError}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={saveReport}
                  disabled={savingReport || !reportDirty}
                  className="px-3 py-1.5 rounded-lg bg-blue-500 text-white text-sm disabled:opacity-50"
                >
                  {savingReport ? 'Saving...' : reportSaved ? 'Saved' : 'Save report'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportDraft(draftFromReport(report))
                    setReportError(null)
                    setReportDirty(false)
                    setReportSaved(false)
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-sm"
                >
                  Cancel
                </button>
              </div>
            </section>
          ) : (
            <section className="rounded-xl border border-white/20 bg-white/5 p-5 text-white/70">
              Generate a report from the transcripts in this window.
            </section>
          )}

          <section className="rounded-xl border border-white/20 bg-white/5 p-5">
            <h2 className="text-lg font-medium text-white mb-4">Suggested goals</h2>
            {(payload?.suggestions.length ?? 0) === 0 && (
              <p className="text-white/60 mb-4">No goal suggestions in this report.</p>
            )}
            <ul className="space-y-3">
              {payload?.suggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  busy={actingId === suggestion.id}
                  onAccept={(title, description) => actOnSuggestion(suggestion.id, 'accept', { title, description })}
                  onDismiss={() => actOnSuggestion(suggestion.id, 'dismiss')}
                  onRemove={() => removeSuggestion(suggestion.id)}
                />
              ))}
            </ul>
            {report && (
              <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
                <input
                  aria-label="New goal title"
                  value={newGoalTitle}
                  onChange={(event) => {
                    setNewGoalTitle(event.target.value)
                    if (event.target.value.trim()) setAddGoalError(null)
                  }}
                  placeholder="New goal title"
                  className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white"
                />
                <textarea
                  aria-label="New goal description"
                  value={newGoalDescription}
                  onChange={(event) => setNewGoalDescription(event.target.value)}
                  placeholder="Description"
                  rows={2}
                  className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white"
                />
                {addGoalError && <p className="text-red-200 text-sm">{addGoalError}</p>}
                <button
                  type="button"
                  onClick={addGoal}
                  disabled={actingId === 'new-goal'}
                  className="px-3 py-1.5 rounded-lg bg-blue-500 text-white text-sm disabled:opacity-50"
                >
                  Add goal
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function EditableStringList({
  label,
  items,
  rows,
  onChange,
}: {
  label: string
  items: string[]
  rows: number
  onChange: (items: string[]) => void
}) {
  return (
    <div>
      <h3 className="text-white font-medium mb-2">{label}</h3>
      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={`${label}-${index}`} className="flex items-start gap-2">
            <textarea
              aria-label={`${label} ${index + 1}`}
              value={item}
              rows={rows}
              onChange={(event) => {
                const next = items.slice()
                next[index] = event.target.value
                onChange(next)
              }}
              className="min-w-0 flex-1 resize-y rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white text-sm"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
              className="shrink-0 px-3 py-2 rounded-lg bg-white/10 text-white text-sm"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...items, ''])}
        className="mt-2 text-sm text-blue-300"
      >
        Add {label.slice(0, -1).toLowerCase()}
      </button>
    </div>
  )
}

function SuggestionCard({
  suggestion,
  busy,
  onAccept,
  onDismiss,
  onRemove,
}: {
  suggestion: Suggestion
  busy: boolean
  onAccept: (title: string, description: string) => void
  onDismiss: () => void
  onRemove: () => void
}) {
  const [title, setTitle] = useState(suggestion.title)
  const [description, setDescription] = useState(suggestion.description || '')
  const [fieldError, setFieldError] = useState<string | null>(null)

  useEffect(() => {
    setTitle(suggestion.title)
    setDescription(suggestion.description || '')
  }, [suggestion.id, suggestion.title, suggestion.description, suggestion.status])

  if (suggestion.status !== 'pending') {
    return (
      <li className="rounded-lg border border-white/10 bg-white/5 p-4">
        <p className="text-white font-medium">{suggestion.title}</p>
        {suggestion.description && (
          <p className="text-white/70 text-sm mt-1">{suggestion.description}</p>
        )}
        {suggestion.status === 'accepted' && (
          <p className="text-green-300 text-sm mt-2">Added to goals</p>
        )}
        {suggestion.status === 'dismissed' && (
          <p className="text-white/50 text-sm mt-2">Dismissed</p>
        )}
      </li>
    )
  }

  return (
    <li className="rounded-lg border border-white/10 bg-white/5 p-4 space-y-2">
      <input
        aria-label="Goal title"
        value={title}
        onChange={(event) => {
          setTitle(event.target.value)
          if (event.target.value.trim()) setFieldError(null)
        }}
        className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white font-medium"
      />
      <textarea
        aria-label="Goal description"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        rows={3}
        className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white text-sm"
      />
      {fieldError && <p className="text-red-200 text-sm">{fieldError}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            if (!title.trim()) {
              setFieldError('Title is required')
              return
            }
            setFieldError(null)
            onAccept(title, description)
          }}
          disabled={busy}
          className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-sm disabled:opacity-50"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={busy}
          className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-sm disabled:opacity-50"
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={onRemove}
          disabled={busy}
          className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-sm disabled:opacity-50"
        >
          Remove
        </button>
      </div>
    </li>
  )
}
