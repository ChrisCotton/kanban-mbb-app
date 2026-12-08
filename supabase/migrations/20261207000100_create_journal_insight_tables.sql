-- Journal insight reports and suggested goals.
-- Reports are generated on demand from completed transcripts the user flagged for insights.

CREATE TABLE IF NOT EXISTS journal_insight_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL
        CHECK (status IN ('completed', 'failed')),
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    entry_ids UUID[] NOT NULL DEFAULT '{}',
    summary TEXT,
    themes JSONB NOT NULL DEFAULT '[]'::jsonb,
    patterns JSONB NOT NULL DEFAULT '[]'::jsonb,
    recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
    entry_sentiments JSONB NOT NULL DEFAULT '[]'::jsonb,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_journal_insight_reports_user_id
    ON journal_insight_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_journal_insight_reports_user_created
    ON journal_insight_reports(user_id, created_at DESC);

ALTER TABLE journal_insight_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own journal insight reports" ON journal_insight_reports;
CREATE POLICY "Users can view own journal insight reports" ON journal_insight_reports
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own journal insight reports" ON journal_insight_reports;
CREATE POLICY "Users can insert own journal insight reports" ON journal_insight_reports
    FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own journal insight reports" ON journal_insight_reports;
CREATE POLICY "Users can update own journal insight reports" ON journal_insight_reports
    FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own journal insight reports" ON journal_insight_reports;
CREATE POLICY "Users can delete own journal insight reports" ON journal_insight_reports
    FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION update_journal_insight_reports_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_journal_insight_reports_updated_at ON journal_insight_reports;
CREATE TRIGGER trigger_journal_insight_reports_updated_at
    BEFORE UPDATE ON journal_insight_reports
    FOR EACH ROW
    EXECUTE FUNCTION update_journal_insight_reports_updated_at();

COMMENT ON TABLE journal_insight_reports IS 'On-demand AI insight reports built from flagged journal transcripts';
COMMENT ON COLUMN journal_insight_reports.entry_ids IS 'Journal entry ids sent to the model for this report';
COMMENT ON COLUMN journal_insight_reports.entry_sentiments IS 'Per-entry sentiment objects: entry_id, entry_date, score (-1 to 1), label';
COMMENT ON COLUMN journal_insight_reports.themes IS 'Theme objects with name and description';

CREATE TABLE IF NOT EXISTS journal_insight_suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id UUID NOT NULL REFERENCES journal_insight_reports(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'dismissed')),
    goal_id UUID REFERENCES goals(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_journal_insight_suggestions_user_id
    ON journal_insight_suggestions(user_id);
CREATE INDEX IF NOT EXISTS idx_journal_insight_suggestions_report_id
    ON journal_insight_suggestions(report_id);
CREATE INDEX IF NOT EXISTS idx_journal_insight_suggestions_goal_id
    ON journal_insight_suggestions(goal_id);

ALTER TABLE journal_insight_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own journal insight suggestions" ON journal_insight_suggestions;
CREATE POLICY "Users can view own journal insight suggestions" ON journal_insight_suggestions
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own journal insight suggestions" ON journal_insight_suggestions;
CREATE POLICY "Users can insert own journal insight suggestions" ON journal_insight_suggestions
    FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own journal insight suggestions" ON journal_insight_suggestions;
CREATE POLICY "Users can update own journal insight suggestions" ON journal_insight_suggestions
    FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own journal insight suggestions" ON journal_insight_suggestions;
CREATE POLICY "Users can delete own journal insight suggestions" ON journal_insight_suggestions
    FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION update_journal_insight_suggestions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_journal_insight_suggestions_updated_at ON journal_insight_suggestions;
CREATE TRIGGER trigger_journal_insight_suggestions_updated_at
    BEFORE UPDATE ON journal_insight_suggestions
    FOR EACH ROW
    EXECUTE FUNCTION update_journal_insight_suggestions_updated_at();

COMMENT ON TABLE journal_insight_suggestions IS 'Goal suggestions from an insight report; accepted rows point at a goals.id';
COMMENT ON COLUMN journal_insight_suggestions.goal_id IS 'Set only when the user accepts the suggestion into goals';
