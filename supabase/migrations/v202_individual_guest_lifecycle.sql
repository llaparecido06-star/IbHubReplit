-- Individual owner + one guest. Dormant until an administrator opens the program.
-- No existing agreement, company, profile, quota or balance is activated/changed.
BEGIN;
CREATE TABLE public.individual_guest_program (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  opened_at timestamptz,
  CHECK(NOT enabled OR opened_at IS NOT NULL)
);
INSERT INTO public.individual_guest_program(singleton) VALUES(true);
ALTER TABLE public.individual_guest_program ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.individual_guest_program FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.individual_guest_program TO service_role;

ALTER TABLE public.individual_guest_agreements
  ADD COLUMN invitation_expires_at timestamptz,
  ADD COLUMN access_until timestamptz,
  ADD COLUMN proof jsonb,
  ADD COLUMN proof_checked_at timestamptz;
ALTER TABLE public.individual_guest_agreements
  DROP CONSTRAINT individual_guest_agreements_state_check;
ALTER TABLE public.individual_guest_agreements
  ADD CONSTRAINT individual_guest_agreements_state_check
  CHECK(state IN ('draft','ready','pending','active','revoked','ended'));
DROP INDEX public.individual_one_guest_agreement_per_owner;
CREATE UNIQUE INDEX individual_one_guest_agreement_per_owner
  ON public.individual_guest_agreements(owner_user_id)
  WHERE state IN ('draft','ready','pending','active');

