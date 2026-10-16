-- Rollback-only fixtures; run after v198. Never commit fixture customer rows.
BEGIN;
DO $$
DECLARE
  uid UUID := gen_random_uuid();
  owner UUID := gen_random_uuid();
  result JSONB;
  before_shared JSONB;
  before_mirror JSONB;
  before_reveal JSONB;
  expected_period DATE;
  actual_period DATE;
  actual_day INTEGER;
  balance INTEGER;
  quota INTEGER;
BEGIN
  INSERT INTO auth.users(id,email,raw_user_meta_data,created_at,updated_at)
  VALUES(uid,'cycle-fixture-' || uid::TEXT || '@example.invalid',
    '{"full_name":"Cycle fixture"}',now(),now());
  UPDATE public.profiles SET plan='empresa',stripe_subscription_id='revenuecat:empresa',
    stripe_subscription_status='active',billing_day=NULL WHERE id=uid;
  INSERT INTO public.ai_search_credits(user_id,credits_remaining,credits_total,period_start,
    one_time_credits,one_time_credits_expires_at,unified_wallet_migrated_at)
  VALUES(uid,65,75,date_trunc('month',now())::DATE,7,now()+interval '1 year',now())
  ON CONFLICT(user_id) DO UPDATE SET credits_remaining=65,credits_total=75,
    one_time_credits=7,one_time_credits_expires_at=now()+interval '1 year',
    period_start=date_trunc('month',now())::DATE;
  INSERT INTO public.ai_ia_credits(user_id,credits_remaining,credits_total,period_start,
    one_time_credits,one_time_credits_expires_at)
  SELECT user_id,credits_remaining,credits_total,period_start,one_time_credits,one_time_credits_expires_at
  FROM public.ai_search_credits WHERE user_id=uid
  ON CONFLICT(user_id) DO UPDATE SET credits_remaining=65,credits_total=75,
    one_time_credits=7,one_time_credits_expires_at=now()+interval '1 year',
    period_start=date_trunc('month',now())::DATE;
  INSERT INTO public.bi_reveal_credits(user_id,credits_remaining,credits_total,period_start)
  VALUES(uid,23,20,date_trunc('month',now())::DATE)
  ON CONFLICT(user_id) DO UPDATE SET credits_remaining=23,credits_total=20;
  SELECT to_jsonb(s)-'period_start' INTO before_shared FROM public.ai_search_credits s WHERE user_id=uid;
  SELECT to_jsonb(i)-'period_start' INTO before_mirror FROM public.ai_ia_credits i WHERE user_id=uid;
  SELECT to_jsonb(r)-'period_start' INTO before_reveal FROM public.bi_reveal_credits r WHERE user_id=uid;
  PERFORM public.acquire_cron_job_lease('revenuecat:' || uid::TEXT,owner,120);
  result := public.apply_revenuecat_subscription_snapshot_v2(uid,'cycle-align','empresa',
    1000,now()+interval '1 month',owner,16);
  SELECT billing_day INTO actual_day FROM public.profiles WHERE id=uid;
  SELECT period_start INTO expected_period FROM public.ai_search_credits WHERE user_id=uid;
  IF actual_day <> 16 OR EXTRACT(DAY FROM expected_period) <> 16 THEN
    RAISE EXCEPTION 'Store anchor was not applied';
  END IF;
  IF (SELECT credits_remaining<>65 OR one_time_credits<>7 FROM public.ai_search_credits WHERE user_id=uid)
    OR (SELECT credits_remaining<>65 OR one_time_credits<>7 FROM public.ai_ia_credits WHERE user_id=uid)
    OR (SELECT credits_remaining<>23 OR credits_total<>20 FROM public.bi_reveal_credits WHERE user_id=uid) THEN
    RAISE EXCEPTION 'Alignment changed balances or extras';
  END IF;
  IF (SELECT period_start::DATE FROM public.ai_ia_credits WHERE user_id=uid) <> expected_period
    OR (SELECT period_start FROM public.bi_reveal_credits WHERE user_id=uid) <> expected_period THEN
    RAISE EXCEPTION 'Wallet cycle markers do not match';
  END IF;
  UPDATE public.ai_search_credits SET credits_remaining=62 WHERE user_id=uid;
  result := public.apply_revenuecat_subscription_snapshot_v2(uid,'cycle-align','empresa',
    1000,now()+interval '1 month',owner,5);
  IF result->>'replayed'<>'true' OR (SELECT credits_remaining<>62 FROM public.ai_search_credits WHERE user_id=uid)
    OR (SELECT billing_day<>16 FROM public.profiles WHERE id=uid) THEN
    RAISE EXCEPTION 'Replay changed anchor or restored usage';
  END IF;
  result := public.apply_revenuecat_subscription_snapshot_v2(uid,'cycle-stale','empresa',
    900,now()+interval '1 month',owner,5);
  IF (SELECT billing_day<>16 FROM public.profiles WHERE id=uid) THEN
    RAISE EXCEPTION 'Stale snapshot changed anchor';
  END IF;
  -- Simulate the next monthly renewal by marking the last granted period old.
  UPDATE public.ai_search_credits SET period_start=expected_period-interval '1 month' WHERE user_id=uid;
  result := public.apply_revenuecat_subscription_snapshot_v2(uid,'cycle-renew','empresa',
    2000,now()+interval '1 month',owner,16);
  SELECT credits_total,credits_remaining INTO quota,balance FROM public.ai_search_credits WHERE user_id=uid;
  IF balance<>quota+7 THEN RAISE EXCEPTION 'Renewal did not preserve extras'; END IF;
  UPDATE public.ai_search_credits SET credits_remaining=credits_remaining-2 WHERE user_id=uid;
  result := public.apply_revenuecat_subscription_snapshot_v2(uid,'cycle-same-period','empresa',
    3000,now()+interval '1 month',owner,16);
  IF (SELECT credits_remaining FROM public.ai_search_credits WHERE user_id=uid)<>balance-2 THEN
    RAISE EXCEPTION 'Same-period event refilled credits';
  END IF;
  UPDATE public.profiles SET stripe_subscription_id='sub_cycle_fixture',billing_day=9 WHERE id=uid;
  SELECT to_jsonb(s) INTO before_shared FROM public.ai_search_credits s WHERE user_id=uid;
  SELECT to_jsonb(r) INTO before_reveal FROM public.bi_reveal_credits r WHERE user_id=uid;
  result := public.apply_revenuecat_subscription_snapshot_v2(uid,'cycle-stripe','empresa',
    4000,now()+interval '1 month',owner,16);
  IF result->>'protected'<>'true'
    OR (SELECT billing_day<>9 FROM public.profiles WHERE id=uid)
    OR (SELECT to_jsonb(s) FROM public.ai_search_credits s WHERE user_id=uid)<>before_shared
    OR (SELECT to_jsonb(r) FROM public.bi_reveal_credits r WHERE user_id=uid)<>before_reveal THEN
    RAISE EXCEPTION 'Stripe cycle or wallet was modified';
  END IF;
  IF has_function_privilege('anon',
    'public.apply_revenuecat_subscription_snapshot_v2(uuid,text,text,bigint,timestamptz,uuid,integer)','EXECUTE')
    OR has_function_privilege('authenticated',
    'public.apply_revenuecat_subscription_snapshot_v2(uuid,text,text,bigint,timestamptz,uuid,integer)','EXECUTE') THEN
    RAISE EXCEPTION 'Client can bypass server verification';
  END IF;
END $$;
ROLLBACK;
