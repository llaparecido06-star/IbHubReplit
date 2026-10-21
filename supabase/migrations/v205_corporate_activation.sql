-- DB-first. Only explicit authenticated CRM action activates NEW contracts.
-- No backfill, profile changes, provider calls, legacy migration or real debit.
CREATE TABLE public.corporate_revealed_records (
  wallet_id uuid NOT NULL REFERENCES public.corporate_wallets(id),
  record_type text NOT NULL,
  record_key text NOT NULL,
  revealed_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(wallet_id,record_type,record_key)
);
ALTER TABLE public.corporate_revealed_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.corporate_revealed_records FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.corporate_revealed_records TO service_role;
ALTER TABLE public.ai_credit_usage_log ADD COLUMN corporate_wallet_id uuid REFERENCES public.corporate_wallets(id);
CREATE INDEX ON public.ai_credit_usage_log(corporate_wallet_id,created_at);

-- Monthly credits are independent of the commercial billing interval.
-- Anchor every month to the original day (31 Jan -> 28 Feb -> 31 Mar).
CREATE FUNCTION public.corporate_cycle_window(p_start timestamptz,p_end timestamptz,p_at timestamptz)
RETURNS TABLE(cycle_start timestamptz,expires_at timestamptz)
LANGUAGE sql IMMUTABLE SET timezone='UTC' AS $$
  SELECT s,least(p_end,p_start+make_interval(months=>n+1))
  FROM generate_series(0,greatest(0,
    (extract(year FROM age(p_at,p_start))*12+extract(month FROM age(p_at,p_start)))::integer+1)) n
  CROSS JOIN LATERAL (SELECT p_start+make_interval(months=>n) s) a
  WHERE s<=p_at AND s<p_end ORDER BY s DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.corporate_cycle_window(timestamptz,timestamptz,timestamptz)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.read_corporate_access(p_actor_id uuid,p_contract_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET timezone='UTC' AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
  seat integer; cs timestamptz; ce timestamptz; result_data jsonb;
BEGIN
  SELECT x.* INTO c FROM public.corporate_contracts x
    JOIN public.corporate_seats s ON s.contract_id=x.id AND s.assigned_user_id=p_actor_id
    WHERE (p_contract_id IS NULL OR x.id=p_contract_id) AND x.state='active'
    ORDER BY x.id LIMIT 1 FOR UPDATE OF x;
  IF NOT FOUND THEN
    IF p_contract_id IS NOT NULL THEN RAISE EXCEPTION 'Corporate wallet unavailable' USING ERRCODE='42501'; END IF;
    RETURN NULL;
  END IF;
  SELECT * INTO STRICT r FROM public.corporate_contract_revisions
    WHERE contract_id=c.id AND version=c.current_version;
  IF (r.terms->>'starts_at')::timestamptz>clock_timestamp()
    OR (r.terms->>'ends_at')::timestamptz<=clock_timestamp() THEN
    IF p_contract_id IS NOT NULL THEN RAISE EXCEPTION 'Corporate wallet expired' USING ERRCODE='42501'; END IF;
    RETURN NULL;
  END IF;
  SELECT seat_number INTO STRICT seat FROM public.corporate_seats
    WHERE contract_id=c.id AND assigned_user_id=p_actor_id;
  SELECT w.cycle_start,w.expires_at INTO STRICT cs,ce FROM public.corporate_cycle_window(
    (r.terms->>'starts_at')::timestamptz,(r.terms->>'ends_at')::timestamptz,clock_timestamp()) w;
  -- Sync every license, including vacant ones. Never accumulate skipped months.
  UPDATE public.corporate_wallets SET remaining=quota,cycle_start=cs,expires_at=ce
    WHERE contract_id=c.id AND cycle_start IS DISTINCT FROM cs;
  SELECT jsonb_build_object('contract_id',c.id,'company_name',r.terms->>'company_name',
    'plan_id',r.plan_snapshot->>'id','plan_name',r.plan_snapshot->>'name',
    'features',r.plan_snapshot->'features','seat_number',seat,'cycle_start',cs,'expires_at',ce,
    'ai',jsonb_build_object('id',a.id,'credits_remaining',a.remaining,'credits_total',a.quota),
    'reveal',jsonb_build_object('id',v.id,'credits_remaining',v.remaining,'credits_total',v.quota))
    INTO result_data FROM public.corporate_wallets a JOIN public.corporate_wallets v
      ON v.contract_id=a.contract_id AND v.seat_number=a.seat_number AND v.credit_kind='reveal'
    WHERE a.contract_id=c.id AND a.seat_number=seat AND a.credit_kind='ai';
  IF result_data IS NULL THEN RAISE EXCEPTION 'Corporate wallets missing'; END IF;
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.read_corporate_access(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_corporate_access(uuid,uuid) TO service_role;

CREATE FUNCTION public.activate_corporate_contract(p_actor_id uuid,p_request_id uuid,
  p_contract_id uuid,p_expected_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET timezone='UTC' AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
  previous public.access_foundation_events%ROWTYPE; request_data jsonb; result_data jsonb;
  cs timestamptz; ce timestamptz;
BEGIN
  PERFORM public.assert_access_foundation_admin(p_actor_id);
  IF p_request_id IS NULL OR p_contract_id IS NULL OR p_expected_version IS NULL THEN
    RAISE EXCEPTION 'Invalid activation' USING ERRCODE='22023';
  END IF;
  request_data:=jsonb_build_object('actor',p_actor_id,'action','corporate_activate',
    'contract_id',p_contract_id,'expected_version',p_expected_version);
  PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
  SELECT * INTO previous FROM public.access_foundation_events WHERE request_id=p_request_id;
  IF FOUND THEN
    IF previous.request IS DISTINCT FROM request_data THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='23505'; END IF;
    RETURN previous.result||'{"replayed":true}'::jsonb;
  END IF;
  SELECT * INTO c FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
  IF c.state<>'draft' OR c.current_version<>p_expected_version OR c.current_version>=2000000000 THEN
    RAISE EXCEPTION 'Version conflict' USING ERRCODE='40001';
  END IF;
  SELECT * INTO STRICT r FROM public.corporate_contract_revisions
    WHERE contract_id=c.id AND version=c.current_version;
  IF (r.terms->>'starts_at')::timestamptz>clock_timestamp()
    OR (r.terms->>'ends_at')::timestamptz<=clock_timestamp()
    OR r.terms->>'plan_id' IS DISTINCT FROM r.plan_snapshot->>'id'
    OR (SELECT count(*) FROM public.corporate_seats WHERE contract_id=c.id)<>(r.terms->>'seat_count')::integer
    OR (SELECT count(*) FROM public.corporate_wallets WHERE contract_id=c.id)<>2*(r.terms->>'seat_count')::integer
    OR EXISTS(SELECT 1 FROM public.corporate_wallets WHERE contract_id=c.id AND (remaining<>0 OR cycle_start IS NOT NULL))
  THEN RAISE EXCEPTION 'Contract not ready for activation' USING ERRCODE='40001'; END IF;
  SELECT w.cycle_start,w.expires_at INTO STRICT cs,ce FROM public.corporate_cycle_window(
    (r.terms->>'starts_at')::timestamptz,(r.terms->>'ends_at')::timestamptz,clock_timestamp()) w;
  UPDATE public.corporate_wallets SET remaining=quota,cycle_start=cs,expires_at=ce WHERE contract_id=c.id;
  UPDATE public.corporate_contracts SET state='active',current_version=current_version+1,updated_at=clock_timestamp()
    WHERE id=c.id;
  INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
    VALUES(c.id,c.current_version+1,r.terms,r.plan_snapshot,r.gross_cents,r.total_cents,p_actor_id);
  result_data:=jsonb_build_object('id',c.id,'version',c.current_version+1,'state','active','replayed',false);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'corporate',c.id,p_actor_id,'corporate_activate',c.current_version+1,request_data,result_data);
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.activate_corporate_contract(uuid,uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.activate_corporate_contract(uuid,uuid,uuid,integer) TO service_role;

CREATE FUNCTION public.corporate_wallet_owner(p_actor_id uuid,p_contract_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF p_contract_id IS NULL THEN RAISE EXCEPTION 'Corporate wallet required' USING ERRCODE='42501'; END IF;
  PERFORM public.read_corporate_access(p_actor_id,p_contract_id);
  RETURN p_actor_id;
END $$;
REVOKE ALL ON FUNCTION public.corporate_wallet_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.consume_corporate_credit(p_actor_id uuid,p_contract_id uuid,p_kind text,
  p_record_type text DEFAULT NULL,p_record_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE m jsonb; w public.corporate_wallets%ROWTYPE; seen boolean:=false;
BEGIN
  IF p_kind NOT IN ('ai','reveal') OR p_kind IS NULL THEN RAISE EXCEPTION 'Invalid credit kind' USING ERRCODE='22023'; END IF;
  m:=public.read_corporate_access(p_actor_id,p_contract_id);
  SELECT * INTO STRICT w FROM public.corporate_wallets
    WHERE contract_id=p_contract_id AND seat_number=(m->>'seat_number')::integer AND credit_kind=p_kind FOR UPDATE;
  IF p_kind='reveal' AND p_record_type IS NOT NULL AND p_record_key IS NOT NULL THEN
    IF length(p_record_type)>100 OR length(p_record_key)>1000 OR btrim(p_record_key)='' THEN
      RAISE EXCEPTION 'Invalid reveal key' USING ERRCODE='22023';
    END IF;
    SELECT EXISTS(SELECT 1 FROM public.corporate_revealed_records WHERE wallet_id=w.id
      AND record_type=p_record_type AND record_key=p_record_key) INTO seen;
  ELSIF p_kind='reveal' THEN
    RETURN jsonb_build_object('ok',true,'credits_remaining',w.remaining,'credits_total',w.quota,'period_start',w.cycle_start);
  END IF;
  IF NOT seen THEN
    IF w.remaining<=0 THEN RETURN jsonb_build_object('ok',false,'credits_remaining',0,'credits_total',w.quota); END IF;
    UPDATE public.corporate_wallets SET remaining=remaining-1 WHERE id=w.id;
    INSERT INTO public.ai_credit_usage_log(user_id,credit_type,credits_used,corporate_wallet_id,wallet_owner_id)
      VALUES(p_actor_id,CASE WHEN p_kind='ai' THEN 'ai_search' ELSE 'bi_reveal' END,1,w.id,p_actor_id);
    IF p_kind='reveal' THEN
      INSERT INTO public.corporate_revealed_records(wallet_id,record_type,record_key,revealed_by)
        VALUES(w.id,p_record_type,p_record_key,p_actor_id);
    END IF;
  END IF;
  RETURN jsonb_build_object('ok',true,'already_revealed',seen,'credits_remaining',w.remaining-CASE WHEN seen THEN 0 ELSE 1 END,
    'credits_total',w.quota);
END $$;
REVOKE ALL ON FUNCTION public.consume_corporate_credit(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.consume_corporate_credit(uuid,uuid,text,text,text) TO service_role;

-- Copy the PUBLISHED financial validator, never replace it or weaken its checks.
-- Adapt only the storage of the wallet; fail closed if the published body drifted.
DO $migration$
DECLARE body text; old_name text; new_name text; anchor text; replacement text; before_body text;
BEGIN
  body:=pg_get_functiondef('public.commit_market_ai_paid_turn_v5_unlocked(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure);
  body:=replace(body,'FUNCTION public.commit_market_ai_paid_turn_v5_unlocked(',
    'FUNCTION public.commit_market_ai_corporate_core(');
  body:=replace(body,'public.resolve_company_ai_wallet(p_actor_id,p_company_id)',
    'public.corporate_wallet_owner(p_actor_id,p_company_id)');
  anchor:='SELECT credits_remaining,credits_total INTO v_remaining,v_total FROM public.ai_search_credits WHERE user_id=v_owner;';
  IF strpos(body,anchor)=0 THEN RAISE EXCEPTION 'Published replay balance contract changed'; END IF;
  body:=replace(body,anchor,$r$SELECT remaining,quota INTO v_remaining,v_total FROM public.corporate_wallets
    WHERE contract_id=p_company_id AND credit_kind='ai'
      AND seat_number=(SELECT seat_number FROM public.corporate_seats WHERE contract_id=p_company_id AND assigned_user_id=p_actor_id);$r$);
  before_body:=body;
  body:=regexp_replace(body,
    'PERFORM public.sync_paid_plan_ai_credits\(v_owner\);.*?SELECT NOT EXISTS',
    $r$UPDATE public.corporate_wallets SET remaining=remaining-1
      WHERE contract_id=p_company_id AND credit_kind='ai' AND remaining>0
        AND seat_number=(SELECT seat_number FROM public.corporate_seats WHERE contract_id=p_company_id AND assigned_user_id=p_actor_id)
      RETURNING remaining,quota INTO v_remaining,v_total;
    IF v_remaining IS NULL THEN RETURN jsonb_build_object('charged',false,'credits_remaining',0,'credits_total',
      coalesce((SELECT quota FROM public.corporate_wallets WHERE contract_id=p_company_id AND credit_kind='ai'
        AND seat_number=(SELECT seat_number FROM public.corporate_seats WHERE contract_id=p_company_id AND assigned_user_id=p_actor_id)),0));
    END IF;
    SELECT NOT EXISTS$r$,'s');
  IF body=before_body OR body~'public.ai_search_credits|public.ai_ia_credits|public.sync_paid_plan_ai_credits'
    OR strpos(body,'public.corporate_wallet_owner(p_actor_id,p_company_id)')=0 THEN
    RAISE EXCEPTION 'Published debit contract changed';
  END IF;
  EXECUTE body;
  body:=pg_get_functiondef('public.commit_market_ai_paid_turn_v6(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure);
  IF strpos(body,'public.commit_market_ai_paid_turn_v5(')=0 THEN RAISE EXCEPTION 'Published linked commit changed'; END IF;
  body:=replace(replace(body,'FUNCTION public.commit_market_ai_paid_turn_v6(',
    'FUNCTION public.commit_market_ai_corporate_linked('),
    'public.commit_market_ai_paid_turn_v5(','public.commit_market_ai_corporate_core(');
  EXECUTE body;
  body:=pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure);
  IF strpos(body,'public.commit_market_ai_paid_turn_v6(')=0
    OR strpos(body,'IF v_result->>''charged'' = ''false''')=0 THEN RAISE EXCEPTION 'Published delivery policy changed'; END IF;
  body:=replace(replace(body,'FUNCTION public.commit_market_ai_paid_turn_v7(',
    'FUNCTION public.commit_market_ai_corporate_delivered('),
    'public.commit_market_ai_paid_turn_v6(','public.commit_market_ai_corporate_linked(');
  body:=replace(body,E'BEGIN\n',E'BEGIN\n  PERFORM public.corporate_wallet_owner(p_actor_id,p_company_id);\n');
  body:=replace(body,'IF v_result->>''charged'' = ''false''',$r$
    IF v_result->>'charged' IS DISTINCT FROM 'false' AND v_result->>'replayed' IS DISTINCT FROM 'true' THEN
      UPDATE public.ai_credit_usage_log SET corporate_wallet_id=(
        SELECT id FROM public.corporate_wallets WHERE contract_id=p_company_id AND credit_kind='ai'
          AND seat_number=(SELECT seat_number FROM public.corporate_seats WHERE contract_id=p_company_id AND assigned_user_id=p_actor_id)),
        wallet_owner_id=p_actor_id
        WHERE paid_turn_id=(p_receipt->>'turn_id')::uuid AND user_id=p_actor_id AND credit_type='market_ia';
    END IF;
    IF v_result->>'charged' = 'false'$r$);
  EXECUTE body;
END $migration$;
REVOKE ALL ON FUNCTION public.commit_market_ai_corporate_core(uuid,uuid,uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commit_market_ai_corporate_linked(uuid,uuid,uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commit_market_ai_corporate_delivered(uuid,uuid,uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.commit_market_ai_corporate_v1(
  p_actor_id uuid,p_company_id uuid,p_session_id uuid,p_user_content text,p_assistant_content text,
  p_execution_plan jsonb,p_receipt jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result_data jsonb;
BEGIN
  PERFORM public.corporate_wallet_owner(p_actor_id,p_company_id);
  IF p_receipt->>'billing_policy'='data_returned' THEN
    RETURN public.commit_market_ai_corporate_delivered(p_actor_id,p_company_id,p_session_id,
      p_user_content,p_assistant_content,p_execution_plan,p_receipt);
  END IF;
  result_data:=public.commit_market_ai_corporate_linked(p_actor_id,p_company_id,p_session_id,
    p_user_content,p_assistant_content,p_execution_plan,p_receipt);
  IF result_data->>'charged' IS DISTINCT FROM 'false' AND result_data->>'replayed' IS DISTINCT FROM 'true' THEN
    UPDATE public.ai_credit_usage_log SET corporate_wallet_id=(
      SELECT id FROM public.corporate_wallets WHERE contract_id=p_company_id AND credit_kind='ai'
        AND seat_number=(SELECT seat_number FROM public.corporate_seats WHERE contract_id=p_company_id AND assigned_user_id=p_actor_id)),
      wallet_owner_id=p_actor_id
      WHERE paid_turn_id=(p_receipt->>'turn_id')::uuid AND user_id=p_actor_id AND credit_type='market_ia';
  END IF;
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb) TO service_role;

-- Extend only the new corporate invitation flow, never legacy company routes.
DO $migration$
DECLARE body text;
BEGIN
  body:=pg_get_functiondef('public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)'::regprocedure);
  IF strpos(body,'c.state<>''draft''')=0 OR strpos(body,'''state'',''draft''')=0 THEN
    RAISE EXCEPTION 'Invitation contract changed';
  END IF;
  body:=replace(body,'c.state<>''draft''','c.state NOT IN (''draft'',''active'')');
  body:=replace(body,'''state'',''draft''','''state'',c.state');
  EXECUTE body;
  body:=pg_get_functiondef('public.read_my_corporate_invitations(uuid)'::regprocedure);
  IF strpos(body,'c.state=''draft''')=0 THEN RAISE EXCEPTION 'Invitation reader changed'; END IF;
  body:=replace(body,'c.state=''draft''','c.state IN (''draft'',''active'')');
  IF strpos(body,'''id'',i.id')=0 THEN RAISE EXCEPTION 'Invitation projection changed'; END IF;
  body:=replace(body,'''id'',i.id','''contract_state'',c.state,''id'',i.id');
  EXECUTE body;
END $migration$;
REVOKE ALL ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.read_my_corporate_invitations(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_my_corporate_invitations(uuid) TO service_role;
NOTIFY pgrst,'reload schema';
