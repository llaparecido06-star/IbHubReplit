-- Phase 2: isolated DRAFTS only. No activation, backfill, provider call, personal
-- wallet write or runtime permission integration. Apply explicitly DB-first.
CREATE TABLE public.corporate_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','active','suspended','ended')),
  current_version integer NOT NULL DEFAULT 1 CHECK (current_version BETWEEN 1 AND 2000000000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.corporate_contract_revisions (
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  version integer NOT NULL CHECK (version > 0),
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms) = 'object'),
  plan_snapshot jsonb NOT NULL CHECK (
    jsonb_typeof(plan_snapshot) = 'object'
    AND plan_snapshot->>'id' IN ('basico','professional','empresa','executivo')),
  gross_cents bigint NOT NULL CHECK (gross_cents >= 0),
  total_cents bigint NOT NULL CHECK (total_cents BETWEEN 0 AND gross_cents),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(contract_id, version)
);
CREATE TABLE public.corporate_seats (
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  seat_number integer NOT NULL CHECK (seat_number BETWEEN 1 AND 1000),
  -- No cascading profile FK: deletion must not erase the contractual evidence.
  -- Assignment and later activation must verify that this profile still exists.
  assigned_user_id uuid,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(contract_id, seat_number)
);
-- Reservation is exclusive even in draft. Release it explicitly to move users.
CREATE UNIQUE INDEX corporate_one_seat_per_user
  ON public.corporate_seats(assigned_user_id) WHERE assigned_user_id IS NOT NULL;
CREATE TABLE public.corporate_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL,
  seat_number integer NOT NULL,
  credit_kind text NOT NULL CHECK (credit_kind IN ('ai','reveal')),
  quota integer NOT NULL CHECK (quota >= 0),
  remaining integer NOT NULL DEFAULT 0 CHECK (remaining >= 0),
  cycle_start timestamptz,
  expires_at timestamptz,
  FOREIGN KEY(contract_id,seat_number) REFERENCES public.corporate_seats ON DELETE CASCADE,
  UNIQUE(contract_id,seat_number,credit_kind),
  CHECK ((cycle_start IS NULL AND expires_at IS NULL AND remaining = 0)
    OR (cycle_start IS NOT NULL AND expires_at > cycle_start))
);
CREATE TABLE public.individual_guest_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  guest_user_id uuid,
  eligibility_source text NOT NULL CHECK (eligibility_source IN ('new_individual','courtesy_explicit')),
  -- Internal offer/courtesy reference, NOT a provider credential or bearer token.
  source_reference text NOT NULL CHECK (length(source_reference) BETWEEN 1 AND 200),
  eligibility_verified boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','pending','active','revoked','ended')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  plan_snapshot jsonb NOT NULL CHECK (plan_snapshot->>'id' = 'executivo'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (owner_user_id IS DISTINCT FROM guest_user_id)
);
CREATE UNIQUE INDEX individual_one_guest_agreement_per_owner
  ON public.individual_guest_agreements(owner_user_id) WHERE state IN ('draft','pending','active');
CREATE UNIQUE INDEX individual_one_live_guest_link
  ON public.individual_guest_agreements(guest_user_id)
  WHERE guest_user_id IS NOT NULL AND state IN ('draft','pending','active');
CREATE TABLE public.access_foundation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  entity_kind text NOT NULL CHECK (entity_kind IN ('corporate','guest')),
  entity_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  request jsonb NOT NULL,
  result jsonb NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX access_foundation_entity_history
  ON public.access_foundation_events(entity_kind,entity_id,occurred_at DESC,id DESC);

-- Explicitly clear grants inherited from Supabase defaults, including service_role.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'corporate_contracts','corporate_contract_revisions','corporate_seats',
    'corporate_wallets','individual_guest_agreements','access_foundation_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',table_name);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role',table_name);
  END LOOP;
END $$;

