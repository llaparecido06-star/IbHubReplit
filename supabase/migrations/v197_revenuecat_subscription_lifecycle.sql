-- Apply before publishing the API. No existing accounts are modified here.
BEGIN;

CREATE TABLE IF NOT EXISTS public.revenuecat_subscription_snapshots (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  observed_at_ms BIGINT NOT NULL,
  access_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.revenuecat_subscription_events (
  event_id TEXT NOT NULL CHECK (length(event_id) BETWEEN 1 AND 200),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
ALTER TABLE public.revenuecat_subscription_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenuecat_subscription_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.revenuecat_subscription_snapshots, public.revenuecat_subscription_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.revenuecat_subscription_snapshots, public.revenuecat_subscription_events TO service_role;

CREATE OR REPLACE FUNCTION public.apply_revenuecat_subscription_snapshot(
  p_user_id UUID, p_event_id TEXT, p_plan TEXT, p_observed_at_ms BIGINT,
  p_access_until TIMESTAMPTZ, p_lease_owner UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_observed BIGINT;
  v_previous_until TIMESTAMPTZ;
  v_result JSONB;
  v_changed BOOLEAN := false;
  v_protected BOOLEAN;
  v_plan TEXT;
  v_credits JSONB;
BEGIN
  IF p_plan NOT IN ('gratuito', 'professional', 'empresa', 'executivo')
    OR p_plan IS NULL OR p_observed_at_ms IS NULL OR p_observed_at_ms <= 0
    OR p_event_id IS NULL OR length(p_event_id) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Invalid verified RevenueCat snapshot';
  END IF;
  -- Fence expired owners, including a worker paused after the provider read.
  PERFORM 1 FROM public.cron_job_leases
  WHERE job_name = 'revenuecat:' || p_user_id::TEXT
    AND owner_token = p_lease_owner AND expires_at > clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RevenueCat lease expired'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('plan', 'gratuito', 'previous_plan', 'gratuito', 'changed', false, 'applied', false);
  END IF;
  SELECT result INTO v_result FROM public.revenuecat_subscription_events
  WHERE event_id = p_event_id AND user_id = p_user_id;
  IF FOUND THEN RETURN v_result || '{"replayed":true,"changed":false}'::JSONB; END IF;

  SELECT observed_at_ms, access_until INTO v_observed, v_previous_until
  FROM public.revenuecat_subscription_snapshots WHERE user_id = p_user_id;
  IF v_observed IS NOT NULL AND p_observed_at_ms < v_observed THEN
    v_result := jsonb_build_object('plan', v_profile.plan, 'previous_plan', v_profile.plan,
      'changed', false, 'applied', false);
  ELSE
    -- Never replace another provider's current or recovering subscription.
    v_protected := COALESCE(v_profile.stripe_subscription_id, '') NOT LIKE 'revenuecat:%'
      AND COALESCE(v_profile.stripe_subscription_status, '') IN ('active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused');
    v_plan := COALESCE(v_profile.plan, 'gratuito');
    IF NOT v_protected AND (p_plan <> 'gratuito' OR COALESCE(v_profile.stripe_subscription_id, '') LIKE 'revenuecat:%') THEN
      v_changed := v_plan IS DISTINCT FROM p_plan
        OR v_profile.stripe_subscription_status IS DISTINCT FROM CASE WHEN p_plan = 'gratuito' THEN 'canceled' ELSE 'active' END;
      v_plan := p_plan;
      UPDATE public.profiles SET plan = p_plan,
        stripe_subscription_id = CASE WHEN p_plan = 'gratuito' THEN NULL ELSE 'revenuecat:' || p_plan END,
        stripe_subscription_status = CASE WHEN p_plan = 'gratuito' THEN 'canceled' ELSE 'active' END,
        stripe_current_period_end = p_access_until
      WHERE id = p_user_id;
      -- Same transaction: a failure rolls back the plan, wallet and event receipt.
      -- The central function preserves valid extra credits and prevents repeated grants.
      v_credits := public.sync_paid_plan_ai_credits(p_user_id);
    END IF;
    INSERT INTO public.revenuecat_subscription_snapshots(user_id, observed_at_ms, access_until)
    VALUES (p_user_id, p_observed_at_ms, p_access_until)
    ON CONFLICT (user_id) DO UPDATE SET observed_at_ms = EXCLUDED.observed_at_ms,
      access_until = EXCLUDED.access_until, updated_at = now();
    v_result := jsonb_build_object('plan', v_plan, 'previous_plan', COALESCE(v_profile.plan, 'gratuito'),
      'changed', v_changed, 'protected', v_protected, 'applied', NOT v_protected,
      'access_until', COALESCE(p_access_until, v_previous_until), 'credits', v_credits);
  END IF;
  INSERT INTO public.revenuecat_subscription_events(event_id, user_id, result)
  VALUES (p_event_id, p_user_id, v_result);
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_revenuecat_subscription_snapshot(UUID, TEXT, TEXT, BIGINT, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_revenuecat_subscription_snapshot(UUID, TEXT, TEXT, BIGINT, TIMESTAMPTZ, UUID) TO service_role;

-- New workers only claim handlers they implement. Old published consumers
-- must never claim a RevenueCat job and kill it as an unknown job type.
CREATE OR REPLACE FUNCTION public.claim_supported_artifacts(
  p_owner UUID, p_limit INTEGER, p_lease_seconds INTEGER, p_supported_types TEXT[]
) RETURNS SETOF public.artifact_queue
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.artifact_queue SET status = 'dead', lease_owner = NULL, lease_expires_at = NULL,
    last_error = COALESCE(last_error, 'maximum attempts exceeded'), updated_at = now()
  WHERE type = ANY(p_supported_types) AND status = 'running'
    AND lease_expires_at <= now() AND attempts >= max_attempts;
  UPDATE public.artifact_queue SET status = 'pending', lease_owner = NULL, lease_expires_at = NULL, updated_at = now()
  WHERE type = ANY(p_supported_types) AND status = 'running'
    AND lease_expires_at <= now() AND attempts < max_attempts;
  RETURN QUERY
  WITH picked AS (
    SELECT id FROM public.artifact_queue
    WHERE type = ANY(p_supported_types) AND status = 'pending' AND available_at <= now()
      AND attempts < max_attempts
    ORDER BY priority DESC, created_at FOR UPDATE SKIP LOCKED LIMIT GREATEST(p_limit, 0)
  )
  UPDATE public.artifact_queue q SET status = 'running', attempts = q.attempts + 1,
    lease_owner = p_owner, lease_expires_at = now() + make_interval(secs => GREATEST(p_lease_seconds, 1)),
    updated_at = now()
  FROM picked WHERE q.id = picked.id RETURNING q.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_supported_artifacts(UUID, INTEGER, INTEGER, TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_supported_artifacts(UUID, INTEGER, INTEGER, TEXT[]) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_artifacts(
  p_owner UUID, p_limit INTEGER DEFAULT 1, p_lease_seconds INTEGER DEFAULT 300
) RETURNS SETOF public.artifact_queue
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.claim_supported_artifacts(p_owner, p_limit, p_lease_seconds,
    ARRAY(SELECT DISTINCT type FROM public.artifact_queue
      WHERE status IN ('pending', 'running') AND type <> 'revenuecatSubscriptionSync'));
$$;
REVOKE ALL ON FUNCTION public.claim_artifacts(UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_artifacts(UUID, INTEGER, INTEGER) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
