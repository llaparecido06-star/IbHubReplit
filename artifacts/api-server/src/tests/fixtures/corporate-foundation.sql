-- All accounts and organizations below are synthetic fixtures.
CREATE TABLE public.fixture_contracts(label text PRIMARY KEY,id uuid);
CREATE FUNCTION public.fixture_terms(plan_id text DEFAULT 'empresa',quantity integer DEFAULT 6)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('company_name','Fixture company','financial_contact_name','Fixture contact',
 'financial_contact_email','fixture@example.invalid','plan_id',plan_id,'seat_count',quantity,
 'unit_price_cents',37499,'discount_bps',1000,'billing_interval','month',
 'starts_at','2026-11-01T00:00:00Z','ends_at','2027-11-01T00:00:00Z','commercial_terms','Fixture only')
$$;
DO $$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; c uuid; r jsonb; repeated jsonb;
  k uuid:=gen_random_uuid(); old_count integer; p text; tbl text; rpc text;
BEGIN
 -- Four supported plans, individual wallets initially zero, exact money.
 FOREACH p IN ARRAY ARRAY['basico','professional','empresa','executivo'] LOOP
   r:=public.manage_corporate_draft(a,gen_random_uuid(),'create',NULL,NULL,public.fixture_terms(p));
   c:=(r->>'id')::uuid;
   IF (SELECT count(*) FROM public.corporate_seats WHERE contract_id=c)<>6
     OR (SELECT count(*) FROM public.corporate_wallets WHERE contract_id=c)<>12
     OR EXISTS(SELECT 1 FROM public.corporate_wallets WHERE contract_id=c
       AND (remaining<>0 OR cycle_start IS NOT NULL OR expires_at IS NOT NULL))
     OR (SELECT total_cents FROM public.corporate_contract_revisions WHERE contract_id=c)<>202495
     OR (SELECT plan_snapshot->>'id' FROM public.corporate_contract_revisions WHERE contract_id=c)<>p THEN
     RAISE EXCEPTION 'Plan/price/wallet draft mismatch'; END IF;
 END LOOP;
 r:=public.manage_corporate_draft(a,k,'create',NULL,NULL,public.fixture_terms());
 c:=(r->>'id')::uuid;
 INSERT INTO public.fixture_contracts VALUES('main',c);
 repeated:=public.manage_corporate_draft(a,k,'create',NULL,NULL,public.fixture_terms());
 IF repeated->>'id'<>r->>'id' OR repeated->>'replayed'<>'true' THEN RAISE EXCEPTION 'Create replay mismatch'; END IF;
 BEGIN
   PERFORM public.manage_corporate_draft(a,k,'create',NULL,NULL,public.fixture_terms('basico'));
   RAISE EXCEPTION 'Expected request conflict';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'activate',c,1,'{}');
   RAISE EXCEPTION 'Unexpected activation';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'create',NULL,NULL,public.fixture_terms()||'{"state":"active"}');
   RAISE EXCEPTION 'Unexpected injected state';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'create',NULL,NULL,public.fixture_terms()||'{"discount_bps":10001}');
   RAISE EXCEPTION 'Expected range failure';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Catalog changes do not rewrite the accepted draft's snapshot.
 UPDATE public.plans SET ai_search_credits=999,features=ARRAY['fixture:changed'] WHERE id='empresa';
 r:=public.manage_corporate_draft(a,gen_random_uuid(),'revise',c,1,public.fixture_terms());
 IF (SELECT plan_snapshot->>'ai_search_credits' FROM public.corporate_contract_revisions WHERE contract_id=c AND version=2)<>'75'
   OR EXISTS(SELECT 1 FROM public.corporate_wallets WHERE contract_id=c AND credit_kind='ai' AND quota<>75) THEN
   RAISE EXCEPTION 'Snapshot drift'; END IF;
 UPDATE public.plans SET ai_search_credits=75,features=ARRAY['mercado:ano','mercado:trimestre'] WHERE id='empresa';
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'revise',c,1,public.fixture_terms());
   RAISE EXCEPTION 'Expected version conflict';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 k:=gen_random_uuid();
 r:=public.manage_corporate_draft(a,k,'assign',c,2,
   '{"seat_number":6,"user_id":"00000000-0000-4000-8000-000000000002"}');
 repeated:=public.manage_corporate_draft(a,k,'assign',c,2,
   '{"seat_number":6,"user_id":"00000000-0000-4000-8000-000000000002"}');
 IF repeated->>'version'<>'3' OR repeated->>'replayed'<>'true' THEN RAISE EXCEPTION 'Assignment replay mismatch'; END IF;
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'revise',c,3,public.fixture_terms('empresa',5));
   RAISE EXCEPTION 'Unexpected occupied seat removal';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'revise',c,3,public.fixture_terms('basico',6));
   RAISE EXCEPTION 'Unexpected assigned plan change';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
   PERFORM public.manage_corporate_draft(a,gen_random_uuid(),'assign',c,3,
    '{"seat_number":1,"user_id":"00000000-0000-4000-8000-000000000002"}');
   RAISE EXCEPTION 'Duplicate beneficiary';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 r:=public.manage_corporate_draft(a,gen_random_uuid(),'release',c,3,'{"seat_number":6}');
 r:=public.manage_corporate_draft(a,gen_random_uuid(),'revise',c,4,public.fixture_terms('basico',2));
 IF (SELECT count(*) FROM public.corporate_seats WHERE contract_id=c)<>2
   OR (SELECT count(*) FROM public.corporate_wallets WHERE contract_id=c)<>4
   OR EXISTS(SELECT 1 FROM public.corporate_wallets WHERE contract_id=c AND credit_kind='ai' AND quota<>10)
   OR (SELECT count(*) FROM public.corporate_contract_revisions WHERE contract_id=c)<>5 THEN
   RAISE EXCEPTION 'Revision/seat resize failed'; END IF;
 -- Deny delegated or ordinary users unless both named permissions are assigned.
 BEGIN
   PERFORM public.manage_corporate_draft('00000000-0000-4000-8000-000000000003',gen_random_uuid(),'create',NULL,NULL,public.fixture_terms());
   RAISE EXCEPTION 'Unexpected permission bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.admin_user_roles VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000099');
 INSERT INTO public.admin_role_permissions VALUES('00000000-0000-4000-8000-000000000099','admin.crm_companies');
 BEGIN
   PERFORM public.manage_corporate_draft('00000000-0000-4000-8000-000000000003',gen_random_uuid(),'create',NULL,NULL,public.fixture_terms());
   RAISE EXCEPTION 'Unexpected finance permission bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.admin_role_permissions VALUES('00000000-0000-4000-8000-000000000099','finance.manage');
 PERFORM public.manage_corporate_draft('00000000-0000-4000-8000-000000000003',gen_random_uuid(),'create',NULL,NULL,public.fixture_terms());
 -- Guest drafts explicitly UNVERIFIED, no credits or invitations generated.
 k:=gen_random_uuid();
 r:=public.create_individual_guest_draft(a,k,
  '{"owner_user_id":"00000000-0000-4000-8000-000000000004","guest_user_id":"00000000-0000-4000-8000-000000000005","eligibility_source":"courtesy_explicit","source_reference":"fixture-authorized-intent"}');
 repeated:=public.create_individual_guest_draft(a,k,
  '{"owner_user_id":"00000000-0000-4000-8000-000000000004","guest_user_id":"00000000-0000-4000-8000-000000000005","eligibility_source":"courtesy_explicit","source_reference":"fixture-authorized-intent"}');
 IF repeated->>'replayed'<>'true' OR repeated->>'id'<>r->>'id'
   OR EXISTS(SELECT 1 FROM public.individual_guest_agreements WHERE eligibility_verified OR state<>'draft') THEN
   RAISE EXCEPTION 'Guest draft granted or duplicate'; END IF;
 BEGIN
   PERFORM public.create_individual_guest_draft(a,gen_random_uuid(),
    '{"owner_user_id":"00000000-0000-4000-8000-000000000004","eligibility_source":"new_individual","source_reference":"fixture"}');
   RAISE EXCEPTION 'Second guest agreement permitted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
   PERFORM public.create_individual_guest_draft(a,gen_random_uuid(),
    '{"owner_user_id":"00000000-0000-4000-8000-000000000006","guest_user_id":"00000000-0000-4000-8000-000000000006","eligibility_source":"new_individual","source_reference":"fixture"}');
   RAISE EXCEPTION 'Self invitation permitted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Schema isolation: no direct service writes, no public/client grants.
 FOREACH tbl IN ARRAY ARRAY['corporate_contracts','corporate_contract_revisions','corporate_seats',
  'corporate_wallets','individual_guest_agreements','access_foundation_events'] LOOP
   IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('public.'||tbl)::regclass)
     OR has_table_privilege('anon','public.'||tbl,'SELECT')
     OR has_table_privilege('authenticated','public.'||tbl,'SELECT')
     OR has_table_privilege('service_role','public.'||tbl,'INSERT')
     OR has_table_privilege('service_role','public.'||tbl,'UPDATE')
     OR has_table_privilege('service_role','public.'||tbl,'DELETE') THEN
     RAISE EXCEPTION 'Table isolation failure'; END IF;
 END LOOP;
 FOREACH rpc IN ARRAY ARRAY['manage_corporate_draft(uuid,uuid,text,uuid,integer,jsonb)',
   'create_individual_guest_draft(uuid,uuid,jsonb)'] LOOP
   IF has_function_privilege('anon','public.'||rpc,'EXECUTE')
     OR has_function_privilege('authenticated','public.'||rpc,'EXECUTE')
     OR NOT has_function_privilege('service_role','public.'||rpc,'EXECUTE') THEN
     RAISE EXCEPTION 'RPC isolation failure'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE plan<>'legacy-paid' OR credits<>17 OR extras<>9)
   OR EXISTS(SELECT 1 FROM public.corporate_contracts WHERE state<>'draft')
   OR EXISTS(SELECT 1 FROM public.corporate_wallets WHERE remaining<>0) THEN
   RAISE EXCEPTION 'Legacy data or financial state changed'; END IF;
