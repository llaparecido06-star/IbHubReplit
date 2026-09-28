-- Deploy before enabling MARKET_AI_PILOT_PERCENT. Service role only; no question/answer text.
CREATE TABLE IF NOT EXISTS public.market_ai_pilot_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  user_id uuid NOT NULL,
  session_id uuid REFERENCES public.market_ai_sessions(id) ON DELETE SET NULL,
  version text NOT NULL CHECK (version = 'focused-v1'),
  arm text NOT NULL CHECK (arm IN ('control', 'focused')),
  base text NOT NULL,
  intent text NOT NULL,
  complexity text NOT NULL CHECK (complexity IN ('simple','multi_filter','composite')),
  response_kind text NOT NULL CHECK (response_kind IN ('answer','clarification','limit','error')),
  status_code integer NOT NULL,
  elapsed_ms integer NOT NULL,
  -- Keyed digest permits blinded pairing to the exact assistant message.
  -- The key is supplied to the private reviewer export, never stored here.
  answer_digest text CHECK (answer_digest ~ '^[a-f0-9]{64}$'),
  feedback text CHECK (feedback IN ('positive','negative')),
  -- No FK: a missing receipt is itself an invalid-debit signal to preserve.
  paid_turn_id uuid,
  debit_valid boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (paid_turn_id IS NOT NULL OR debit_valid IS NULL)
);
CREATE INDEX IF NOT EXISTS market_ai_pilot_events_cohort_idx
  ON public.market_ai_pilot_events(version, arm, base, complexity, created_at);
CREATE INDEX IF NOT EXISTS market_ai_pilot_events_session_idx
  ON public.market_ai_pilot_events(session_id, created_at);
ALTER TABLE public.market_ai_pilot_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_ai_pilot_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.market_ai_pilot_events TO service_role;