-- v161_market_ai_free_access.sql
-- Liberates Market AI for authenticated accounts and provisions the current
-- free-plan cycle without reducing paid or purchased balances.
--
-- Apply manually in Supabase SQL Editor (development, then production).
-- Idempotent: safe to run more than once.

-- Keep this migration safe when v143 has not yet been applied.
CREATE TABLE IF NOT EXISTS ai_ia_credits (
  user_id                    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  credits_remaining          INT NOT NULL DEFAULT 0,
  credits_total              INT NOT NULL DEFAULT 0,
  period_start               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE ai_ia_credits
  ADD COLUMN IF NOT EXISTS one_time_credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_ia_credits
  ADD COLUMN IF NOT EXISTS one_time_credits_expires_at TIMESTAMPTZ;

-- Recover the old additive balance convention before provisioning. Rows
-- created before v143 had no separate one-time column.
UPDATE ai_ia_credits
SET one_time_credits = GREATEST(one_time_credits, credits_remaining - credits_total)
WHERE credits_remaining > credits_total;

-- New free users and free users without a row receive the current São Paulo
-- month immediately. The row is intentionally not touched for paid plans.
INSERT INTO ai_ia_credits (user_id, credits_remaining, credits_total, period_start)
SELECT u.id, 5, 5,
       date_trunc('month', NOW() AT TIME ZONE 'America/Sao_Paulo')
         AT TIME ZONE 'America/Sao_Paulo'
FROM auth.users u
LEFT JOIN profiles p ON p.id = u.id
LEFT JOIN ai_ia_credits c ON c.user_id = u.id
WHERE LOWER(COALESCE(p.plan, 'free')) IN ('free', 'gratuito')
  AND c.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;

-- Bring free users with an older period (or an old zero quota) up to this
-- cycle's monthly entitlement. The WHERE condition is deliberate: a rerun
-- must never replenish credits that were already consumed in the same month.
-- one_time_credits is always carried separately; existing larger balances are
-- preserved rather than reduced.
UPDATE ai_ia_credits c
SET credits_remaining = c.one_time_credits
    + GREATEST(5, c.credits_remaining - c.one_time_credits),
    credits_total = GREATEST(5, c.credits_total),
    period_start = date_trunc('month', NOW() AT TIME ZONE 'America/Sao_Paulo')
      AT TIME ZONE 'America/Sao_Paulo',
    updated_at = NOW()
FROM auth.users u
LEFT JOIN profiles p ON p.id = u.id
WHERE u.id = c.user_id
  AND LOWER(COALESCE(p.plan, 'free')) IN ('free', 'gratuito')
  AND (
    to_char(c.period_start AT TIME ZONE 'UTC', 'YYYY-MM')
      < to_char(NOW() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')
    OR c.credits_total < 5
  );

-- Atomic São Paulo-month rollover. It only updates an older period, so a
-- concurrent second request cannot restore a credit another request spent.
CREATE OR REPLACE FUNCTION renew_free_ia_credits_for_period(
  p_user_id UUID,
  p_monthly_credits INT,
  p_period_start TIMESTAMPTZ
) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_updated_count INTEGER;
BEGIN
  UPDATE ai_ia_credits
  SET credits_remaining = GREATEST(0, p_monthly_credits) + one_time_credits,
      credits_total = GREATEST(0, p_monthly_credits),
      period_start = p_period_start,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND to_char(period_start AT TIME ZONE 'UTC', 'YYYY-MM')
      < to_char(p_period_start AT TIME ZONE 'UTC', 'YYYY-MM');
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count > 0;
END;
$fn$;
REVOKE ALL ON FUNCTION renew_free_ia_credits_for_period(UUID, INT, TIMESTAMPTZ) FROM PUBLIC;

-- The API calls these functions through the service role.
DO $$
BEGIN

  IF to_regprocedure('grant_one_time_ia_credits(uuid,integer)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.grant_one_time_ia_credits(UUID, INT) TO service_role';
  END IF;
  IF to_regprocedure('consume_ia_credit(uuid)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.consume_ia_credit(UUID) TO service_role';
  END IF;
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.renew_free_ia_credits_for_period(UUID, INT, TIMESTAMPTZ) TO service_role';
END $$;