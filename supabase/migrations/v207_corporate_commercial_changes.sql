-- Explicit CRM approval only. No existing contract is migrated or changed.
ALTER TABLE public.corporate_seats ADD COLUMN retired_at timestamptz;
ALTER TABLE public.corporate_wallets ADD COLUMN retired_at timestamptz;
ALTER TABLE public.corporate_credit_movements DROP CONSTRAINT corporate_credit_movements_reason_check;
ALTER TABLE public.corporate_credit_movements ADD CONSTRAINT corporate_credit_movements_reason_check
  CHECK(reason IN ('removal','redistribution','replacement','license_added','license_removed','plan_cycle'));
ALTER TABLE public.corporate_benefit_notices DROP CONSTRAINT corporate_benefit_notices_event_check;
ALTER TABLE public.corporate_benefit_notices ADD CONSTRAINT corporate_benefit_notices_event_check
  CHECK(event IN ('removed','assigned','balance_changed','commercial_updated'));

CREATE TABLE public.corporate_commercial_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  command_request_id uuid NOT NULL UNIQUE REFERENCES public.access_foundation_events(request_id) DEFERRABLE INITIALLY DEFERRED,
  requested_by uuid NOT NULL,
  input jsonb NOT NULL,
  plan_snapshot jsonb NOT NULL,
  effective_at timestamptz NOT NULL,
  plan_effective_at timestamptz,
  commercial_done boolean NOT NULL DEFAULT false,
  plan_done boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','applied','cancelled')),
  terms_event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  plan_event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX corporate_one_pending_commercial ON public.corporate_commercial_changes(contract_id)
  WHERE status='pending';
ALTER TABLE public.corporate_commercial_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.corporate_commercial_changes FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.corporate_commercial_changes TO service_role;

