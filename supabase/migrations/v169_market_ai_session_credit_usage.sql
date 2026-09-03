-- v169: link Market AI credit usage to the research session.
-- Apply manually in the Supabase SQL Editor in development and production.

ALTER TABLE public.ai_credit_usage_log
  ADD COLUMN IF NOT EXISTS session_id UUID
  REFERENCES public.market_ai_sessions(id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS ai_credit_usage_log_session_idx
  ON public.ai_credit_usage_log (session_id, created_at DESC);