END $$;

-- Audit failure must roll back contract/version, seat and wallet changes.
CREATE FUNCTION public.fixture_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN RAISE EXCEPTION 'fixture audit failure'; END $$;
CREATE TRIGGER fixture_fail_audit BEFORE INSERT ON public.access_foundation_events
 FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_audit();
DO $$
DECLARE c uuid:=(SELECT id FROM public.fixture_contracts WHERE label='main');
DECLARE before_count integer:=(SELECT count(*) FROM public.corporate_contracts);
BEGIN
 BEGIN
  PERFORM public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',gen_random_uuid(),'create',NULL,NULL,public.fixture_terms());
  RAISE EXCEPTION 'Expected create audit failure';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'fixture audit failure' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',gen_random_uuid(),'assign',c,5,
    '{"seat_number":1,"user_id":"00000000-0000-4000-8000-000000000002"}');
  RAISE EXCEPTION 'Expected assignment audit failure';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'fixture audit failure' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.corporate_contracts)<>before_count
  OR (SELECT current_version FROM public.corporate_contracts WHERE id=c)<>5
  OR EXISTS(SELECT 1 FROM public.corporate_seats WHERE contract_id=c AND assigned_user_id IS NOT NULL) THEN
  RAISE EXCEPTION 'Audit failure left changes'; END IF;
END $$;
DROP TRIGGER fixture_fail_audit ON public.access_foundation_events;
INSERT INTO public.fixture_contracts
 SELECT 'race-a',(public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',
  gen_random_uuid(),'create',NULL,NULL,public.fixture_terms('basico',1))->>'id')::uuid;
INSERT INTO public.fixture_contracts
 SELECT 'race-b',(public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',
  gen_random_uuid(),'create',NULL,NULL,public.fixture_terms('basico',1))->>'id')::uuid;
-- Ensure server role can only enter through the authorized RPC.
SET ROLE service_role;
SELECT public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000800','release',(SELECT id FROM public.corporate_contracts ORDER BY created_at LIMIT 1),1,'{"seat_number":1}') IS NOT NULL;
RESET ROLE;
