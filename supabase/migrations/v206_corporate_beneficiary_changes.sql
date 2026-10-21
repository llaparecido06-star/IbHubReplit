-- Explicit DB-first installation. No existing beneficiary/balance changes.
ALTER TABLE public.corporate_seats ADD COLUMN redistributed_cycle_start timestamptz;
ALTER TABLE public.corporate_invitations ADD COLUMN replaces_user_id uuid;
ALTER TABLE public.corporate_invitations DROP CONSTRAINT corporate_invitations_state_check;
ALTER TABLE public.corporate_invitations ADD CONSTRAINT corporate_invitations_state_check
  CHECK(state IN ('pending','accepted','cancelled','superseded'));

CREATE TABLE public.corporate_credit_movements(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.access_foundation_events(request_id) DEFERRABLE INITIALLY DEFERRED,
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  actor_id uuid NOT NULL,
  seat_number integer NOT NULL,
  credit_kind text NOT NULL CHECK(credit_kind IN ('ai','reveal')),
  delta integer NOT NULL,
  balance_before integer NOT NULL CHECK(balance_before>=0),
  balance_after integer NOT NULL CHECK(balance_after>=0),
  reason text NOT NULL CHECK(reason IN ('removal','redistribution','replacement')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK(balance_after-balance_before=delta)
);
CREATE INDEX ON public.corporate_credit_movements(contract_id,created_at DESC,id DESC);
CREATE TABLE public.corporate_benefit_notices(
  request_id uuid NOT NULL REFERENCES public.access_foundation_events(request_id) DEFERRABLE INITIALLY DEFERRED,
  user_id uuid NOT NULL,
  event text NOT NULL CHECK(event IN ('removed','assigned','balance_changed')),
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  PRIMARY KEY(request_id,user_id,event)
);
ALTER TABLE public.corporate_credit_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_benefit_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.corporate_credit_movements,public.corporate_benefit_notices FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.corporate_credit_movements,public.corporate_benefit_notices TO service_role;

-- Reveals paid by the prior beneficiary are not a free entitlement for another.
-- Historical records stay intact; each recipient retains their own reveal history.
ALTER TABLE public.corporate_revealed_records DROP CONSTRAINT corporate_revealed_records_pkey;
ALTER TABLE public.corporate_revealed_records ADD PRIMARY KEY(wallet_id,record_type,record_key,revealed_by);
DO $$
DECLARE d text; old text:='AND record_type=p_record_type AND record_key=p_record_key';
BEGIN
  d:=pg_get_functiondef('public.consume_corporate_credit(uuid,uuid,text,text,text)'::regprocedure);
  IF position(old IN d)=0 THEN RAISE EXCEPTION 'Corporate reveal validator drift'; END IF;
  EXECUTE replace(d,old,old||' AND revealed_by=p_actor_id');
END $$;
REVOKE ALL ON FUNCTION public.consume_corporate_credit(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.consume_corporate_credit(uuid,uuid,text,text,text) TO service_role;

CREATE FUNCTION public.queue_corporate_benefit_notice(p_request uuid,p_contract uuid,p_user uuid,p_event text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE channel text;
BEGIN
  INSERT INTO public.corporate_benefit_notices VALUES(p_request,p_user,p_event,p_contract) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  FOREACH channel IN ARRAY ARRAY['corporateBenefitEmail','corporateBenefitExpo','corporateBenefitWeb'] LOOP
    PERFORM public.enqueue_artifact(p_type=>channel,
      p_payload=>jsonb_build_object('request_id',p_request,'user_id',p_user,'event',p_event),
      p_idempotency_key=>format('corporate-benefit:%s:%s:%s:%s',p_request,p_user,p_event,channel),
      p_priority=>0,p_max_attempts=>5,p_available_at=>clock_timestamp());
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.queue_corporate_benefit_notice(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Caller holds contract lock, which also serializes all corporate debits/renewals.
-- Removal adds the outgoing balance equally to remaining holders. Late entry
-- pools current holders INCLUDING the new holder, never other vacant licenses.
CREATE FUNCTION public.redistribute_corporate_credit(
  p_request uuid,p_contract uuid,p_actor uuid,p_outgoing_seat integer DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE kind text; total bigint; n integer; pos integer; next_balance integer;
  w public.corporate_wallets%ROWTYPE; outgoing public.corporate_wallets%ROWTYPE;
  target_user uuid;
BEGIN
  SELECT count(*) INTO n FROM public.corporate_seats WHERE contract_id=p_contract AND assigned_user_id IS NOT NULL;
  IF n=0 THEN
    INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
      delta,balance_before,balance_after,reason)
      SELECT p_request,p_contract,p_actor,seat_number,credit_kind,0,remaining,remaining,'removal'
      FROM public.corporate_wallets WHERE contract_id=p_contract AND seat_number=p_outgoing_seat;
    RETURN; -- Last removal reserves the balance in the license.
  END IF;
  FOREACH kind IN ARRAY ARRAY['ai','reveal'] LOOP
    IF p_outgoing_seat IS NULL THEN
      SELECT coalesce(sum(x.remaining),0) INTO total FROM public.corporate_wallets x
        JOIN public.corporate_seats s USING(contract_id,seat_number)
        WHERE x.contract_id=p_contract AND x.credit_kind=kind AND s.assigned_user_id IS NOT NULL;
    ELSE
      SELECT * INTO STRICT outgoing FROM public.corporate_wallets WHERE contract_id=p_contract
        AND seat_number=p_outgoing_seat AND credit_kind=kind FOR UPDATE;
      total:=outgoing.remaining;
      UPDATE public.corporate_wallets SET remaining=0 WHERE id=outgoing.id;
      INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
        delta,balance_before,balance_after,reason)
        VALUES(p_request,p_contract,p_actor,p_outgoing_seat,kind,-outgoing.remaining,outgoing.remaining,0,'removal');
    END IF;
    pos:=0;
    FOR w IN SELECT x.* FROM public.corporate_wallets x JOIN public.corporate_seats s USING(contract_id,seat_number)
      WHERE x.contract_id=p_contract AND x.credit_kind=kind AND s.assigned_user_id IS NOT NULL
      ORDER BY x.seat_number FOR UPDATE OF x LOOP
      next_balance:=(CASE WHEN p_outgoing_seat IS NULL THEN 0 ELSE w.remaining END)
        +(total/n)::integer+CASE WHEN pos<(total%n) THEN 1 ELSE 0 END;
      pos:=pos+1;
      UPDATE public.corporate_wallets SET remaining=next_balance WHERE id=w.id;
      INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
        delta,balance_before,balance_after,reason)
        VALUES(p_request,p_contract,p_actor,w.seat_number,kind,next_balance-w.remaining,w.remaining,next_balance,'redistribution');
    END LOOP;
  END LOOP;
  FOR target_user IN SELECT assigned_user_id FROM public.corporate_seats
    WHERE contract_id=p_contract AND assigned_user_id IS NOT NULL LOOP
    PERFORM public.queue_corporate_benefit_notice(p_request,p_contract,target_user,'balance_changed');
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.redistribute_corporate_credit(uuid,uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.remove_corporate_beneficiary(
  p_actor_id uuid,p_request_id uuid,p_contract_id uuid,p_expected_version integer,p_seat integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
  previous public.access_foundation_events%ROWTYPE; old_user uuid; cycle timestamptz;
  request_data jsonb; result_data jsonb; has_others boolean;
BEGIN
  PERFORM public.assert_access_foundation_admin(p_actor_id);
  IF p_request_id IS NULL OR p_contract_id IS NULL OR p_expected_version IS NULL OR p_seat IS NULL
    OR p_expected_version NOT BETWEEN 1 AND 1999999999 OR p_seat NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Invalid removal' USING ERRCODE='22023';
  END IF;
  request_data:=jsonb_build_object('actor',p_actor_id,'action','remove_beneficiary','contract',p_contract_id,
    'version',p_expected_version,'seat_number',p_seat);
  PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
  SELECT * INTO previous FROM public.access_foundation_events WHERE request_id=p_request_id;
  IF FOUND THEN
    IF previous.entity_kind<>'corporate' OR previous.request IS DISTINCT FROM request_data THEN
      RAISE EXCEPTION 'Idempotency conflict' USING ERRCODE='23505';
    END IF;
    RETURN previous.result||'{"replayed":true}'::jsonb;
  END IF;
  SELECT * INTO c FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
  IF c.state<>'active' OR c.current_version<>p_expected_version OR c.current_version>=2000000000 THEN
    RAISE EXCEPTION 'Contract version conflict' USING ERRCODE='40001';
  END IF;
  SELECT * INTO STRICT r FROM public.corporate_contract_revisions WHERE contract_id=c.id AND version=c.current_version;
  SELECT assigned_user_id INTO old_user FROM public.corporate_seats WHERE contract_id=c.id AND seat_number=p_seat FOR UPDATE;
  IF old_user IS NULL THEN RAISE EXCEPTION 'Occupied seat required' USING ERRCODE='40001'; END IF;
  PERFORM public.read_corporate_access(old_user,c.id); -- validates validity and renews once, before moving balances
  SELECT cycle_start INTO STRICT cycle FROM public.corporate_wallets
    WHERE contract_id=c.id AND seat_number=p_seat AND credit_kind='ai';
  SELECT EXISTS(SELECT 1 FROM public.corporate_seats WHERE contract_id=c.id AND seat_number<>p_seat
    AND assigned_user_id IS NOT NULL) INTO has_others;
  UPDATE public.corporate_invitations SET state=CASE WHEN state='accepted' THEN 'superseded' ELSE 'cancelled' END,
    version=version+1,updated_at=clock_timestamp()
    WHERE contract_id=c.id AND seat_number=p_seat AND state IN ('pending','accepted');
  UPDATE public.corporate_seats SET assigned_user_id=NULL,updated_at=clock_timestamp(),
    redistributed_cycle_start=CASE WHEN has_others THEN cycle ELSE NULL END
    WHERE contract_id=c.id AND seat_number=p_seat;
  PERFORM public.redistribute_corporate_credit(p_request_id,c.id,p_actor_id,p_seat);
  PERFORM public.queue_corporate_benefit_notice(p_request_id,c.id,old_user,'removed');
  UPDATE public.corporate_contracts SET current_version=current_version+1,updated_at=clock_timestamp()
    WHERE id=c.id RETURNING * INTO c;
  INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
    VALUES(c.id,c.current_version,r.terms,r.plan_snapshot,r.gross_cents,r.total_cents,p_actor_id);
  result_data:=jsonb_build_object('id',c.id,'version',c.current_version,'state','active','replayed',false,'seat_number',p_seat);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'corporate',c.id,p_actor_id,'corporate_remove_beneficiary',c.current_version,request_data,result_data);
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.remove_corporate_beneficiary(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.remove_corporate_beneficiary(uuid,uuid,uuid,integer,integer) TO service_role;

CREATE FUNCTION public.read_corporate_seat_labels(p_contract_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT coalesce(jsonb_object_agg(s.seat_number::text,u.email),'{}'::jsonb)
  FROM public.corporate_seats s LEFT JOIN auth.users u ON u.id=s.assigned_user_id
  WHERE s.contract_id=p_contract_id AND s.assigned_user_id IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.read_corporate_seat_labels(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_corporate_seat_labels(uuid) TO service_role;

-- Preserve current invitation validator, exact idempotency, recipient proof,
-- revisions and outbox. Fail closed on unexpected published source.
DO $$
DECLARE d text; old text; replacement text;
BEGIN
  d:=pg_get_functiondef('public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)'::regprocedure);
  IF position('c.state NOT IN (''draft'',''active'')' IN d)=0
    OR position('recipient uuid;' IN d)=0
    OR position('p_action NOT IN (''invite'',''resend'',''cancel'',''accept'')' IN d)=0 THEN
    RAISE EXCEPTION 'Corporate invitation validator drift';
  END IF;
  d:=replace(d,'recipient uuid;','recipient uuid; replacement_actor uuid;');
  d:=replace(d,'p_action NOT IN (''invite'',''resend'',''cancel'',''accept'')',
    'p_action NOT IN (''invite'',''replace'',''resend'',''cancel'',''accept'')');
  d:=replace(d,'IF p_action=''invite'' THEN','IF p_action IN (''invite'',''replace'') THEN');
  old:=$old$IF NOT EXISTS(SELECT 1 FROM public.corporate_seats WHERE contract_id=cid AND seat_number=seat
      AND assigned_user_id IS NULL) THEN
      RAISE EXCEPTION 'Seat unavailable' USING ERRCODE='40001';
    END IF;$old$;
  replacement:=$new$SELECT assigned_user_id INTO replacement_actor FROM public.corporate_seats
      WHERE contract_id=cid AND seat_number=seat;
    IF NOT FOUND OR (p_action='invite' AND replacement_actor IS NOT NULL)
      OR (p_action='replace' AND (replacement_actor IS NULL OR c.state<>'active')) THEN
      RAISE EXCEPTION 'Seat unavailable' USING ERRCODE='40001';
    END IF;$new$;
  IF position(old IN d)=0 THEN RAISE EXCEPTION 'Corporate seat validator drift'; END IF;
  d:=replace(d,old,replacement);
  old:='INSERT INTO public.corporate_invitations(contract_id,seat_number,email,recipient_user_id,expires_at,created_by)';
  replacement:=$new$IF p_action='replace' THEN
      PERFORM public.read_corporate_access(replacement_actor,cid);
      UPDATE public.corporate_invitations SET state='superseded',version=version+1,updated_at=clock_timestamp()
        WHERE contract_id=cid AND seat_number=seat AND state='accepted';
    END IF;
    INSERT INTO public.corporate_invitations(contract_id,seat_number,email,recipient_user_id,expires_at,created_by,replaces_user_id)$new$;
  IF position(old IN d)=0 THEN RAISE EXCEPTION 'Corporate invite insert drift'; END IF;
  d:=replace(d,old,replacement);
  d:=replace(d,'p_actor_id)'||chr(10)||'      RETURNING * INTO i;',
    'p_actor_id,CASE WHEN p_action=''replace'' THEN replacement_actor ELSE NULL END)'||chr(10)||'      RETURNING * INTO i;');
  old:='AND seat_number=i.seat_number AND assigned_user_id IS NULL)';
  IF position(old IN d)=0 THEN RAISE EXCEPTION 'Corporate acceptance validator drift'; END IF;
  d:=replace(d,old,'AND seat_number=i.seat_number AND assigned_user_id IS NOT DISTINCT FROM i.replaces_user_id)');
  old:=$old$UPDATE public.corporate_invitations SET state='accepted',recipient_user_id=p_actor_id,$old$;
  replacement:=$new$IF i.replaces_user_id IS NOT NULL THEN
        PERFORM public.read_corporate_access(i.replaces_user_id,cid);
      END IF;
      UPDATE public.corporate_invitations SET state='accepted',recipient_user_id=p_actor_id,$new$;
  IF position(old IN d)=0 THEN RAISE EXCEPTION 'Corporate acceptance write drift'; END IF;
  d:=replace(d,old,replacement);
  old:=$old$WHERE contract_id=cid AND seat_number=i.seat_number;
    ELSIF p_action='cancel' THEN$old$;
  replacement:=$new$WHERE contract_id=cid AND seat_number=i.seat_number;
      IF c.state='active' THEN
        PERFORM public.read_corporate_access(p_actor_id,cid);
        IF EXISTS(SELECT 1 FROM public.corporate_seats s JOIN public.corporate_wallets w USING(contract_id,seat_number)
          WHERE s.contract_id=cid AND s.seat_number=i.seat_number AND w.credit_kind='ai'
            AND s.redistributed_cycle_start=w.cycle_start) THEN
          PERFORM public.redistribute_corporate_credit(p_request_id,cid,p_actor_id,NULL);
        END IF;
        UPDATE public.corporate_seats SET redistributed_cycle_start=NULL WHERE contract_id=cid AND seat_number=i.seat_number;
        PERFORM public.queue_corporate_benefit_notice(p_request_id,cid,p_actor_id,'assigned');
        IF i.replaces_user_id IS NOT NULL THEN
          PERFORM public.queue_corporate_benefit_notice(p_request_id,cid,i.replaces_user_id,'removed');
          INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,
            delta,balance_before,balance_after,reason)
            SELECT p_request_id,cid,p_actor_id,seat_number,credit_kind,0,remaining,remaining,'replacement'
              FROM public.corporate_wallets WHERE contract_id=cid AND seat_number=i.seat_number;
        END IF;
      END IF;
    ELSIF p_action='cancel' THEN$new$;
  IF position(old IN d)=0 THEN RAISE EXCEPTION 'Corporate acceptance hook drift'; END IF;
  d:=replace(d,old,replacement);
  d:=replace(d,'p_action IN (''invite'',''resend'')','p_action IN (''invite'',''replace'',''resend'')');
  IF position('p_actor_id,CASE WHEN p_action=''replace''' IN d)=0 THEN
    RAISE EXCEPTION 'Corporate replacement insert drift';
  END IF;
  EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