-- Version/audit helper is private; every caller already holds the contract lock.
CREATE FUNCTION public.record_corporate_commercial_revision(
 p_contract_id uuid,p_actor_id uuid,p_event_id uuid,p_action text,p_change_id uuid,p_terms jsonb,p_snapshot jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v integer; gross bigint; total bigint;
BEGIN
  gross:=(p_terms->>'seat_count')::bigint*(p_terms->>'unit_price_cents')::bigint;
  total:=floor((gross*(10000-(p_terms->>'discount_bps')::bigint)+5000)::numeric/10000);
  UPDATE public.corporate_contracts SET current_version=current_version+1,updated_at=clock_timestamp()
    WHERE id=p_contract_id RETURNING current_version INTO STRICT v;
  INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
    VALUES(p_contract_id,v,p_terms,p_snapshot,gross,total,p_actor_id);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_event_id,'corporate',p_contract_id,p_actor_id,p_action,v,
      jsonb_build_object('change_id',p_change_id,'action',p_action),
      jsonb_build_object('id',p_contract_id,'version',v));
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.record_corporate_commercial_revision(uuid,uuid,uuid,text,uuid,jsonb,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.apply_corporate_commercial_due(p_contract_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET timezone='UTC' AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
  ch public.corporate_commercial_changes%ROWTYPE; w public.corporate_wallets%ROWTYPE;
  s record; n integer; wanted integer; active_count integer; q integer; t jsonb; cs timestamptz; ce timestamptz;
  event_id uuid; snap jsonb;
BEGIN
  SELECT * INTO c FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
  SELECT * INTO ch FROM public.corporate_commercial_changes WHERE contract_id=c.id AND status='pending' FOR UPDATE;
  IF NOT FOUND OR c.state<>'active' THEN RETURN; END IF;
  -- At most one approved command per contract. Its two phases have independent dates.
  -- If both dates passed, apply them chronologically, not in worker-arrival order.
  FOR event_id IN
    SELECT x.id FROM (VALUES
      (ch.terms_event_id,ch.effective_at,ch.commercial_done,0),
      (ch.plan_event_id,ch.plan_effective_at,ch.plan_done,1)) x(id,at,done,priority)
      WHERE NOT x.done AND x.at<=clock_timestamp() ORDER BY x.at,x.priority
  LOOP
    SELECT * INTO STRICT c FROM public.corporate_contracts WHERE id=p_contract_id;
    SELECT * INTO STRICT r FROM public.corporate_contract_revisions
      WHERE contract_id=c.id AND version=c.current_version;
    IF event_id=ch.terms_event_id THEN
      -- Never replace the current plan with a stale plan embedded in scheduled terms.
      t:=jsonb_set(ch.input->'terms','{plan_id}',r.plan_snapshot->'id');
      snap:=r.plan_snapshot;
      SELECT x.cycle_start,x.expires_at INTO STRICT cs,ce FROM public.corporate_cycle_window(
        (t->>'starts_at')::timestamptz,(t->>'ends_at')::timestamptz,
        least(clock_timestamp(),(t->>'ends_at')::timestamptz-interval '1 microsecond')) x;
      FOR s IN SELECT a.* FROM public.corporate_seats a WHERE a.contract_id=c.id AND a.retired_at IS NULL
        AND a.seat_number IN (SELECT value::integer FROM jsonb_array_elements_text(ch.input->'remove_seats'))
        ORDER BY a.seat_number
      LOOP
        FOR w IN SELECT * FROM public.corporate_wallets WHERE contract_id=c.id AND seat_number=s.seat_number
        LOOP
          INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
            delta,balance_before,balance_after,reason)
            VALUES(event_id,c.id,ch.requested_by,s.seat_number,w.credit_kind,-w.remaining,w.remaining,0,'license_removed');
        END LOOP;
        UPDATE public.corporate_wallets SET remaining=0,quota=0,retired_at=clock_timestamp()
          WHERE contract_id=c.id AND seat_number=s.seat_number;
        UPDATE public.corporate_seats SET assigned_user_id=NULL,retired_at=clock_timestamp(),
          redistributed_cycle_start=NULL,updated_at=clock_timestamp()
          WHERE contract_id=c.id AND seat_number=s.seat_number;
        UPDATE public.corporate_invitations SET state=CASE WHEN state='accepted' THEN 'superseded' ELSE 'cancelled' END
          WHERE contract_id=c.id AND seat_number=s.seat_number AND state IN ('pending','accepted');
        IF s.assigned_user_id IS NOT NULL THEN
          PERFORM public.queue_corporate_benefit_notice(event_id,c.id,s.assigned_user_id,'removed');
        END IF;
      END LOOP;
      SELECT count(*) INTO active_count FROM public.corporate_seats WHERE contract_id=c.id AND retired_at IS NULL;
      wanted:=(t->>'seat_count')::integer;
      IF active_count>wanted THEN RAISE EXCEPTION 'Selected licenses no longer match' USING ERRCODE='40001'; END IF;
      -- Reuse a retired license number, but never delete its ledger or paid history.
      WHILE active_count<wanted LOOP
        SELECT seat_number INTO n FROM public.corporate_seats WHERE contract_id=c.id AND retired_at IS NOT NULL
          ORDER BY seat_number LIMIT 1;
        IF NOT FOUND THEN
          SELECT coalesce(max(seat_number),0)+1 INTO n FROM public.corporate_seats WHERE contract_id=c.id;
          INSERT INTO public.corporate_seats(contract_id,seat_number) VALUES(c.id,n);
          INSERT INTO public.corporate_wallets(contract_id,seat_number,credit_kind,quota)
            VALUES(c.id,n,'ai',0),(c.id,n,'reveal',0);
        END IF;
        UPDATE public.corporate_seats SET retired_at=NULL,redistributed_cycle_start=NULL,updated_at=clock_timestamp()
          WHERE contract_id=c.id AND seat_number=n;
        FOR w IN SELECT * FROM public.corporate_wallets WHERE contract_id=c.id AND seat_number=n LOOP
          q:=CASE w.credit_kind WHEN 'ai' THEN (snap->>'ai_search_credits')::integer
            ELSE (snap->>'reveal_credits')::integer END;
          UPDATE public.corporate_wallets SET retired_at=NULL,quota=q,remaining=q,cycle_start=cs,expires_at=ce WHERE id=w.id;
          INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
            delta,balance_before,balance_after,reason)
            VALUES(event_id,c.id,ch.requested_by,n,w.credit_kind,q-w.remaining,w.remaining,q,'license_added');
        END LOOP;
        active_count:=active_count+1;
      END LOOP;
      -- Extending/shortening validity must not refill existing wallets.
      UPDATE public.corporate_wallets SET expires_at=least((t->>'ends_at')::timestamptz,
        (SELECT x.expires_at FROM public.corporate_cycle_window((t->>'starts_at')::timestamptz,
          'infinity'::timestamptz,cycle_start) x))
        WHERE contract_id=c.id AND retired_at IS NULL AND cycle_start IS NOT NULL;
      PERFORM public.record_corporate_commercial_revision(c.id,ch.requested_by,event_id,
        'corporate_commercial_apply',ch.id,t,snap);
      UPDATE public.corporate_commercial_changes SET commercial_done=true WHERE id=ch.id;
    ELSE
      snap:=ch.plan_snapshot;
      t:=jsonb_set(r.terms,'{plan_id}',snap->'id');
      SELECT x.cycle_start,x.expires_at INTO STRICT cs,ce FROM public.corporate_cycle_window(
        (t->>'starts_at')::timestamptz,(t->>'ends_at')::timestamptz,
        least(clock_timestamp(),(t->>'ends_at')::timestamptz-interval '1 microsecond')) x;
      FOR w IN SELECT * FROM public.corporate_wallets WHERE contract_id=c.id AND retired_at IS NULL LOOP
        q:=CASE w.credit_kind WHEN 'ai' THEN (snap->>'ai_search_credits')::integer
          ELSE (snap->>'reveal_credits')::integer END;
        UPDATE public.corporate_wallets SET quota=q,remaining=q,cycle_start=cs,expires_at=ce WHERE id=w.id;
        INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
          delta,balance_before,balance_after,reason)
          VALUES(event_id,c.id,ch.requested_by,w.seat_number,w.credit_kind,q-w.remaining,w.remaining,q,'plan_cycle');
      END LOOP;
      PERFORM public.record_corporate_commercial_revision(c.id,ch.requested_by,event_id,
        'corporate_plan_apply',ch.id,t,snap);
      UPDATE public.corporate_commercial_changes SET plan_done=true WHERE id=ch.id;
    END IF;
    FOR s IN SELECT assigned_user_id FROM public.corporate_seats
      WHERE contract_id=c.id AND retired_at IS NULL AND assigned_user_id IS NOT NULL
    LOOP
      PERFORM public.queue_corporate_benefit_notice(event_id,c.id,s.assigned_user_id,'commercial_updated');
    END LOOP;
  END LOOP;
  UPDATE public.corporate_commercial_changes SET status='applied'
    WHERE id=ch.id AND commercial_done AND plan_done;
