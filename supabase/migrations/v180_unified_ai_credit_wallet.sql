-- v180: one shared AI credit wallet for search and Market AI.
-- ai_search_credits is canonical; ai_ia_credits remains a compatibility mirror.

ALTER TABLE public.ai_search_credits
  ADD COLUMN IF NOT EXISTS one_time_credits INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS one_time_credits_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS unified_wallet_migrated_at TIMESTAMPTZ;

ALTER TABLE public.ai_search_credits
  DROP CONSTRAINT IF EXISTS ai_search_credits_one_time_nonnegative;
ALTER TABLE public.ai_search_credits
  ADD CONSTRAINT ai_search_credits_one_time_nonnegative CHECK (one_time_credits >= 0);

UPDATE public.plans
SET ai_search_credits = 40
WHERE lower(id) IN ('professional', 'profissional');

UPDATE public.plans
SET ai_search_credits = 5
WHERE lower(id) IN ('gratuito', 'free');

UPDATE public.plans
SET ia_credits = ai_search_credits
WHERE ia_credits IS DISTINCT FROM ai_search_credits;

INSERT INTO public.ai_search_credits (
  user_id, credits_remaining, credits_total, period_start
)
SELECT
  i.user_id, 0, 0, i.period_start
FROM public.ai_ia_credits i
ON CONFLICT (user_id) DO NOTHING;

WITH balances AS (
  SELECT
    s.user_id,
    COALESCE((
      SELECT pl.ai_search_credits
      FROM public.plans pl
      LEFT JOIN public.profiles p ON p.id = s.user_id
      WHERE lower(pl.id) = lower(COALESCE(p.plan, 'gratuito'))
         OR (lower(COALESCE(p.plan, '')) = 'profissional' AND lower(pl.id) = 'professional')
         OR (lower(COALESCE(p.plan, '')) = 'professional' AND lower(pl.id) = 'profissional')
      ORDER BY (lower(pl.id) = lower(COALESCE(p.plan, 'gratuito'))) DESC
      LIMIT 1
    ), s.credits_total, 0)::INT AS plan_total,
    GREATEST(0, s.credits_total - LEAST(s.credits_total, s.credits_remaining))::INT AS search_used,
    GREATEST(
      0,
      COALESCE(i.credits_total, 0)
        - LEAST(
            COALESCE(i.credits_total, 0),
            GREATEST(0, COALESCE(i.credits_remaining, 0) - GREATEST(0, COALESCE(i.one_time_credits, 0)))
          )
    )::INT AS market_used,
    GREATEST(
      0,
      COALESCE(s.one_time_credits, 0),
      s.credits_remaining - s.credits_total
    )::INT AS search_extra,
    CASE
      WHEN i.one_time_credits_expires_at IS NULL OR i.one_time_credits_expires_at > NOW()
        THEN GREATEST(0, COALESCE(i.one_time_credits, 0))
      ELSE 0
    END::INT AS market_extra
  FROM public.ai_search_credits s
  LEFT JOIN public.ai_ia_credits i ON i.user_id = s.user_id
  WHERE s.unified_wallet_migrated_at IS NULL
),
reconciled AS (
  SELECT
    user_id,
    plan_total,
    GREATEST(0, plan_total - LEAST(plan_total, search_used + market_used))
      + GREATEST(search_extra, market_extra) AS remaining,
    search_extra,
    market_extra
  FROM balances
)
UPDATE public.ai_search_credits s
SET credits_total = r.plan_total,
    credits_remaining = r.remaining,
    one_time_credits = GREATEST(r.search_extra, r.market_extra),
    one_time_credits_expires_at = CASE
      WHEN GREATEST(r.search_extra, r.market_extra) > 0
        THEN GREATEST(s.one_time_credits_expires_at, i.one_time_credits_expires_at)
      ELSE NULL
    END,
    unified_wallet_migrated_at = NOW(),
    updated_at = NOW()
FROM reconciled r
LEFT JOIN public.ai_ia_credits i ON i.user_id = r.user_id
WHERE s.user_id = r.user_id;

ALTER TABLE public.ai_search_credits
  ALTER COLUMN unified_wallet_migrated_at SET DEFAULT NOW();

INSERT INTO public.ai_ia_credits (
  user_id, credits_remaining, credits_total, period_start,
  one_time_credits, one_time_credits_expires_at, updated_at
)
SELECT
  s.user_id, s.credits_remaining, s.credits_total, s.period_start,
  s.one_time_credits, s.one_time_credits_expires_at, NOW()