CREATE FUNCTION public.assert_access_foundation_admin(p_actor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public AS $$
DECLARE permission_name text;
BEGIN
  IF p_actor_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_actor_id) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id=p_actor_id AND is_admin) THEN RETURN; END IF;
  FOREACH permission_name IN ARRAY ARRAY['admin.crm_companies','finance.manage'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.admin_user_roles a
      JOIN public.admin_role_permissions p ON p.role_id=a.role_id
      WHERE a.user_id=p_actor_id AND p.permission_key=permission_name
    ) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.assert_access_foundation_admin(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.access_foundation_plan_snapshot(p_plan_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public AS $$
DECLARE snapshot jsonb;
BEGIN
  IF p_plan_id IS NULL OR p_plan_id NOT IN ('basico','professional','empresa','executivo') THEN
    RAISE EXCEPTION 'Unsupported plan' USING ERRCODE='22023';
  END IF;
  SELECT jsonb_build_object('id',p.id,'name',p.name,'features',to_jsonb(p.features),
    'ai_search_credits',p.ai_search_credits,'reveal_credits',p.reveal_credits,
    'delivery_strategy',p.delivery_strategy)
  INTO snapshot FROM public.plans p WHERE p.id=p_plan_id AND p.is_active AND p.price_cents>0;
  IF snapshot IS NULL OR jsonb_typeof(snapshot->'features') <> 'array'
    OR jsonb_typeof(snapshot->'name') <> 'string'
    OR jsonb_typeof(snapshot->'delivery_strategy') <> 'string'
    OR jsonb_typeof(snapshot->'ai_search_credits') <> 'number'
    OR jsonb_typeof(snapshot->'reveal_credits') <> 'number'
    OR (snapshot->>'ai_search_credits')::numeric NOT BETWEEN 0 AND 2147483647
    OR (snapshot->>'reveal_credits')::numeric NOT BETWEEN 0 AND 2147483647
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(snapshot->'features') f WHERE jsonb_typeof(f) <> 'string')
  THEN RAISE EXCEPTION 'Plan catalog unavailable or invalid' USING ERRCODE='22023'; END IF;
  RETURN snapshot;
END $$;
REVOKE ALL ON FUNCTION public.access_foundation_plan_snapshot(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.manage_corporate_draft(
  p_actor_id uuid,p_request_id uuid,p_action text,p_contract_id uuid,
  p_expected_version integer,p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public AS $$
DECLARE
  existing public.access_foundation_events%ROWTYPE;
  contract_row public.corporate_contracts%ROWTYPE;
  old_revision public.corporate_contract_revisions%ROWTYPE;
  request_data jsonb;
  result_data jsonb;
  terms_data jsonb;
  snapshot jsonb;
  contract_id_value uuid;
  next_version integer;
  seats_count integer;
  seat_value integer;
  target_user uuid;
  gross_value bigint;
  total_value bigint;
  item text;
  allowed_terms text[] := ARRAY['company_name','financial_contact_name','financial_contact_email',
    'plan_id','seat_count','unit_price_cents','discount_bps','billing_interval',
    'starts_at','ends_at','commercial_terms'];
BEGIN
  PERFORM public.assert_access_foundation_admin(p_actor_id);
  IF p_request_id IS NULL OR p_action IS NULL OR p_action NOT IN ('create','revise','assign','release')
    OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN
    RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
  END IF;
  request_data := jsonb_build_object('action',p_action,'contract_id',p_contract_id,
    'expected_version',p_expected_version,'payload',p_payload);
  PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
  SELECT * INTO existing FROM public.access_foundation_events WHERE request_id=p_request_id;
  IF FOUND THEN
    IF existing.actor_id<>p_actor_id OR existing.entity_kind<>'corporate'
      OR existing.request<>request_data THEN
      RAISE EXCEPTION 'Idempotency key conflict' USING ERRCODE='23505';
    END IF;
    RETURN existing.result || jsonb_build_object('replayed',true);
  END IF;
  IF p_action='create' THEN
    IF p_contract_id IS NOT NULL OR p_expected_version IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid create' USING ERRCODE='22023';
    END IF;
    contract_id_value := gen_random_uuid();
    next_version := 1;
    terms_data := p_payload;
  ELSE
    SELECT * INTO contract_row FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
    IF contract_row.state<>'draft' THEN
      RAISE EXCEPTION 'Draft operations only' USING ERRCODE='40001';
    END IF;
    IF p_expected_version IS NULL OR p_expected_version<>contract_row.current_version
      OR p_expected_version>=2000000000 THEN
      RAISE EXCEPTION 'Version conflict' USING ERRCODE='40001';
    END IF;
    contract_id_value := p_contract_id;
    next_version := contract_row.current_version+1;
    SELECT * INTO STRICT old_revision FROM public.corporate_contract_revisions
      WHERE contract_id=p_contract_id AND version=contract_row.current_version;
    terms_data := CASE WHEN p_action='revise' THEN p_payload ELSE old_revision.terms END;
    snapshot := old_revision.plan_snapshot;
  END IF;
  IF p_action IN ('create','revise') THEN
    IF NOT terms_data ?& allowed_terms OR terms_data-allowed_terms<>'{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid terms' USING ERRCODE='22023';
    END IF;
    FOREACH item IN ARRAY ARRAY['company_name','financial_contact_name','financial_contact_email',
      'plan_id','billing_interval','starts_at','ends_at','commercial_terms'] LOOP
      IF jsonb_typeof(terms_data->item)<>'string' THEN
        RAISE EXCEPTION 'Invalid terms type' USING ERRCODE='22023';
      END IF;
    END LOOP;
    FOREACH item IN ARRAY ARRAY['seat_count','unit_price_cents','discount_bps'] LOOP
      IF jsonb_typeof(terms_data->item)<>'number' OR (terms_data->>item)!~'^[0-9]+$' THEN
        RAISE EXCEPTION 'Invalid quantity' USING ERRCODE='22023';
      END IF;
    END LOOP;
    IF length(btrim(terms_data->>'company_name')) NOT BETWEEN 2 AND 200
      OR length(btrim(terms_data->>'financial_contact_name')) NOT BETWEEN 2 AND 200
      OR length(terms_data->>'financial_contact_email')>320
      OR (terms_data->>'financial_contact_email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      OR (terms_data->>'seat_count')::numeric NOT BETWEEN 1 AND 1000
      OR (terms_data->>'unit_price_cents')::numeric NOT BETWEEN 0 AND 100000000
      OR (terms_data->>'discount_bps')::numeric NOT BETWEEN 0 AND 10000
      OR (terms_data->>'billing_interval') NOT IN ('month','year')
      OR (terms_data->>'ends_at')::timestamptz <= (terms_data->>'starts_at')::timestamptz
      OR length(terms_data->>'commercial_terms')>2000 THEN
      RAISE EXCEPTION 'Invalid terms range' USING ERRCODE='22023';
    END IF;
    IF p_action='create' OR old_revision.plan_snapshot->>'id'<>terms_data->>'plan_id' THEN
      snapshot := public.access_foundation_plan_snapshot(terms_data->>'plan_id');
    END IF;
    seats_count := (terms_data->>'seat_count')::integer;
    IF p_action='revise' AND EXISTS (
      SELECT 1 FROM public.corporate_seats WHERE contract_id=p_contract_id
        AND assigned_user_id IS NOT NULL
        AND (seat_number>seats_count OR snapshot->>'id'<>old_revision.plan_snapshot->>'id')
    ) THEN RAISE EXCEPTION 'Release assignments before changing plan or removing seats' USING ERRCODE='40001'; END IF;
  ELSE
    IF NOT p_payload ? 'seat_number'
      OR jsonb_typeof(p_payload->'seat_number')<>'number'
      OR (p_payload->>'seat_number')!~'^[0-9]+$'
      OR (p_payload->>'seat_number')::numeric NOT BETWEEN 1 AND 1000 THEN
      RAISE EXCEPTION 'Invalid seat' USING ERRCODE='22023';
    END IF;
    seat_value := (p_payload->>'seat_number')::integer;
    IF NOT EXISTS (SELECT 1 FROM public.corporate_seats WHERE contract_id=p_contract_id AND seat_number=seat_value) THEN
      RAISE EXCEPTION 'Seat not found' USING ERRCODE='P0002';
    END IF;
    IF p_action='assign' THEN
      IF p_payload-ARRAY['seat_number','user_id']<>'{}'::jsonb
        OR jsonb_typeof(p_payload->'user_id') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Invalid assignment' USING ERRCODE='22023';
      END IF;
      target_user := (p_payload->>'user_id')::uuid;
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=target_user) THEN
        RAISE EXCEPTION 'User not found' USING ERRCODE='P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.corporate_seats WHERE contract_id=p_contract_id
        AND seat_number=seat_value AND assigned_user_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Seat occupied' USING ERRCODE='23505';
      END IF;
      UPDATE public.corporate_seats SET assigned_user_id=target_user,updated_at=clock_timestamp()
        WHERE contract_id=p_contract_id AND seat_number=seat_value;
    ELSE
      IF p_payload-ARRAY['seat_number']<>'{}'::jsonb THEN
        RAISE EXCEPTION 'Invalid release' USING ERRCODE='22023';
      END IF;
      UPDATE public.corporate_seats SET assigned_user_id=NULL,updated_at=clock_timestamp()
        WHERE contract_id=p_contract_id AND seat_number=seat_value;
    END IF;
  END IF;
  gross_value := (terms_data->>'seat_count')::bigint*(terms_data->>'unit_price_cents')::bigint;
  total_value := floor((gross_value*(10000-(terms_data->>'discount_bps')::bigint)+5000)::numeric/10000);
  IF p_action='create' THEN
    INSERT INTO public.corporate_contracts(id,created_by) VALUES(contract_id_value,p_actor_id);
  ELSE
    UPDATE public.corporate_contracts SET current_version=next_version,updated_at=clock_timestamp()
      WHERE id=contract_id_value;
  END IF;
  INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
    VALUES(contract_id_value,next_version,terms_data,snapshot,gross_value,total_value,p_actor_id);
  IF p_action IN ('create','revise') THEN
    DELETE FROM public.corporate_seats WHERE contract_id=contract_id_value AND seat_number>seats_count;
    INSERT INTO public.corporate_seats(contract_id,seat_number)
      SELECT contract_id_value,n FROM generate_series(1,seats_count) n ON CONFLICT DO NOTHING;
    INSERT INTO public.corporate_wallets(contract_id,seat_number,credit_kind,quota)
      SELECT contract_id_value,s.seat_number,k.kind,
        CASE k.kind WHEN 'ai' THEN (snapshot->>'ai_search_credits')::integer
          ELSE (snapshot->>'reveal_credits')::integer END
      FROM public.corporate_seats s CROSS JOIN (VALUES('ai'),('reveal')) k(kind)
      WHERE s.contract_id=contract_id_value
      ON CONFLICT(contract_id,seat_number,credit_kind) DO UPDATE SET quota=EXCLUDED.quota;
  END IF;
  result_data := jsonb_build_object('id',contract_id_value,'version',next_version,'state','draft','replayed',false);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'corporate',contract_id_value,p_actor_id,p_action,next_version,request_data,result_data);
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.manage_corporate_draft(uuid,uuid,text,uuid,integer,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_draft(uuid,uuid,text,uuid,integer,jsonb) TO service_role;

CREATE FUNCTION public.create_individual_guest_draft(p_actor_id uuid,p_request_id uuid,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public AS $$
DECLARE
  existing public.access_foundation_events%ROWTYPE;
  owner_value uuid;
  guest_value uuid;
  agreement_id uuid := gen_random_uuid();
  result_data jsonb;
  snapshot jsonb;
BEGIN
  PERFORM public.assert_access_foundation_admin(p_actor_id);
  IF p_request_id IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
    OR NOT p_payload ?& ARRAY['owner_user_id','eligibility_source','source_reference']
    OR p_payload-ARRAY['owner_user_id','guest_user_id','eligibility_source','source_reference']<>'{}'::jsonb
    OR jsonb_typeof(p_payload->'owner_user_id') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_payload->'eligibility_source') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_payload->'source_reference') IS DISTINCT FROM 'string'
    OR p_payload->>'eligibility_source' NOT IN ('new_individual','courtesy_explicit')
    OR length(btrim(p_payload->>'source_reference')) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Invalid guest draft' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
  SELECT * INTO existing FROM public.access_foundation_events WHERE request_id=p_request_id;
  IF FOUND THEN
    IF existing.actor_id<>p_actor_id OR existing.entity_kind<>'guest' OR existing.request<>p_payload THEN
      RAISE EXCEPTION 'Idempotency key conflict' USING ERRCODE='23505';
    END IF;
    RETURN existing.result || jsonb_build_object('replayed',true);
  END IF;
  owner_value := (p_payload->>'owner_user_id')::uuid;
  guest_value := (p_payload->>'guest_user_id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=owner_value)
    OR (guest_value IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=guest_value))
    OR owner_value=guest_value THEN
    RAISE EXCEPTION 'Invalid users' USING ERRCODE='22023';
  END IF;
  snapshot := public.access_foundation_plan_snapshot('executivo');
  -- An administrator records intent only. Phase 3 must verify source, provider,
  -- new-offer eligibility and manual release before invitation or access.
  INSERT INTO public.individual_guest_agreements(id,owner_user_id,guest_user_id,eligibility_source,
    source_reference,plan_snapshot,created_by)
    VALUES(agreement_id,owner_value,guest_value,p_payload->>'eligibility_source',
      p_payload->>'source_reference',snapshot,p_actor_id);
  result_data := jsonb_build_object('id',agreement_id,'version',1,'state','draft','replayed',false);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'guest',agreement_id,p_actor_id,'prepare',1,p_payload,result_data);
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.create_individual_guest_draft(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_individual_guest_draft(uuid,uuid,jsonb) TO service_role;
