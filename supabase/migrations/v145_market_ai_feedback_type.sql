-- v145: add type column to market_ai_feedback
-- Tracks whether a feedback rating was positive (👍) or negative (👎).
-- Default is 'negative' to preserve behavior for rows inserted before this migration.

ALTER TABLE market_ai_feedback
  ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'negative';

-- Constrain to known values (idempotent via DO block)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_ai_feedback_type_check'
      AND conrelid = 'market_ai_feedback'::regclass
  ) THEN
    ALTER TABLE market_ai_feedback
      ADD CONSTRAINT market_ai_feedback_type_check
      CHECK (type IN ('positive', 'negative'));
  END IF;
END;
$$;

-- Index for admin filtering by type
CREATE INDEX IF NOT EXISTS market_ai_feedback_type_idx
  ON market_ai_feedback (type, created_at DESC);