FROM public.ai_search_credits s
ON CONFLICT (user_id) DO UPDATE
SET credits_remaining = EXCLUDED.credits_remaining,
    credits_total = EXCLUDED.credits_total,
    period_start = EXCLUDED.period_start,
    one_time_credits = EXCLUDED.one_time_credits,
    one_time_credits_expires_at = EXCLUDED.one_time_credits_expires_at,
    updated_at = NOW();

CREATE OR REPLACE FUNCTION public.sync_paid_plan_ai_credits(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_id TEXT;
  v_billing_day INTEGER;
  v_total INTEGER;
  v_period DATE;
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_anchor INTEGER;
  v_effective_day INTEGER;
  v_wallet ai_search_credits%ROWTYPE;
  v_extra INTEGER;
  v_monthly INTEGER;
  v_remaining INTEGER;
BEGIN
  SELECT lower(COALESCE(p.plan, 'gratuito')), p.billing_day
  INTO STRICT v_plan_id, v_billing_day
  FROM public.profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  SELECT pl.ai_search_credits
  INTO v_total
  FROM public.plans pl
  WHERE lower(pl.id) = v_plan_id
     OR (v_plan_id = 'profissional' AND lower(pl.id) = 'professional')
     OR (v_plan_id = 'professional' AND lower(pl.id) = 'profissional')
  ORDER BY (lower(pl.id) = v_plan_id) DESC
  LIMIT 1;
  v_total := COALESCE(v_total, 0);

  v_anchor := LEAST(31, GREATEST(1, COALESCE(v_billing_day, 1)));
  v_effective_day := LEAST(v_anchor, EXTRACT(DAY FROM (date_trunc('month', v_today) + INTERVAL '1 month - 1 day'))::INTEGER);
  IF EXTRACT(DAY FROM v_today)::INTEGER >= v_effective_day THEN
    v_period := date_trunc('month', v_today)::DATE + (v_effective_day - 1);
  ELSE
    v_period := (date_trunc('month', v_today) - INTERVAL '1 month')::DATE;
    v_effective_day := LEAST(v_anchor, EXTRACT(DAY FROM (date_trunc('month', v_period) + INTERVAL '1 month - 1 day'))::INTEGER);
    v_period := v_period + (v_effective_day - 1);
  END IF;

  INSERT INTO public.ai_search_credits (user_id, credits_remaining, credits_total, period_start)
  VALUES (p_user_id, v_total, v_total, v_period)
  ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.ai_search_credits
  SET unified_wallet_migrated_at = COALESCE(unified_wallet_migrated_at, NOW())
  WHERE user_id = p_user_id;

  SELECT * INTO STRICT v_wallet
  FROM public.ai_search_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  v_extra := CASE
    WHEN v_wallet.one_time_credits_expires_at IS NULL
      OR v_wallet.one_time_credits_expires_at > NOW()
      THEN GREATEST(0, v_wallet.one_time_credits)
    ELSE 0
  END;
  IF v_wallet.period_start::DATE < v_period THEN
    v_monthly := v_total;
  ELSE
    v_monthly := LEAST(v_total, GREATEST(0, v_wallet.credits_remaining - v_extra)
      + GREATEST(0, v_total - v_wallet.credits_total));
  END IF;
  v_remaining := v_extra + v_monthly;

  UPDATE public.ai_search_credits
  SET credits_remaining = v_remaining,
      credits_total = v_total,
      period_start = v_period,
      one_time_credits = v_extra,
      one_time_credits_expires_at = CASE
        WHEN v_extra > 0 THEN v_wallet.one_time_credits_expires_at
        ELSE NULL
      END,
      updated_at = NOW()
  WHERE user_id = p_user_id;

  INSERT INTO public.ai_ia_credits (
    user_id, credits_remaining, credits_total, period_start,
    one_time_credits, one_time_credits_expires_at, updated_at
  )
  VALUES (
    p_user_id, v_remaining, v_total, v_period, v_extra,
    CASE WHEN v_extra > 0 THEN v_wallet.one_time_credits_expires_at ELSE NULL END,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE
  SET credits_remaining = EXCLUDED.credits_remaining,
      credits_total = EXCLUDED.credits_total,
      period_start = EXCLUDED.period_start,
      one_time_credits = EXCLUDED.one_time_credits,
      one_time_credits_expires_at = EXCLUDED.one_time_credits_expires_at,
      updated_at = NOW();

  RETURN jsonb_build_object(
    'search_remaining', v_remaining, 'search_total', v_total,
    'ia_remaining', v_remaining, 'ia_total', v_total,
    'ia_one_time_credits', v_extra, 'search_period_start', v_period
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_ai_search_credit(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row ai_search_credits%ROWTYPE;
BEGIN
  PERFORM public.sync_paid_plan_ai_credits(p_user_id);
  UPDATE public.ai_search_credits
  SET credits_remaining = credits_remaining - 1,
      one_time_credits = LEAST(one_time_credits, credits_remaining - 1),
      one_time_credits_expires_at = CASE
        WHEN LEAST(one_time_credits, credits_remaining - 1) > 0
          THEN one_time_credits_expires_at
        ELSE NULL
      END,
      updated_at = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING * INTO v_row;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.ai_ia_credits
  SET credits_remaining = v_row.credits_remaining,
      credits_total = v_row.credits_total,
      one_time_credits = v_row.one_time_credits,
      one_time_credits_expires_at = v_row.one_time_credits_expires_at,
      updated_at = NOW()
  WHERE user_id = p_user_id;
  RETURN jsonb_build_object('credits_remaining', v_row.credits_remaining, 'credits_total', v_row.credits_total);
END;
$$;

CREATE OR REPLACE FUNCTION public.grant_one_time_search_credits(p_user_id UUID, p_qty INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_qty <= 0 THEN RAISE EXCEPTION 'Credit quantity must be positive'; END IF;
  PERFORM public.sync_paid_plan_ai_credits(p_user_id);
  UPDATE public.ai_search_credits
  SET credits_remaining = credits_remaining + p_qty,
      one_time_credits = one_time_credits + p_qty,
      one_time_credits_expires_at = GREATEST(
        COALESCE(one_time_credits_expires_at, NOW()),
        NOW() + INTERVAL '1 year'
      ),
      updated_at = NOW()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'AI credit row missing for user %', p_user_id; END IF;
  UPDATE public.ai_ia_credits i
  SET credits_remaining = s.credits_remaining,
      credits_total = s.credits_total,
      one_time_credits = s.one_time_credits,
      one_time_credits_expires_at = s.one_time_credits_expires_at,
      updated_at = NOW()
  FROM public.ai_search_credits s
  WHERE s.user_id = p_user_id AND i.user_id = s.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.grant_one_time_ia_credits(p_user_id UUID, p_qty INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.grant_one_time_search_credits(p_user_id, p_qty);
END;
$$;

CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn(
  p_user_id UUID,
  p_session_id UUID,
  p_user_content TEXT,
  p_assistant_content TEXT
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining INT;
  v_total INT;
  v_is_first BOOLEAN;
BEGIN
  IF p_session_id IS NULL THEN RAISE EXCEPTION 'session_id is required for Market AI credit consumption'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.market_ai_sessions
    WHERE id = p_session_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Market AI session % does not belong to user %', p_session_id, p_user_id;
  END IF;

  PERFORM public.sync_paid_plan_ai_credits(p_user_id);
  UPDATE public.ai_search_credits
  SET credits_remaining = credits_remaining - 1,
      one_time_credits = LEAST(one_time_credits, credits_remaining - 1),
      one_time_credits_expires_at = CASE
        WHEN LEAST(one_time_credits, credits_remaining - 1) > 0
          THEN one_time_credits_expires_at
        ELSE NULL
      END,
      updated_at = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING credits_remaining, credits_total INTO v_remaining, v_total;
  IF v_remaining IS NULL THEN RETURN -1; END IF;

  UPDATE public.ai_ia_credits
  SET credits_remaining = s.credits_remaining,
      credits_total = s.credits_total,
      one_time_credits = s.one_time_credits,
      one_time_credits_expires_at = s.one_time_credits_expires_at,
      updated_at = NOW()
  FROM public.ai_search_credits s
  WHERE s.user_id = p_user_id AND ai_ia_credits.user_id = s.user_id;

  SELECT NOT EXISTS (
    SELECT 1 FROM public.market_ai_messages WHERE session_id = p_session_id
  ) INTO v_is_first;
  INSERT INTO public.ai_credit_usage_log (user_id, credit_type, credits_used, session_id)
  VALUES (p_user_id, 'market_ia', 1, p_session_id);
  INSERT INTO public.market_ai_messages (session_id, role, content)
  VALUES (p_session_id, 'user', p_user_content), (p_session_id, 'assistant', p_assistant_content);
  IF v_is_first THEN
    UPDATE public.market_ai_sessions
    SET title = CASE WHEN length(p_user_content) > 80 THEN left(p_user_content, 77) || '…' ELSE btrim(p_user_content) END
    WHERE id = p_session_id;
  END IF;
  RETURN v_remaining;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_shared_ai_credits(
  p_user_id UUID,
  p_amount INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row ai_search_credits%ROWTYPE;
BEGIN
  IF p_amount = 0 THEN RAISE EXCEPTION 'Credit adjustment cannot be zero'; END IF;
  PERFORM public.sync_paid_plan_ai_credits(p_user_id);
  UPDATE public.ai_search_credits
  SET credits_remaining = GREATEST(0, credits_remaining + p_amount),
      one_time_credits = CASE
        WHEN p_amount > 0 THEN one_time_credits + p_amount
        ELSE LEAST(one_time_credits, GREATEST(0, credits_remaining + p_amount))
      END,
      one_time_credits_expires_at = CASE
        WHEN p_amount > 0 THEN GREATEST(COALESCE(one_time_credits_expires_at, NOW()), NOW() + INTERVAL '1 year')
        WHEN LEAST(one_time_credits, GREATEST(0, credits_remaining + p_amount)) > 0 THEN one_time_credits_expires_at
        ELSE NULL
      END,
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING * INTO v_row;
  UPDATE public.ai_ia_credits
  SET credits_remaining = v_row.credits_remaining,
      credits_total = v_row.credits_total,
      one_time_credits = v_row.one_time_credits,
      one_time_credits_expires_at = v_row.one_time_credits_expires_at,
      updated_at = NOW()
  WHERE user_id = p_user_id;
  RETURN jsonb_build_object('credits_remaining', v_row.credits_remaining, 'credits_total', v_row.credits_total);
END;
$$;

CREATE OR REPLACE FUNCTION public.fulfill_shared_ai_credit_purchase(
  p_checkout_session_id TEXT,
  p_user_id UUID,
  p_ai_credits INTEGER,
  p_reveal_credits INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted INTEGER;
  v_reveal_total INTEGER := 0;
  v_period DATE;
BEGIN
  IF p_ai_credits < 0 OR p_reveal_credits < 0 THEN RAISE EXCEPTION 'Credit quantities cannot be negative'; END IF;
  INSERT INTO public.credit_purchase_log (checkout_session_id, user_id)
  VALUES (p_checkout_session_id, p_user_id)
  ON CONFLICT (checkout_session_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN RETURN FALSE; END IF;

  PERFORM public.sync_paid_plan_ai_credits(p_user_id);
  SELECT period_start::DATE INTO v_period
  FROM public.ai_search_credits WHERE user_id = p_user_id FOR UPDATE;

  IF p_ai_credits > 0 THEN
    UPDATE public.ai_search_credits
    SET credits_remaining = credits_remaining + p_ai_credits,
        one_time_credits = one_time_credits + p_ai_credits,
        one_time_credits_expires_at = GREATEST(
          COALESCE(one_time_credits_expires_at, NOW()),
          NOW() + INTERVAL '1 year'
        ),
        updated_at = NOW()
    WHERE user_id = p_user_id;
  END IF;

  IF p_reveal_credits > 0 THEN
    SELECT COALESCE(pl.reveal_credits, 0) INTO v_reveal_total
    FROM public.profiles p
    LEFT JOIN public.plans pl ON lower(pl.id) = lower(COALESCE(p.plan, 'gratuito'))
    WHERE p.id = p_user_id
    LIMIT 1;
    INSERT INTO public.bi_reveal_credits (user_id, credits_remaining, credits_total, period_start)
    VALUES (p_user_id, v_reveal_total + p_reveal_credits, v_reveal_total, v_period)
    ON CONFLICT (user_id) DO UPDATE
    SET credits_remaining = public.bi_reveal_credits.credits_remaining + p_reveal_credits,
        updated_at = NOW();
  END IF;

  UPDATE public.ai_ia_credits i
  SET credits_remaining = s.credits_remaining,
      credits_total = s.credits_total,
      one_time_credits = s.one_time_credits,
      one_time_credits_expires_at = s.one_time_credits_expires_at,
      updated_at = NOW()
  FROM public.ai_search_credits s
  WHERE s.user_id = p_user_id AND i.user_id = s.user_id;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_paid_plan_ai_credits(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_ai_search_credit(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_one_time_search_credits(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_one_time_ia_credits(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_adjust_shared_ai_credits(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fulfill_shared_ai_credit_purchase(TEXT, UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_paid_plan_ai_credits(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_ai_search_credit(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_one_time_search_credits(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_one_time_ia_credits(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_adjust_shared_ai_credits(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.fulfill_shared_ai_credit_purchase(TEXT, UUID, INTEGER, INTEGER) TO service_role;