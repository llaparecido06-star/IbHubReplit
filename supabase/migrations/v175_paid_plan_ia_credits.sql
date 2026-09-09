-- Explicit IA quotas and atomic synchronization for both paid-plan AI pools.

ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS ia_credits INTEGER NOT NULL DEFAULT 0;

UPDATE plans
SET ia_credits = CASE
  WHEN lower(id) IN ('gratuito', 'free') THEN 5
  WHEN lower(id) IN ('basico', 'profissional', 'professional', 'premium') THEN 10
  WHEN lower(id) IN ('empresa', 'empresas', 'business') THEN 30
  WHEN lower(id) IN ('executivo', 'exclusive', 'exclusivo') THEN 80
  ELSE ia_credits
END
WHERE lower(id) IN (
  'gratuito', 'free',
  'basico', 'profissional', 'professional', 'premium',
  'empresa', 'empresas', 'business',
  'executivo', 'exclusive', 'exclusivo'
);

CREATE OR REPLACE FUNCTION sync_paid_plan_ai_credits(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_id TEXT;
  v_billing_day INTEGER;
  v_search_total INTEGER;
  v_ia_total INTEGER;
  v_search_period DATE;
  v_ia_period DATE;
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_anchor INTEGER;
  v_effective_day INTEGER;
  v_search ai_search_credits%ROWTYPE;
  v_ia ai_ia_credits%ROWTYPE;
  v_search_extra INTEGER;
  v_search_monthly INTEGER;
  v_search_remaining INTEGER;
  v_ia_extra INTEGER;
  v_ia_monthly INTEGER;
  v_ia_remaining INTEGER;
BEGIN
  -- Lock the profile so concurrent old/new subscription events cannot mix
  -- quotas from different plan snapshots.
  SELECT lower(COALESCE(p.plan, 'free')), p.billing_day
  INTO STRICT v_plan_id, v_billing_day
  FROM profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  SELECT pl.ai_search_credits, pl.ia_credits
  INTO v_search_total, v_ia_total
  FROM plans pl
  WHERE lower(pl.id) = v_plan_id
  LIMIT 1;

  v_search_total := COALESCE(v_search_total, CASE
    WHEN v_plan_id IN ('gratuito', 'free') THEN 0
    WHEN v_plan_id IN ('basico', 'profissional', 'professional', 'premium') THEN 3
    WHEN v_plan_id IN ('empresa', 'empresas', 'business') THEN 10
    WHEN v_plan_id IN ('executivo', 'exclusive', 'exclusivo') THEN 25
    ELSE 0
  END);
  v_ia_total := CASE
    WHEN v_plan_id IN ('gratuito', 'free') THEN 5
    ELSE COALESCE(v_ia_total, CASE
      WHEN v_plan_id IN ('basico', 'profissional', 'professional', 'premium') THEN 10
      WHEN v_plan_id IN ('empresa', 'empresas', 'business') THEN 30
      WHEN v_plan_id IN ('executivo', 'exclusive', 'exclusivo') THEN 80
      ELSE 3
    END)
  END;

  -- Search and paid IA periods follow the Stripe billing day.
  v_anchor := LEAST(31, GREATEST(1, COALESCE(v_billing_day, 1)));
  v_effective_day := LEAST(
    v_anchor,
    EXTRACT(DAY FROM (date_trunc('month', v_today) + INTERVAL '1 month - 1 day'))::INTEGER
  );
  IF EXTRACT(DAY FROM v_today)::INTEGER >= v_effective_day THEN
    v_search_period := date_trunc('month', v_today)::DATE + (v_effective_day - 1);
  ELSE
    v_search_period := (date_trunc('month', v_today) - INTERVAL '1 month')::DATE;
    v_effective_day := LEAST(
      v_anchor,
      EXTRACT(DAY FROM (date_trunc('month', v_search_period) + INTERVAL '1 month - 1 day'))::INTEGER
    );
    v_search_period := v_search_period + (v_effective_day - 1);
  END IF;
  v_ia_period := CASE
    WHEN v_plan_id IN ('gratuito', 'free')
      THEN date_trunc('month', NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE
    ELSE v_search_period
  END;

  INSERT INTO ai_search_credits (user_id, credits_remaining, credits_total, period_start)
  VALUES (p_user_id, v_search_total, v_search_total, v_search_period)
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO ai_ia_credits (user_id, credits_remaining, credits_total, period_start)
  VALUES (p_user_id, v_ia_total, v_ia_total, v_ia_period)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO STRICT v_search FROM ai_search_credits
  WHERE user_id = p_user_id FOR UPDATE;
  SELECT * INTO STRICT v_ia FROM ai_ia_credits
  WHERE user_id = p_user_id FOR UPDATE;

  v_search_extra := GREATEST(0, v_search.credits_remaining - v_search.credits_total);
  IF v_search.period_start::DATE < v_search_period THEN
    v_search_monthly := v_search_total;
  ELSE
    v_search_monthly := GREATEST(0, LEAST(v_search.credits_remaining, v_search.credits_total));
    IF v_search_total > v_search.credits_total THEN
      v_search_monthly := LEAST(v_search_total, v_search_monthly + v_search_total - v_search.credits_total);
    ELSE
      v_search_monthly := LEAST(v_search_monthly, v_search_total);
    END IF;
  END IF;
  v_search_remaining := v_search_extra + v_search_monthly;

  v_ia_extra := GREATEST(0, COALESCE(v_ia.one_time_credits, 0));
  IF v_ia.one_time_credits_expires_at IS NOT NULL AND v_ia.one_time_credits_expires_at <= NOW() THEN
    v_ia_extra := 0;
  END IF;
  IF v_ia.period_start::DATE < v_ia_period THEN
    v_ia_monthly := v_ia_total;
  ELSE
    v_ia_monthly := GREATEST(0, v_ia.credits_remaining - GREATEST(0, COALESCE(v_ia.one_time_credits, 0)));
    IF v_ia_total > v_ia.credits_total THEN
      v_ia_monthly := LEAST(v_ia_total, v_ia_monthly + v_ia_total - v_ia.credits_total);
    ELSE
      v_ia_monthly := LEAST(v_ia_monthly, v_ia_total);
    END IF;
  END IF;
  v_ia_remaining := v_ia_extra + v_ia_monthly;

  UPDATE ai_search_credits
  SET credits_remaining = v_search_remaining,
      credits_total = v_search_total,
      period_start = v_search_period,
      updated_at = NOW()
  WHERE user_id = p_user_id;

  UPDATE ai_ia_credits
  SET credits_remaining = v_ia_remaining,
      credits_total = v_ia_total,
      period_start = v_ia_period,
      one_time_credits = v_ia_extra,
      one_time_credits_expires_at = CASE WHEN v_ia_extra = 0 THEN NULL ELSE v_ia.one_time_credits_expires_at END,
      updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'search_remaining', v_search_remaining,
    'search_total', v_search_total,
    'ia_remaining', v_ia_remaining,
    'ia_total', v_ia_total,
    'ia_one_time_credits', v_ia_extra,
    'search_period_start', v_search_period
  );
END;
$$;

REVOKE ALL ON FUNCTION sync_paid_plan_ai_credits(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sync_paid_plan_ai_credits(UUID) TO service_role;

CREATE OR REPLACE FUNCTION consume_ai_search_credit(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row ai_search_credits%ROWTYPE;
BEGIN
  PERFORM sync_paid_plan_ai_credits(p_user_id);
  UPDATE ai_search_credits
  SET credits_remaining = credits_remaining - 1,
      updated_at = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING * INTO v_row;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'credits_remaining', v_row.credits_remaining,
    'credits_total', v_row.credits_total
  );
END;
$$;

CREATE OR REPLACE FUNCTION grant_one_time_search_credits(p_user_id UUID, p_qty INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_qty <= 0 THEN RAISE EXCEPTION 'Credit quantity must be positive'; END IF;
  PERFORM sync_paid_plan_ai_credits(p_user_id);
  UPDATE ai_search_credits
  SET credits_remaining = credits_remaining + p_qty,
      updated_at = NOW()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Search credit row missing for user %', p_user_id; END IF;
END;
$$;

REVOKE ALL ON FUNCTION consume_ai_search_credit(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION grant_one_time_search_credits(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consume_ai_search_credit(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION grant_one_time_search_credits(UUID, INTEGER) TO service_role;

-- Repair subscriptions that were already acknowledged before synchronization
-- became transactional. Restrict to known paid aliases so unknown/custom plans
-- are never assigned a fallback balance destructively.
DO $$
DECLARE
  v_user RECORD;
BEGIN
  FOR v_user IN
    SELECT id
    FROM profiles
    WHERE lower(COALESCE(plan, '')) IN (
      'basico', 'profissional', 'professional', 'premium',
      'empresa', 'empresas', 'business',
      'executivo', 'exclusive', 'exclusivo'
    )
  LOOP
    PERFORM sync_paid_plan_ai_credits(v_user.id);
  END LOOP;
END;
$$;