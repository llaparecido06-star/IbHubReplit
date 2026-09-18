-- Durable response storage and direct credit-ledger identity. Existing usage
-- rows remain explicitly unlinked; no historical inference/backfill occurs.

ALTER TABLE public.market_ai_paid_turns
  ADD COLUMN IF NOT EXISTS answer_content TEXT;

ALTER TABLE public.ai_credit_usage_log
  ADD COLUMN IF NOT EXISTS paid_turn_id UUID
    REFERENCES public.market_ai_paid_turns(turn_id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ai_credit_usage_log_market_paid_turn_uidx
  ON public.ai_credit_usage_log (paid_turn_id)
  WHERE credit_type = 'market_ia' AND paid_turn_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ai_credit_usage_log_market_session_idx
  ON public.ai_credit_usage_log (session_id, credit_type, created_at DESC);

-- Read-only early replay lookup. Conflicting ownership/plan reuse is rejected.
CREATE OR REPLACE FUNCTION public.find_market_ai_paid_turn_v1(
  p_user_id UUID, p_session_id UUID, p_turn_id UUID, p_plan_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turn public.market_ai_paid_turns%ROWTYPE;
  v_remaining INT;
  v_total INT;
BEGIN
  SELECT * INTO v_turn FROM public.market_ai_paid_turns WHERE turn_id = p_turn_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_turn.user_id <> p_user_id OR v_turn.session_id <> p_session_id
    OR v_turn.plan_hash <> p_plan_hash
  THEN
    RAISE EXCEPTION 'Market AI turn_id was already used for another paid turn';
  END IF;
  SELECT credits_remaining, credits_total INTO v_remaining, v_total
  FROM public.ai_search_credits WHERE user_id = p_user_id;
  RETURN jsonb_build_object(
    'turn_id', v_turn.turn_id, 'user_id', v_turn.user_id,
    'session_id', v_turn.session_id, 'plan_hash', v_turn.plan_hash,
    'execution_plan', v_turn.execution_plan, 'receipt', v_turn.receipt,
    'answer_content', v_turn.answer_content, 'created_at', v_turn.created_at,
    'credits_remaining', COALESCE(v_remaining, 0),
    'credits_total', COALESCE(v_total, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.find_market_ai_paid_turn_v1(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_market_ai_paid_turn_v1(UUID, UUID, UUID, TEXT)
  TO service_role;