-- Helpers are callable ONLY by definer functions, not even directly by service_role.
CREATE FUNCTION public.assert_individual_guest_proof(
  p_owner uuid,p_source text,p_proof jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE p public.profiles%ROWTYPE; program public.individual_guest_program%ROWTYPE;
BEGIN
  SELECT * INTO program FROM public.individual_guest_program WHERE singleton;
  SELECT * INTO p FROM public.profiles WHERE id=p_owner FOR SHARE;
  IF NOT program.enabled OR p.id IS NULL OR lower(p.plan) IS DISTINCT FROM 'executivo'
    OR p_proof IS NULL OR jsonb_typeof(p_proof)<>'object'
    OR p_proof->>'plan_id' IS DISTINCT FROM 'executivo'
    OR (p_proof->>'access_until') IS NULL
    OR (p_proof->>'access_until')::timestamptz<=clock_timestamp() THEN
    RAISE EXCEPTION 'Guest owner is not eligible' USING ERRCODE='42501';
  END IF;
  IF p_source='courtesy_explicit' THEN
    IF p_proof->>'provider' IS DISTINCT FROM 'courtesy'
      OR p.courtesy_until IS NULL OR p.courtesy_until<=clock_timestamp()
      OR (p_proof->>'access_until')::timestamptz>p.courtesy_until THEN
      RAISE EXCEPTION 'Explicit courtesy is not valid' USING ERRCODE='42501';
    END IF;
  ELSIF p_source='new_individual' THEN
    IF p_proof->>'provider' IS NULL OR p_proof->>'provider' NOT IN ('stripe','revenuecat')
      OR p_proof->>'started_at' IS NULL
      OR (p_proof->>'started_at')::timestamptz<program.opened_at THEN
      RAISE EXCEPTION 'Only new verified individual purchases are eligible' USING ERRCODE='42501';
    END IF;
    IF p_proof->>'purchase_type'='annual_onetime' THEN
      IF p_proof->>'provider' IS DISTINCT FROM 'stripe' OR p.annual_plan IS DISTINCT FROM 'executivo'
        OR p.annual_plan_expires_at IS NULL OR p.annual_plan_expires_at<=clock_timestamp()
        OR (p_proof->>'access_until')::timestamptz>p.annual_plan_expires_at
        OR coalesce(p_proof->>'purchase_reference','') NOT LIKE 'cs_%' THEN
        RAISE EXCEPTION 'Annual purchase is not eligible' USING ERRCODE='42501';
      END IF;
    ELSIF p.stripe_subscription_status IS DISTINCT FROM 'active' OR p.stripe_subscription_id IS NULL
      OR p_proof->>'profile_subscription_id' IS DISTINCT FROM p.stripe_subscription_id THEN
      RAISE EXCEPTION 'Subscription is not eligible' USING ERRCODE='42501';
    END IF;
  ELSE RAISE EXCEPTION 'Invalid eligibility source' USING ERRCODE='22023';
  END IF;
END; $$;
REVOKE ALL ON FUNCTION public.assert_individual_guest_proof(uuid,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.manage_individual_guest(
  p_actor_id uuid,p_request_id uuid,p_action text,p_agreement_id uuid,
  p_payload jsonb,p_proof jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  previous public.access_foundation_events%ROWTYPE;
  a public.individual_guest_agreements%ROWTYPE;
  target uuid; participant uuid; owner_id uuid; result_data jsonb; snapshot jsonb;
  request_data jsonb := jsonb_build_object('action',p_action,'agreement_id',p_agreement_id,'payload',p_payload);
  program public.individual_guest_program%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL OR p_request_id IS NULL OR p_payload IS NULL
    OR jsonb_typeof(p_payload)<>'object' THEN
    RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
  SELECT * INTO previous FROM public.access_foundation_events WHERE request_id=p_request_id;
  IF FOUND THEN
    IF previous.actor_id<>p_actor_id OR previous.entity_kind<>'guest' OR previous.request<>request_data THEN
      RAISE EXCEPTION 'Idempotency key conflict' USING ERRCODE='23505';
    END IF;
    RETURN previous.result||jsonb_build_object('replayed',true);
  END IF;
  SELECT * INTO program FROM public.individual_guest_program WHERE singleton FOR UPDATE;
  IF p_action='program' THEN
    PERFORM public.assert_access_foundation_admin(p_actor_id);
    IF jsonb_typeof(p_payload->'enabled') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'Invalid program state' USING ERRCODE='22023';
    END IF;
    UPDATE public.individual_guest_program SET enabled=(p_payload->>'enabled')::boolean,
      opened_at=CASE WHEN (p_payload->>'enabled')::boolean THEN coalesce(opened_at,clock_timestamp()) ELSE opened_at END
      WHERE singleton RETURNING * INTO program;
    result_data:=jsonb_build_object('enabled',program.enabled,'opened_at',program.opened_at,'replayed',false);
    INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
      VALUES(p_request_id,'guest','00000000-0000-0000-0000-000000000001',p_actor_id,p_action,1,request_data,result_data);
    RETURN result_data;
  END IF;
  IF p_action IN ('authorize','self_authorize') THEN
    IF p_action='authorize' THEN PERFORM public.assert_access_foundation_admin(p_actor_id);
    ELSIF p_payload->>'owner_user_id' IS DISTINCT FROM p_actor_id::text
      OR p_payload->>'eligibility_source' IS DISTINCT FROM 'new_individual' THEN
      RAISE EXCEPTION 'Invalid self authorization' USING ERRCODE='42501';
    END IF;
    owner_id:=(p_payload->>'owner_user_id')::uuid;
    PERFORM pg_advisory_xact_lock(hashtextextended('individual-guest-user:'||owner_id::text,0));
    IF EXISTS(SELECT 1 FROM public.individual_guest_agreements
      WHERE guest_user_id=owner_id AND state IN ('pending','active')) THEN
      RAISE EXCEPTION 'A guest cannot also sponsor another guest' USING ERRCODE='23505';
    END IF;
    PERFORM public.assert_individual_guest_proof(owner_id,p_payload->>'eligibility_source',p_proof);
    SELECT jsonb_build_object('id',id,'features',features,'ai_search_credits',ai_search_credits,'reveal_credits',reveal_credits)
      INTO snapshot FROM public.plans WHERE id='executivo';
    IF snapshot IS NULL THEN RAISE EXCEPTION 'Plan catalogue unavailable'; END IF;
    SELECT * INTO a FROM public.individual_guest_agreements WHERE owner_user_id=owner_id
      AND state IN ('draft','ready','pending','active') FOR UPDATE;
    IF FOUND AND a.state<>'draft' THEN
      IF p_action='self_authorize' THEN
        RETURN jsonb_build_object('id',a.id,'state',a.state,'version',a.version,'replayed',true);
      END IF;
      RAISE EXCEPTION 'Owner already authorized; review existing agreement' USING ERRCODE='23505';
    END IF;
    IF NOT FOUND THEN
      INSERT INTO public.individual_guest_agreements(owner_user_id,eligibility_source,source_reference,plan_snapshot,created_by)
        VALUES(owner_id,p_payload->>'eligibility_source',p_payload->>'source_reference',snapshot,p_actor_id)
        RETURNING * INTO a;
    END IF;
    UPDATE public.individual_guest_agreements SET state='ready',guest_user_id=NULL,
      eligibility_source=p_payload->>'eligibility_source',source_reference=p_payload->>'source_reference',
      eligibility_verified=true,plan_snapshot=snapshot,proof=p_proof,proof_checked_at=clock_timestamp(),
      access_until=(p_proof->>'access_until')::timestamptz,version=version+1 WHERE id=a.id RETURNING * INTO a;
  ELSE
    SELECT * INTO a FROM public.individual_guest_agreements WHERE id=p_agreement_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agreement not found' USING ERRCODE='P0002'; END IF;
    IF p_actor_id IS DISTINCT FROM a.owner_user_id AND p_actor_id IS DISTINCT FROM a.guest_user_id THEN
      RAISE EXCEPTION 'Not a participant' USING ERRCODE='42501';
    END IF;
    target:=a.guest_user_id;
    IF p_action='invite' THEN
      SELECT id INTO target FROM public.profiles WHERE lower(username)=lower(p_payload->>'guest_username');
      IF target IS NULL OR target=a.owner_user_id THEN
        RAISE EXCEPTION 'Recipient unavailable' USING ERRCODE='22023';
      END IF;
    END IF;
    -- Consistent participant ordering fences invitations, acceptance and replacement.
    FOR participant IN SELECT DISTINCT x FROM unnest(ARRAY[a.owner_user_id,target]) AS x WHERE x IS NOT NULL ORDER BY x LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('individual-guest-user:'||participant::text,0));
    END LOOP;
    SELECT * INTO a FROM public.individual_guest_agreements WHERE id=p_agreement_id FOR UPDATE;
    IF a.version IS DISTINCT FROM (p_payload->>'expected_version')::integer THEN
      RAISE EXCEPTION 'Agreement changed; reload before proceeding' USING ERRCODE='40001';
    END IF;
    IF p_action IN ('invite','accept') THEN
      PERFORM public.assert_individual_guest_proof(a.owner_user_id,a.eligibility_source,p_proof);
      IF NOT a.eligibility_verified THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
      IF EXISTS(SELECT 1 FROM public.individual_guest_agreements other WHERE other.id<>a.id
        AND ((other.owner_user_id=target AND other.state IN ('pending','active'))
          OR (other.guest_user_id=target AND other.state IN ('pending','active')))) THEN
        RAISE EXCEPTION 'Recipient already has a guest relationship' USING ERRCODE='23505';
      END IF;
      IF p_action='invite' AND EXISTS(SELECT 1 FROM public.individual_guest_agreements other
        WHERE other.guest_user_id=a.owner_user_id AND other.state IN ('pending','active')) THEN
        RAISE EXCEPTION 'A guest cannot sponsor another guest' USING ERRCODE='23505';
      END IF;
    END IF;
    IF p_action='invite' AND p_actor_id=a.owner_user_id AND a.state='ready' THEN
      UPDATE public.individual_guest_agreements SET guest_user_id=target,state='pending',
        invitation_expires_at=clock_timestamp()+interval '7 days',proof=p_proof,proof_checked_at=clock_timestamp(),
        access_until=(p_proof->>'access_until')::timestamptz,version=version+1 WHERE id=a.id RETURNING * INTO a;
    ELSIF p_action='accept' AND p_actor_id=a.guest_user_id AND a.state='pending'
      AND a.invitation_expires_at>clock_timestamp() THEN
      UPDATE public.individual_guest_agreements SET state='active',invitation_expires_at=NULL,
        proof=p_proof,proof_checked_at=clock_timestamp(),access_until=(p_proof->>'access_until')::timestamptz,
        version=version+1 WHERE id=a.id RETURNING * INTO a;
    ELSIF (p_action='revoke' AND p_actor_id=a.owner_user_id AND a.state IN ('pending','active'))
      OR (p_action='decline' AND p_actor_id=a.guest_user_id AND a.state='pending')
      OR (p_action='leave' AND p_actor_id=a.guest_user_id AND a.state='active') THEN
      UPDATE public.individual_guest_agreements SET state='ready',guest_user_id=NULL,invitation_expires_at=NULL,
        version=version+1 WHERE id=a.id RETURNING * INTO a;
    ELSE RAISE EXCEPTION 'Invalid state transition' USING ERRCODE='40001';
    END IF;
  END IF;
  result_data:=jsonb_build_object('id',a.id,'state',a.state,'version',a.version,'replayed',false);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'guest',a.id,p_actor_id,p_action,a.version,request_data,result_data);
  RETURN result_data;
END; $$;
REVOKE ALL ON FUNCTION public.manage_individual_guest(uuid,uuid,text,uuid,jsonb,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_individual_guest(uuid,uuid,text,uuid,jsonb,jsonb) TO service_role;

CREATE FUNCTION public.refresh_individual_guest_proof(p_actor_id uuid,p_agreement_id uuid,p_proof jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.individual_guest_agreements%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.individual_guest_program WHERE singleton FOR SHARE;
  SELECT * INTO a FROM public.individual_guest_agreements WHERE id=p_agreement_id FOR UPDATE;
  IF NOT FOUND OR p_actor_id IS DISTINCT FROM a.owner_user_id AND p_actor_id IS DISTINCT FROM a.guest_user_id
    OR a.state NOT IN ('ready','pending','active') THEN
    RAISE EXCEPTION 'Not a live participant' USING ERRCODE='42501';
  END IF;
  PERFORM public.assert_individual_guest_proof(a.owner_user_id,a.eligibility_source,p_proof);
  UPDATE public.individual_guest_agreements SET proof=p_proof,proof_checked_at=clock_timestamp(),
    access_until=(p_proof->>'access_until')::timestamptz WHERE id=a.id;
END; $$;
REVOKE ALL ON FUNCTION public.refresh_individual_guest_proof(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.refresh_individual_guest_proof(uuid,uuid,jsonb) TO service_role;

CREATE FUNCTION public.resolve_individual_guest_wallet(p_actor_id uuid,p_agreement_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.individual_guest_agreements%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.individual_guest_program WHERE singleton FOR SHARE;
  SELECT * INTO a FROM public.individual_guest_agreements WHERE id=p_agreement_id FOR UPDATE;
  IF NOT FOUND OR a.state<>'active' OR NOT a.eligibility_verified
    OR p_actor_id IS DISTINCT FROM a.owner_user_id AND p_actor_id IS DISTINCT FROM a.guest_user_id
    OR a.proof_checked_at IS NULL OR a.proof_checked_at<clock_timestamp()-interval '2 minutes' THEN
    RAISE EXCEPTION 'Shared individual wallet unavailable' USING ERRCODE='42501';
  END IF;
  PERFORM public.assert_individual_guest_proof(a.owner_user_id,a.eligibility_source,a.proof);
  RETURN a.owner_user_id;
END; $$;
REVOKE ALL ON FUNCTION public.resolve_individual_guest_wallet(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.resolve_individual_guest_wallet(uuid,uuid) TO service_role;

-- Keep legacy company authorization unchanged; existing paid-turn RPCs call this
-- inside the same transaction as debit, idempotency, receipt and private messages.
-- Preserve the ACTUAL published implementation, not a potentially stale migration.
DO $preserve$
DECLARE definition text; owner_name text; is_definer boolean; copied text;
BEGIN
  IF to_regprocedure('public.resolve_company_ai_wallet_legacy_before_individual(uuid,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected existing legacy copy; manual review required';
  END IF;
  SELECT pg_get_functiondef(oid),pg_get_userbyid(proowner),prosecdef INTO definition,owner_name,is_definer
    FROM pg_proc WHERE oid='public.resolve_company_ai_wallet(uuid,uuid)'::regprocedure;
  IF NOT coalesce(is_definer,false) THEN RAISE EXCEPTION 'Unexpected legacy authorization mode'; END IF;
  copied:=replace(definition,'CREATE OR REPLACE FUNCTION public.resolve_company_ai_wallet(',
    'CREATE OR REPLACE FUNCTION public.resolve_company_ai_wallet_legacy_before_individual(');
  IF copied=definition THEN RAISE EXCEPTION 'Unsupported legacy definition'; END IF;
  EXECUTE copied;
  EXECUTE format('ALTER FUNCTION public.resolve_company_ai_wallet_legacy_before_individual(uuid,uuid) OWNER TO %I',owner_name);
END $preserve$;
REVOKE ALL ON FUNCTION public.resolve_company_ai_wallet_legacy_before_individual(uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.resolve_company_ai_wallet(p_actor_id uuid,p_company_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.individual_guest_agreements WHERE id=p_company_id) THEN
    RETURN public.resolve_individual_guest_wallet(p_actor_id,p_company_id);
  END IF;
  RETURN public.resolve_company_ai_wallet_legacy_before_individual(p_actor_id,p_company_id);
END; $$;
REVOKE ALL ON FUNCTION public.resolve_company_ai_wallet(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.resolve_company_ai_wallet(uuid,uuid) TO service_role;

-- An atomic reveal debit also protects concurrent personal-owner + guest usage.
-- Existing profiles, logs, AI turns and paid-turn/billing policies are not rewritten.
CREATE FUNCTION public.consume_bi_reveal_credit_v2(p_actor_id uuid,p_wallet_id uuid,p_record_type text,p_record_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE owner_id uuid:=p_actor_id; c public.bi_reveal_credits%ROWTYPE; seen boolean;
  synced jsonb; period_value date; quota integer; extras integer; remaining integer;
BEGIN
  IF p_actor_id IS NULL OR (p_record_type IS NULL)<>(p_record_key IS NULL)
    OR p_record_type NOT IN ('exportador','retail_price') OR length(p_record_key) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Invalid reveal identity' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('individual-reveal-actor:'||p_actor_id::text,0));
  IF p_wallet_id IS NOT NULL THEN owner_id:=public.resolve_individual_guest_wallet(p_actor_id,p_wallet_id); END IF;
  synced:=public.sync_paid_plan_ai_credits(owner_id);
  period_value:=(synced->>'search_period_start')::date;
  IF period_value IS NULL THEN RAISE EXCEPTION 'Credit period unavailable'; END IF;
  SELECT CASE WHEN lower(p.plan) IN ('free','gratuito','comunidade','comunidade_ideal_bi') THEN 0
    ELSE coalesce(p.reveal_credits_override,pl.reveal_credits,0) END
    INTO quota FROM public.profiles p LEFT JOIN public.plans pl ON pl.id=p.plan WHERE p.id=owner_id;
  IF quota IS NULL OR quota<0 THEN RAISE EXCEPTION 'Reveal quota unavailable'; END IF;
  INSERT INTO public.bi_reveal_credits(user_id,credits_remaining,credits_total,period_start)
    VALUES(owner_id,quota,quota,period_value) ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO c FROM public.bi_reveal_credits WHERE user_id=owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reveal wallet unavailable'; END IF;
  extras:=greatest(0,least(coalesce(c.one_time_credits,0),c.credits_remaining));
  IF c.one_time_credits_expires_at IS NOT NULL AND c.one_time_credits_expires_at<=clock_timestamp() THEN extras:=0; END IF;
  remaining:=greatest(0,c.credits_remaining-coalesce(c.one_time_credits,0));
  IF c.period_start::date<period_value THEN remaining:=quota;
  ELSIF quota>c.credits_total THEN remaining:=remaining+quota-c.credits_total;
  ELSE remaining:=least(remaining,quota);
  END IF;
  UPDATE public.bi_reveal_credits SET credits_remaining=remaining+extras,credits_total=quota,
    one_time_credits=extras,one_time_credits_expires_at=CASE WHEN extras>0 THEN one_time_credits_expires_at END,
    period_start=greatest(period_start::date,period_value),updated_at=clock_timestamp()
    WHERE user_id=owner_id RETURNING * INTO c;
  -- A balance read synchronizes only this wallet; it never consumes.
  IF p_record_type IS NULL THEN
    RETURN jsonb_build_object('credits_remaining',c.credits_remaining,'credits_total',c.credits_total,'period_start',c.period_start);
  END IF;
  SELECT EXISTS(SELECT 1 FROM public.bi_reveal_log WHERE user_id=p_actor_id AND record_type=p_record_type
    AND record_key=p_record_key) INTO seen;
  IF NOT seen THEN
    IF c.credits_remaining<=0 THEN RETURN jsonb_build_object('ok',false,'credits_remaining',0,'credits_total',c.credits_total); END IF;
    UPDATE public.bi_reveal_credits SET credits_remaining=credits_remaining-1,
      one_time_credits=least(one_time_credits,credits_remaining-1),
      one_time_credits_expires_at=CASE WHEN least(one_time_credits,credits_remaining-1)>0 THEN one_time_credits_expires_at END,
      updated_at=clock_timestamp() WHERE user_id=owner_id RETURNING * INTO c;
    INSERT INTO public.bi_reveal_log(user_id,record_type,record_key) VALUES(p_actor_id,p_record_type,p_record_key);
    INSERT INTO public.ai_credit_usage_log(user_id,credit_type,credits_used) VALUES(p_actor_id,'bi_reveal',1);
  END IF;
  RETURN jsonb_build_object('ok',true,'already_revealed',seen,'credits_remaining',c.credits_remaining,'credits_total',c.credits_total);
END; $$;
REVOKE ALL ON FUNCTION public.consume_bi_reveal_credit_v2(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.consume_bi_reveal_credit_v2(uuid,uuid,text,text) TO service_role;
COMMIT;
