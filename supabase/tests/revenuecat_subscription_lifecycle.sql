-- Run against the existing schema AFTER v197, inside this rollback-only test.
-- All users, wallets and queue entries are synthetic and never committed.
BEGIN;
DO $$
DECLARE
  uid UUID := gen_random_uuid();
  owner UUID := gen_random_uuid();
  result JSONB;
  monthly INTEGER;
  balance INTEGER;
  rejected BOOLEAN := false;
  count_claimed INTEGER;
  fixture_type TEXT := 'revenuecat-fixture-' || gen_random_uuid()::TEXT;
BEGIN
  INSERT INTO auth.users(id, email, raw_user_meta_data, created_at, updated_at)
  VALUES (uid, 'rc-fixture-' || uid::TEXT || '@example.invalid',
    '{"full_name":"RevenueCat fixture"}'::JSONB, now(), now());
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id = uid) THEN
    RAISE EXCEPTION 'Fixture signup did not create a profile';
  END IF;
  UPDATE public.profiles SET plan = 'gratuito',
    stripe_subscription_id = NULL, stripe_subscription_status = NULL WHERE id = uid;
  INSERT INTO public.ai_search_credits(user_id, credits_remaining, credits_total, period_start,
    one_time_credits, one_time_credits_expires_at, unified_wallet_migrated_at)
  VALUES(uid, 7, 0, CURRENT_DATE, 7, now() + interval '1 year', now())
  ON CONFLICT(user_id) DO UPDATE SET credits_remaining = 7, credits_total = 0,
    one_time_credits = 7, one_time_credits_expires_at = now() + interval '1 year',
    unified_wallet_migrated_at = now();
  IF NOT public.acquire_cron_job_lease('revenuecat:' || uid::TEXT, owner, 120) THEN
    RAISE EXCEPTION 'Fixture could not acquire its lease';
  END IF;

  result := public.apply_revenuecat_subscription_snapshot(uid, 'fixture-initial', 'empresa', 1000, now() + interval '1 month', owner);
  SELECT credits_total, credits_remaining INTO monthly, balance FROM public.ai_search_credits WHERE user_id = uid;
  IF result->>'plan' <> 'empresa' OR monthly <= 0 OR balance <> monthly + 7 THEN
    RAISE EXCEPTION 'Initial activation/atomic wallet synchronization failed';
  END IF;
  UPDATE public.ai_search_credits SET credits_remaining = credits_remaining - 3 WHERE user_id = uid;
  result := public.apply_revenuecat_subscription_snapshot(uid, 'fixture-initial', 'empresa', 1000, now() + interval '1 month', owner);
  SELECT credits_remaining INTO balance FROM public.ai_search_credits WHERE user_id = uid;
  IF result->>'replayed' <> 'true' OR balance <> monthly + 4 THEN
    RAISE EXCEPTION 'Duplicate event restored consumed credits';
  END IF;
  result := public.apply_revenuecat_subscription_snapshot(uid, 'fixture-renewal', 'empresa', 2000, now() + interval '2 months', owner);
  SELECT credits_remaining INTO balance FROM public.ai_search_credits WHERE user_id = uid;
  IF balance <> monthly + 4 THEN RAISE EXCEPTION 'Same-period renewal restored consumed credits'; END IF;
  result := public.apply_revenuecat_subscription_snapshot(uid, 'fixture-stale', 'gratuito', 500, NULL, owner);
  IF result->>'plan' <> 'empresa' THEN RAISE EXCEPTION 'Stale snapshot revoked current access'; END IF;

  result := public.apply_revenuecat_subscription_snapshot(uid, 'fixture-expired', 'gratuito', 3000, NULL, owner);
  SELECT credits_remaining INTO balance FROM public.ai_search_credits WHERE user_id = uid;
  IF result->>'plan' <> 'gratuito' OR balance <> 7 THEN
    RAISE EXCEPTION 'Expiration did not preserve extra credits';
  END IF;
  UPDATE public.profiles SET plan = 'executivo', stripe_subscription_id = 'sub_fixture',
    stripe_subscription_status = 'active' WHERE id = uid;
  PERFORM public.sync_paid_plan_ai_credits(uid);
  SELECT credits_remaining INTO monthly FROM public.ai_search_credits WHERE user_id = uid;
  result := public.apply_revenuecat_subscription_snapshot(uid, 'fixture-stripe', 'gratuito', 4000, NULL, owner);
  SELECT credits_remaining INTO balance FROM public.ai_search_credits WHERE user_id = uid;
  IF result->>'protected' <> 'true' OR result->>'plan' <> 'executivo' OR balance <> monthly THEN
    RAISE EXCEPTION 'Stripe subscription or wallet was overwritten';
  END IF;
  BEGIN
    PERFORM public.apply_revenuecat_subscription_snapshot(uid, 'fixture-fence', 'empresa', 5000, now() + interval '1 month', gen_random_uuid());
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'RevenueCat lease expired' THEN RAISE; END IF;
    rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Unowned lease committed a snapshot'; END IF;

  PERFORM public.enqueue_artifact(fixture_type, '{}'::JSONB, 'fixture-queue:' || uid::TEXT);
  SELECT count(*) INTO count_claimed FROM public.claim_supported_artifacts(owner, 1, 30, ARRAY[fixture_type]);
  IF count_claimed <> 1 THEN RAISE EXCEPTION 'Typed claim did not claim its supported fixture'; END IF;
  SELECT count(*) INTO count_claimed FROM public.claim_supported_artifacts(owner, 1, 30, ARRAY[fixture_type || '-other']);
  IF count_claimed <> 0 THEN RAISE EXCEPTION 'Typed claim took an unsupported job'; END IF;
  IF position('revenuecatSubscriptionSync' IN pg_get_functiondef('public.claim_artifacts(uuid,integer,integer)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Legacy claim lacks RevenueCat rolling-deploy exclusion';
  END IF;
  IF has_function_privilege('anon', 'public.apply_revenuecat_subscription_snapshot(uuid,text,text,bigint,timestamptz,uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.apply_revenuecat_subscription_snapshot(uuid,text,text,bigint,timestamptz,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Client role can call privileged subscription commit';
  END IF;
  RAISE NOTICE 'RevenueCat rollback-only fixture checks passed';
END;
$$;
ROLLBACK;
