-- DB-first rollout: preserve the published six-argument RPC for old workers.
-- No account or balance is changed merely by applying this migration.
BEGIN;
CREATE OR REPLACE FUNCTION public.apply_revenuecat_subscription_snapshot_v2(
  p_user_id UUID, p_event_id TEXT, p_plan TEXT, p_observed_at_ms BIGINT,
  p_access_until TIMESTAMPTZ, p_lease_owner UUID, p_billing_day INTEGER
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_observed BIGINT;
  v_period DATE;
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
  v_effective_day INTEGER;
  v_protected BOOLEAN;
BEGIN
  IF p_plan IS NULL OR p_plan NOT IN ('gratuito','professional','empresa','executivo')
    OR (p_plan <> 'gratuito' AND (p_billing_day IS NULL OR p_billing_day NOT BETWEEN 1 AND 31)) THEN
    RAISE EXCEPTION 'Invalid verified RevenueCat billing cycle';
  END IF;
  PERFORM 1 FROM public.cron_job_leases
  WHERE job_name = 'revenuecat:' || p_user_id::TEXT
    AND owner_token = p_lease_owner AND expires_at > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RevenueCat lease expired'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF FOUND THEN
    SELECT observed_at_ms INTO v_observed
    FROM public.revenuecat_subscription_snapshots WHERE user_id = p_user_id;
    v_protected := COALESCE(v_profile.stripe_subscription_id,'') NOT LIKE 'revenuecat:%'
      AND COALESCE(v_profile.stripe_subscription_status,'') IN
        ('active','trialing','past_due','unpaid','incomplete','paused');
    IF NOT v_protected AND p_plan <> 'gratuito'
      AND v_profile.billing_day IS DISTINCT FROM p_billing_day
      AND (v_observed IS NULL OR p_observed_at_ms >= v_observed)
      AND NOT EXISTS(SELECT 1 FROM public.revenuecat_subscription_events
        WHERE user_id = p_user_id AND event_id = p_event_id) THEN
      v_period := date_trunc('month', v_today)::DATE;
      v_effective_day := LEAST(p_billing_day,
        EXTRACT(DAY FROM (v_period + interval '1 month - 1 day'))::INTEGER);
      IF EXTRACT(DAY FROM v_today)::INTEGER < v_effective_day THEN
        v_period := (v_period - interval '1 month')::DATE;
        v_effective_day := LEAST(p_billing_day,
          EXTRACT(DAY FROM (v_period + interval '1 month - 1 day'))::INTEGER);
      END IF;
      v_period := v_period + v_effective_day - 1;
      UPDATE public.profiles SET billing_day = p_billing_day WHERE id = p_user_id;
      -- Rebase the existing period before the central synchronization. Do not
      -- replenish already spent credits merely because the anniversary changed.
      UPDATE public.ai_search_credits SET period_start = v_period WHERE user_id = p_user_id;
      UPDATE public.ai_ia_credits SET period_start = v_period WHERE user_id = p_user_id;
      UPDATE public.bi_reveal_credits SET period_start = v_period WHERE user_id = p_user_id;
    END IF;
  END IF;
  -- Retains existing plan/catalog checks, fencing, stale-event handling,
  -- idempotent receipts, extra preservation and the atomic shared-wallet RPC.
  RETURN public.apply_revenuecat_subscription_snapshot(
    p_user_id,p_event_id,p_plan,p_observed_at_ms,p_access_until,p_lease_owner);
END;
$$;
REVOKE ALL ON FUNCTION public.apply_revenuecat_subscription_snapshot_v2(UUID,TEXT,TEXT,BIGINT,TIMESTAMPTZ,UUID,INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_revenuecat_subscription_snapshot_v2(UUID,TEXT,TEXT,BIGINT,TIMESTAMPTZ,UUID,INTEGER)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