END $$;
REVOKE ALL ON FUNCTION public.apply_corporate_commercial_due(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.apply_corporate_commercial_due(uuid) TO service_role;

CREATE FUNCTION public.manage_corporate_commercial(p_actor_id uuid,p_request_id uuid,
 p_contract_id uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET timezone='UTC' AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
  previous public.access_foundation_events%ROWTYPE; ch public.corporate_commercial_changes%ROWTYPE;
  inp jsonb; t jsonb; snap jsonb; req jsonb; result_data jsonb; resolved jsonb; removed jsonb;
  eff timestamptz; plan_at timestamptz; next_at timestamptz; start_at timestamptz; end_at timestamptz;
  gross bigint; total bigint; n integer; count_removed integer; item text; quote_hash text;
  change_id uuid; v integer; phase_id uuid;
BEGIN
  PERFORM public.assert_access_foundation_admin(p_actor_id);
  IF p_action NOT IN ('preview','confirm','cancel') OR p_contract_id IS NULL OR p_payload IS NULL THEN
    RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
  END IF;
  req:=jsonb_build_object('actor',p_actor_id,'action','corporate_commercial_'||p_action,
    'contract_id',p_contract_id,'payload',p_payload);
  IF p_action<>'preview' THEN
    IF p_request_id IS NULL THEN RAISE EXCEPTION 'Missing request' USING ERRCODE='22023'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
    SELECT * INTO previous FROM public.access_foundation_events WHERE request_id=p_request_id;
    IF FOUND THEN
      IF previous.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='23505'; END IF;
      RETURN previous.result||'{"replayed":true}'::jsonb;
    END IF;
  END IF;
  SELECT * INTO c FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
  IF c.state<>'active' OR c.current_version>=1999999995 THEN
    RAISE EXCEPTION 'Active contract required' USING ERRCODE='40001';
  END IF;
  inp:=CASE WHEN p_action='confirm' THEN p_payload->'input' ELSE p_payload END;
  IF p_action='confirm' AND (p_payload-ARRAY['input','preview_hash']<>'{}'::jsonb
    OR jsonb_typeof(p_payload->'preview_hash') IS DISTINCT FROM 'string') THEN
    RAISE EXCEPTION 'Invalid confirmation' USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(inp->'expected_version') IS DISTINCT FROM 'number'
    OR inp->>'expected_version'!~'^[0-9]+$' THEN
    RAISE EXCEPTION 'Invalid version' USING ERRCODE='22023';
  END IF;
  IF c.current_version<>(inp->>'expected_version')::integer THEN
    RAISE EXCEPTION 'Version conflict' USING ERRCODE='40001';
  END IF;
  SELECT * INTO STRICT r FROM public.corporate_contract_revisions
    WHERE contract_id=c.id AND version=c.current_version;
  IF p_action='cancel' THEN
    IF inp-ARRAY['expected_version','change_id']<>'{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid cancellation' USING ERRCODE='22023';
    END IF;
    SELECT * INTO ch FROM public.corporate_commercial_changes
      WHERE id=(inp->>'change_id')::uuid AND contract_id=c.id AND status='pending' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No pending change' USING ERRCODE='40001'; END IF;
    UPDATE public.corporate_commercial_changes SET status='cancelled' WHERE id=ch.id;
    change_id:=ch.id;
    result_data:=jsonb_build_object('id',c.id,'version',c.current_version+1,
      'change_id',change_id,'replayed',false,'status','cancelled');
    -- Use the command's exact immutable request for replay.
    UPDATE public.corporate_contracts SET current_version=current_version+1,updated_at=clock_timestamp() WHERE id=c.id;
    INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
      VALUES(c.id,c.current_version+1,r.terms,r.plan_snapshot,r.gross_cents,r.total_cents,p_actor_id);
    INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
      VALUES(p_request_id,'corporate',c.id,p_actor_id,'corporate_commercial_cancel',c.current_version+1,req,result_data);
    RETURN result_data;
  END IF;
  IF EXISTS(SELECT 1 FROM public.corporate_commercial_changes WHERE contract_id=c.id AND status='pending') THEN
    RAISE EXCEPTION 'Pending change exists' USING ERRCODE='40001';
  END IF;
  IF NOT inp ?& ARRAY['expected_version','terms','effective_at','remove_seats']
    OR inp-ARRAY['expected_version','terms','effective_at','remove_seats']<>'{}'::jsonb
    OR jsonb_typeof(inp->'terms') IS DISTINCT FROM 'object'
    OR jsonb_typeof(inp->'remove_seats') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid input' USING ERRCODE='22023';
  END IF;
  t:=inp->'terms';
  IF NOT t ?& ARRAY['company_name','financial_contact_name','financial_contact_email','plan_id',
    'seat_count','unit_price_cents','discount_bps','billing_interval','starts_at','ends_at','commercial_terms']
    OR t-ARRAY['company_name','financial_contact_name','financial_contact_email','plan_id',
    'seat_count','unit_price_cents','discount_bps','billing_interval','starts_at','ends_at','commercial_terms']<>'{}'::jsonb THEN
    RAISE EXCEPTION 'Invalid terms' USING ERRCODE='22023';
  END IF;
  FOREACH item IN ARRAY ARRAY['company_name','financial_contact_name','financial_contact_email',
    'plan_id','billing_interval','starts_at','ends_at','commercial_terms'] LOOP
    IF jsonb_typeof(t->item) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Invalid terms type' USING ERRCODE='22023';
    END IF;
  END LOOP;
  FOREACH item IN ARRAY ARRAY['seat_count','unit_price_cents','discount_bps'] LOOP
    IF jsonb_typeof(t->item) IS DISTINCT FROM 'number' OR t->>item!~'^[0-9]+$' THEN
      RAISE EXCEPTION 'Invalid amount' USING ERRCODE='22023';
    END IF;
  END LOOP;
  start_at:=(t->>'starts_at')::timestamptz; end_at:=(t->>'ends_at')::timestamptz;
  eff:=coalesce((inp->>'effective_at')::timestamptz,clock_timestamp());
  IF length(btrim(t->>'company_name')) NOT BETWEEN 2 AND 200
    OR length(btrim(t->>'financial_contact_name')) NOT BETWEEN 2 AND 200
    OR length(t->>'financial_contact_email')>320
    OR t->>'financial_contact_email'!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    OR (t->>'seat_count')::numeric NOT BETWEEN 1 AND 1000
    OR (t->>'unit_price_cents')::numeric NOT BETWEEN 0 AND 100000000
    OR (t->>'discount_bps')::numeric NOT BETWEEN 0 AND 10000
    OR t->>'billing_interval' NOT IN ('month','year')
    OR length(t->>'commercial_terms')>2000 OR start_at IS DISTINCT FROM (r.terms->>'starts_at')::timestamptz
    OR NOT isfinite(end_at) OR NOT isfinite(eff)
    OR end_at<=greatest(eff,clock_timestamp()) OR end_at<=start_at
    OR eff<clock_timestamp()-interval '5 minutes'
    OR eff>=(r.terms->>'ends_at')::timestamptz
    OR (r.terms->>'ends_at')::timestamptz<=clock_timestamp() THEN
    RAISE EXCEPTION 'Invalid active terms or date' USING ERRCODE='22023';
  END IF;
  snap:=CASE WHEN t->>'plan_id'=r.plan_snapshot->>'id' THEN r.plan_snapshot
    ELSE public.access_foundation_plan_snapshot(t->>'plan_id') END;
  SELECT x.expires_at INTO STRICT next_at FROM public.corporate_cycle_window(start_at,'infinity'::timestamptz,clock_timestamp()) x;
  IF snap->>'id'<>r.plan_snapshot->>'id' THEN
    plan_at:=next_at;
    IF plan_at>=end_at THEN RAISE EXCEPTION 'Plan needs a valid next cycle' USING ERRCODE='22023'; END IF;
    -- Do not open a gap after the old end before a future extension is applied.
    IF plan_at>=(r.terms->>'ends_at')::timestamptz AND eff>plan_at THEN
      RAISE EXCEPTION 'Extend validity before next cycle' USING ERRCODE='22023';
    END IF;
  END IF;
  count_removed:=jsonb_array_length(inp->'remove_seats');
  IF count_removed<>greatest(0,(r.terms->>'seat_count')::integer-(t->>'seat_count')::integer)
    OR count_removed<>(SELECT count(DISTINCT value) FROM jsonb_array_elements_text(inp->'remove_seats'))
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(inp->'remove_seats') j
      WHERE jsonb_typeof(j)<>'number' OR j::text!~'^[0-9]+$')
    OR count_removed<>(SELECT count(*) FROM public.corporate_seats WHERE contract_id=c.id AND retired_at IS NULL
      AND seat_number IN (SELECT value::integer FROM jsonb_array_elements_text(inp->'remove_seats'))) THEN
    RAISE EXCEPTION 'Select exactly the retired licenses' USING ERRCODE='22023';
  END IF;
  IF t=r.terms THEN RAISE EXCEPTION 'No commercial change' USING ERRCODE='22023'; END IF;
  resolved:=jsonb_set(inp,'{effective_at}',to_jsonb(eff));
  gross:=(t->>'seat_count')::bigint*(t->>'unit_price_cents')::bigint;
  total:=floor((gross*(10000-(t->>'discount_bps')::bigint)+5000)::numeric/10000);
  quote_hash:=encode(sha256(convert_to(jsonb_build_object('input',resolved,'snapshot',snap,
    'plan_at',plan_at)::text,'UTF8')),'hex');
  SELECT coalesce(jsonb_agg(jsonb_build_object('seat_number',s.seat_number,'assigned_user_id',s.assigned_user_id,
    'ai_remaining',a.remaining,'reveal_remaining',b.remaining) ORDER BY s.seat_number),'[]'::jsonb) INTO removed
    FROM public.corporate_seats s JOIN public.corporate_wallets a ON a.contract_id=s.contract_id
      AND a.seat_number=s.seat_number AND a.credit_kind='ai'
    JOIN public.corporate_wallets b ON b.contract_id=s.contract_id AND b.seat_number=s.seat_number AND b.credit_kind='reveal'
    WHERE s.contract_id=c.id AND s.seat_number IN (SELECT value::integer FROM jsonb_array_elements_text(inp->'remove_seats'));
  IF p_action='preview' THEN
    RETURN jsonb_build_object('input',resolved,'preview_hash',quote_hash,'plan_effective_at',plan_at,
      'added_seats',greatest(0,(t->>'seat_count')::integer-(r.terms->>'seat_count')::integer),
      'removed_seats',removed,'current_total_cents',r.total_cents,'new_total_cents',total,'new_plan_snapshot',snap);
  END IF;
  IF p_payload->>'preview_hash' IS DISTINCT FROM quote_hash THEN
    RAISE EXCEPTION 'Preview changed; review again' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.corporate_commercial_changes(contract_id,command_request_id,requested_by,input,
    plan_snapshot,effective_at,plan_effective_at,plan_done,commercial_done)
    VALUES(c.id,p_request_id,p_actor_id,resolved,snap,eff,plan_at,plan_at IS NULL,
      t-'plan_id'=r.terms-'plan_id') RETURNING id INTO change_id;
  UPDATE public.corporate_contracts SET current_version=current_version+1,updated_at=clock_timestamp() WHERE id=c.id;
  INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
    VALUES(c.id,c.current_version+1,r.terms,r.plan_snapshot,r.gross_cents,r.total_cents,p_actor_id);
  result_data:=jsonb_build_object('id',c.id,'version',c.current_version+1,'change_id',change_id,'replayed',false,'status','pending');
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'corporate',c.id,p_actor_id,'corporate_commercial_schedule',c.current_version+1,req,result_data);
  PERFORM public.enqueue_artifact(p_type=>'corporateCommercialApply',p_payload=>jsonb_build_object('contract_id',c.id),
    p_idempotency_key=>'corporate-commercial:'||change_id||':terms',p_available_at=>eff);
  IF plan_at IS NOT NULL THEN
    PERFORM public.enqueue_artifact(p_type=>'corporateCommercialApply',p_payload=>jsonb_build_object('contract_id',c.id),
      p_idempotency_key=>'corporate-commercial:'||change_id||':plan',p_available_at=>plan_at);
  END IF;
  PERFORM public.apply_corporate_commercial_due(c.id);
  SELECT current_version INTO v FROM public.corporate_contracts WHERE id=c.id;
  SELECT status INTO item FROM public.corporate_commercial_changes WHERE id=change_id;
  result_data:=result_data||jsonb_build_object('version',v,'status',item);
  UPDATE public.access_foundation_events SET result=result_data WHERE request_id=p_request_id;
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.manage_corporate_commercial(uuid,uuid,uuid,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_commercial(uuid,uuid,uuid,text,jsonb) TO service_role;

CREATE FUNCTION public.read_corporate_commercial_state(p_contract_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET timezone='UTC' AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
  pending_data jsonb; next_at timestamptz;
BEGIN
  PERFORM public.apply_corporate_commercial_due(p_contract_id);
  SELECT * INTO STRICT c FROM public.corporate_contracts WHERE id=p_contract_id;
  SELECT * INTO STRICT r FROM public.corporate_contract_revisions WHERE contract_id=c.id AND version=c.current_version;
  SELECT x.expires_at INTO STRICT next_at FROM public.corporate_cycle_window(
    (r.terms->>'starts_at')::timestamptz,'infinity'::timestamptz,clock_timestamp()) x;
  SELECT jsonb_build_object('id',id,'input',input,'effective_at',effective_at,'plan_effective_at',plan_effective_at,
    'commercial_done',commercial_done,'plan_done',plan_done,'status',status,'created_at',created_at)
    INTO pending_data FROM public.corporate_commercial_changes WHERE contract_id=c.id AND status='pending';
  RETURN jsonb_build_object('pending',pending_data,'next_cycle_at',next_at);
END $$;
REVOKE ALL ON FUNCTION public.read_corporate_commercial_state(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_corporate_commercial_state(uuid) TO service_role;

-- All corporate debit/entitlement paths already call this function under the
-- same contract lock. Resolve an approved due change BEFORE access or renewal.
DO $$
DECLARE src text;
BEGIN
  src:=pg_get_functiondef('public.read_corporate_access(uuid,uuid)'::regprocedure);
  src:=replace(src,'CREATE OR REPLACE FUNCTION public.read_corporate_access(',
    'CREATE OR REPLACE FUNCTION public.read_corporate_access_before_commercial(');
  EXECUTE src;
END $$;
REVOKE ALL ON FUNCTION public.read_corporate_access_before_commercial(uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.read_corporate_access(p_actor_id uuid,p_contract_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE id_value uuid;
BEGIN
  SELECT contract_id INTO id_value FROM public.corporate_seats
    WHERE assigned_user_id=p_actor_id AND (p_contract_id IS NULL OR contract_id=p_contract_id);
  IF id_value IS NOT NULL THEN PERFORM public.apply_corporate_commercial_due(id_value); END IF;
  RETURN public.read_corporate_access_before_commercial(p_actor_id,p_contract_id);
END $$;
REVOKE ALL ON FUNCTION public.read_corporate_access(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_corporate_access(uuid,uuid) TO service_role;

-- A retired vacant license must not accept a new invitation. Existing receipts
-- and ledger rows remain in place; re-expansion can explicitly reactivate it.
DO $$
DECLARE src text; patched text;
BEGIN
  src:=pg_get_functiondef('public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)'::regprocedure);
  patched:=replace(src,
    'IF p_action IN (''invite'',''replace'') THEN',
    'IF p_action IN (''invite'',''replace'') THEN
      IF EXISTS(SELECT 1 FROM public.corporate_seats WHERE contract_id=p_contract_id
        AND seat_number=(p_payload->>''seat_number'')::integer AND retired_at IS NOT NULL) THEN
        RAISE EXCEPTION ''License retired'' USING ERRCODE=''40001'';
      END IF;');
  IF patched=src THEN RAISE EXCEPTION 'Invitation contract changed; inspect before migration'; END IF;
  EXECUTE patched;
END $$;
REVOKE ALL ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
