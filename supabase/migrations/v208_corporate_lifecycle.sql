-- New-model contracts only. No backfill, real balances, providers or legacy companies.
ALTER TABLE public.corporate_contracts ADD COLUMN suspended_at timestamptz;
CREATE TABLE public.corporate_terminations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  command_request_id uuid NOT NULL UNIQUE REFERENCES public.access_foundation_events(request_id) DEFERRABLE INITIALLY DEFERRED,
  requested_by uuid NOT NULL,
  effective_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','applied','cancelled')),
  application_event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX corporate_one_pending_termination ON public.corporate_terminations(contract_id) WHERE status='pending';
ALTER TABLE public.corporate_terminations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.corporate_terminations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.corporate_terminations TO service_role;
ALTER TABLE public.corporate_credit_movements DROP CONSTRAINT corporate_credit_movements_reason_check;
ALTER TABLE public.corporate_credit_movements ADD CONSTRAINT corporate_credit_movements_reason_check
 CHECK(reason IN ('removal','redistribution','replacement','license_added','license_removed','plan_cycle','resume_cycle','contract_ended'));
ALTER TABLE public.corporate_benefit_notices DROP CONSTRAINT corporate_benefit_notices_event_check;
ALTER TABLE public.corporate_benefit_notices ADD CONSTRAINT corporate_benefit_notices_event_check
 CHECK(event IN ('removed','assigned','balance_changed','commercial_updated','suspended','resumed','ended'));

CREATE FUNCTION public.apply_corporate_lifecycle_due(p_contract_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
 e public.corporate_terminations%ROWTYPE; w public.corporate_wallets%ROWTYPE; u uuid;
BEGIN
 SELECT * INTO c FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
 SELECT * INTO e FROM public.corporate_terminations WHERE contract_id=c.id AND status='pending' FOR UPDATE;
 IF NOT FOUND OR e.effective_at>clock_timestamp() THEN RETURN; END IF;
 IF c.state NOT IN ('active','suspended') THEN RETURN; END IF;
 SELECT * INTO STRICT r FROM public.corporate_contract_revisions WHERE contract_id=c.id AND version=c.current_version;
 -- Capture immutable notification targets before releasing the one-contract-per-user slots.
 FOR u IN SELECT assigned_user_id FROM public.corporate_seats WHERE contract_id=c.id AND assigned_user_id IS NOT NULL LOOP
   PERFORM public.queue_corporate_benefit_notice(e.application_event_id,c.id,u,'ended');
 END LOOP;
 FOR w IN SELECT * FROM public.corporate_wallets WHERE contract_id=c.id ORDER BY seat_number,credit_kind FOR UPDATE LOOP
   IF w.remaining<>0 THEN
     INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,delta,balance_before,balance_after,reason)
      VALUES(e.application_event_id,c.id,e.requested_by,w.seat_number,w.credit_kind,-w.remaining,w.remaining,0,'contract_ended');
   END IF;
 END LOOP;
 UPDATE public.corporate_wallets SET remaining=0,expires_at=least(coalesce(expires_at,clock_timestamp()),clock_timestamp()) WHERE contract_id=c.id;
 UPDATE public.corporate_invitations SET state=CASE WHEN state='accepted' THEN 'superseded' ELSE 'cancelled' END,
   version=version+1,updated_at=clock_timestamp() WHERE contract_id=c.id AND state IN ('pending','accepted');
 UPDATE public.corporate_seats SET assigned_user_id=NULL,updated_at=clock_timestamp() WHERE contract_id=c.id;
 UPDATE public.corporate_commercial_changes SET status='cancelled' WHERE contract_id=c.id AND status='pending';
 UPDATE public.corporate_contracts SET state='ended',suspended_at=NULL WHERE id=c.id;
 PERFORM public.record_corporate_commercial_revision(c.id,e.requested_by,e.application_event_id,
   'corporate_ended',e.id,r.terms,r.plan_snapshot);
 UPDATE public.corporate_terminations SET status='applied' WHERE id=e.id;
END $$;
REVOKE ALL ON FUNCTION public.apply_corporate_lifecycle_due(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.apply_corporate_lifecycle_due(uuid) TO service_role;

CREATE FUNCTION public.manage_corporate_lifecycle(p_actor_id uuid,p_request_id uuid,p_contract_id uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET timezone='UTC' AS $$
DECLARE c public.corporate_contracts%ROWTYPE; r public.corporate_contract_revisions%ROWTYPE;
 old public.access_foundation_events%ROWTYPE; e public.corporate_terminations%ROWTYPE; w public.corporate_wallets%ROWTYPE;
 inp jsonb; req jsonb; result_data jsonb; effect text; next_state text; hash text; mode text;
 at_time timestamptz; cs timestamptz; ce timestamptz; paused_cs timestamptz; end_at timestamptz;
 change_id uuid; u uuid; v integer; commercial_count integer;
BEGIN
 PERFORM public.assert_access_foundation_admin(p_actor_id);
 IF p_action NOT IN ('preview','confirm','cancel') OR p_action IS NULL OR p_contract_id IS NULL
   OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';
 END IF;
 req:=jsonb_build_object('actor',p_actor_id,'action','corporate_lifecycle_'||p_action,'contract',p_contract_id,'payload',p_payload);
 IF p_action<>'preview' THEN
   IF p_request_id IS NULL THEN RAISE EXCEPTION 'Request key required' USING ERRCODE='22023'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
   SELECT * INTO old FROM public.access_foundation_events WHERE request_id=p_request_id;
   IF FOUND THEN
     IF old.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='23505'; END IF;
     RETURN old.result||'{"replayed":true}'::jsonb;
   END IF;
 END IF;
 inp:=CASE WHEN p_action='confirm' THEN p_payload->'input' ELSE p_payload END;
 IF jsonb_typeof(inp) IS DISTINCT FROM 'object' OR jsonb_typeof(inp->'expected_version') IS DISTINCT FROM 'number'
   OR (inp->>'expected_version')!~'^[1-9][0-9]{0,9}$' THEN
   RAISE EXCEPTION 'Invalid version' USING ERRCODE='22023';
 END IF;
 SELECT * INTO c FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
 IF c.current_version<>(inp->>'expected_version')::bigint OR c.current_version>=1999999998 THEN
   RAISE EXCEPTION 'Version conflict' USING ERRCODE='40001';
 END IF;
 SELECT * INTO STRICT r FROM public.corporate_contract_revisions WHERE contract_id=c.id AND version=c.current_version;
 IF p_action='cancel' THEN
   IF inp-ARRAY['expected_version','change_id']<>'{}'::jsonb OR inp->>'change_id' IS NULL THEN
     RAISE EXCEPTION 'Invalid cancellation' USING ERRCODE='22023';
   END IF;
   SELECT * INTO e FROM public.corporate_terminations WHERE id=(inp->>'change_id')::uuid AND contract_id=c.id AND status='pending' FOR UPDATE;
   IF NOT FOUND OR e.effective_at<=clock_timestamp() THEN RAISE EXCEPTION 'Cancellation unavailable' USING ERRCODE='40001'; END IF;
   UPDATE public.corporate_terminations SET status='cancelled' WHERE id=e.id;
   change_id:=e.id;
   v:=public.record_corporate_commercial_revision(c.id,p_actor_id,p_request_id,'corporate_end_cancelled',change_id,r.terms,r.plan_snapshot);
   result_data:=jsonb_build_object('id',c.id,'version',v,'state',c.state,'change_id',change_id,'status','cancelled','replayed',false);
   UPDATE public.access_foundation_events SET request=req,result=result_data WHERE request_id=p_request_id;
   RETURN result_data;
 END IF;
 IF inp-ARRAY['expected_version','action','effective_at']<>'{}'::jsonb OR NOT inp?'effective_at'
   OR jsonb_typeof(inp->'action') IS DISTINCT FROM 'string' OR inp->>'action' NOT IN ('suspend','resume','end')
   OR (inp->'effective_at'<>'null'::jsonb AND jsonb_typeof(inp->'effective_at') IS DISTINCT FROM 'string')
   OR (p_action='confirm' AND (p_payload-ARRAY['input','preview_hash']<>'{}'::jsonb OR p_payload->>'preview_hash' IS NULL))
 THEN RAISE EXCEPTION 'Invalid input' USING ERRCODE='22023'; END IF;
 mode:=inp->>'action';
 end_at:=(r.terms->>'ends_at')::timestamptz;
 at_time:=coalesce((inp->>'effective_at')::timestamptz,clock_timestamp());
 IF NOT isfinite(at_time) OR at_time<clock_timestamp()-interval '5 minutes'
   OR (mode<>'end' AND inp->>'effective_at' IS NOT NULL AND p_action='preview')
   OR (p_action='preview' AND inp->>'effective_at' IS NOT NULL AND at_time<=clock_timestamp())
   OR (at_time>clock_timestamp() AND mode='end' AND at_time>end_at)
   OR c.state NOT IN ('active','suspended')
   OR (mode='suspend' AND c.state<>'active') OR (mode='resume' AND c.state<>'suspended')
   OR (mode<>'end' AND ((r.terms->>'starts_at')::timestamptz>clock_timestamp() OR end_at<=clock_timestamp()))
 THEN RAISE EXCEPTION 'Operation unavailable' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.corporate_terminations WHERE contract_id=c.id AND status='pending'
   AND (mode='end' OR effective_at<=clock_timestamp())) THEN
   RAISE EXCEPTION 'Pending termination' USING ERRCODE='40001';
 END IF;
 SELECT count(*) INTO commercial_count FROM public.corporate_commercial_changes WHERE contract_id=c.id AND status='pending';
 IF mode='suspend' AND commercial_count>0 THEN RAISE EXCEPTION 'Cancel pending commercial change before suspension' USING ERRCODE='40001'; END IF;
 effect:=CASE mode WHEN 'end' THEN 'zero' ELSE 'preserve' END;
 next_state:=CASE mode WHEN 'suspend' THEN 'suspended' WHEN 'resume' THEN 'active' ELSE 'ended' END;
 IF mode='resume' THEN
   SELECT x.cycle_start,x.expires_at INTO STRICT cs,ce FROM public.corporate_cycle_window(
     (r.terms->>'starts_at')::timestamptz,end_at,clock_timestamp()) x;
   SELECT x.cycle_start INTO STRICT paused_cs FROM public.corporate_cycle_window(
     (r.terms->>'starts_at')::timestamptz,end_at,c.suspended_at) x;
   IF cs IS DISTINCT FROM paused_cs THEN effect:='current_cycle'; END IF;
 END IF;
 -- Preserve the exact timestamp representation returned for confirmation.
 inp:=jsonb_set(inp,'{effective_at}',coalesce(inp->'effective_at','null'::jsonb));
 IF inp->'effective_at'='null'::jsonb THEN inp:=jsonb_set(inp,'{effective_at}',to_jsonb(at_time)); END IF;
 hash:=encode(sha256(convert_to(jsonb_build_object('contract',c.id,'input',inp,'state',c.state,
   'credit_effect',effect,'cycle',cs)::text,'UTF8')),'hex');
 result_data:=jsonb_build_object('input',inp,'preview_hash',hash,'from_state',c.state,'to_state',next_state,
   'effective_at',at_time,'credit_effect',effect,'cycle_start',cs,'commercial_cancellations',CASE WHEN mode='end' THEN commercial_count ELSE 0 END,
   'pending_invitations',(SELECT count(*) FROM public.corporate_invitations WHERE contract_id=c.id AND state='pending'),
   'beneficiaries',(SELECT count(*) FROM public.corporate_seats WHERE contract_id=c.id AND assigned_user_id IS NOT NULL),
   'estimated_ai',coalesce((SELECT sum(remaining) FROM public.corporate_wallets WHERE contract_id=c.id AND credit_kind='ai'),0),
   'estimated_reveal',coalesce((SELECT sum(remaining) FROM public.corporate_wallets WHERE contract_id=c.id AND credit_kind='reveal'),0));
 IF p_action='preview' THEN RETURN result_data; END IF;
 IF p_payload->>'preview_hash' IS DISTINCT FROM hash THEN RAISE EXCEPTION 'Preview changed' USING ERRCODE='40001'; END IF;
 -- Suspend/resume are immediate. A confirmed timestamp may only be a recent preview, not a future schedule.
 IF mode<>'end' AND at_time>clock_timestamp() THEN RAISE EXCEPTION 'Invalid immediate action' USING ERRCODE='22023'; END IF;
 IF mode='end' THEN
   INSERT INTO public.corporate_terminations(contract_id,command_request_id,requested_by,effective_at)
     VALUES(c.id,p_request_id,p_actor_id,at_time) RETURNING id INTO change_id;
   v:=public.record_corporate_commercial_revision(c.id,p_actor_id,p_request_id,'corporate_end_scheduled',change_id,r.terms,r.plan_snapshot);
   result_data:=jsonb_build_object('id',c.id,'version',v,'state',c.state,'change_id',change_id,'status','pending','replayed',false);
   UPDATE public.access_foundation_events SET request=req,result=result_data WHERE request_id=p_request_id;
   PERFORM public.enqueue_artifact(p_type=>'corporateLifecycleApply',p_payload=>jsonb_build_object('contract_id',c.id),
     p_idempotency_key=>'corporate-end:'||change_id,p_available_at=>at_time);
   PERFORM public.apply_corporate_lifecycle_due(c.id);
   SELECT * INTO STRICT c FROM public.corporate_contracts WHERE id=c.id;
   SELECT * INTO STRICT e FROM public.corporate_terminations WHERE id=change_id;
   result_data:=result_data||jsonb_build_object('version',c.current_version,'state',c.state,'status',e.status);
 ELSE
   change_id:=p_request_id;
   IF mode='resume' THEN
     FOR w IN SELECT * FROM public.corporate_wallets WHERE contract_id=c.id AND retired_at IS NULL ORDER BY seat_number,credit_kind FOR UPDATE LOOP
       IF effect='current_cycle' THEN
         INSERT INTO public.corporate_credit_movements(request_id,contract_id,actor_id,seat_number,credit_kind,delta,balance_before,balance_after,reason)
           VALUES(p_request_id,c.id,p_actor_id,w.seat_number,w.credit_kind,w.quota-w.remaining,w.remaining,w.quota,'resume_cycle');
       END IF;
     END LOOP;
     UPDATE public.corporate_wallets SET remaining=CASE WHEN effect='current_cycle' THEN quota ELSE remaining END,
       cycle_start=cs,expires_at=ce WHERE contract_id=c.id AND retired_at IS NULL;
   END IF;
   UPDATE public.corporate_contracts SET state=next_state,suspended_at=CASE WHEN mode='suspend' THEN clock_timestamp() ELSE NULL END WHERE id=c.id;
   v:=public.record_corporate_commercial_revision(c.id,p_actor_id,p_request_id,
     CASE mode WHEN 'suspend' THEN 'corporate_suspended' ELSE 'corporate_resumed' END,change_id,r.terms,r.plan_snapshot);
   result_data:=jsonb_build_object('id',c.id,'version',v,'state',next_state,'change_id',change_id,'status','applied','replayed',false);
   UPDATE public.access_foundation_events SET request=req,result=result_data WHERE request_id=p_request_id;
   FOR u IN SELECT assigned_user_id FROM public.corporate_seats WHERE contract_id=c.id AND assigned_user_id IS NOT NULL LOOP
     PERFORM public.queue_corporate_benefit_notice(p_request_id,c.id,u,CASE mode WHEN 'suspend' THEN 'suspended' ELSE 'resumed' END);
   END LOOP;
 END IF;
 UPDATE public.access_foundation_events SET result=result_data WHERE request_id=p_request_id;
 RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.manage_corporate_lifecycle(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_lifecycle(uuid,uuid,uuid,text,jsonb) TO service_role;

CREATE FUNCTION public.read_corporate_lifecycle_state(p_contract_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.corporate_contracts%ROWTYPE; pending_data jsonb;
BEGIN
 PERFORM public.apply_corporate_lifecycle_due(p_contract_id);
 SELECT * INTO STRICT c FROM public.corporate_contracts WHERE id=p_contract_id;
 SELECT jsonb_build_object('id',id,'effective_at',effective_at,'requested_by',requested_by) INTO pending_data
   FROM public.corporate_terminations WHERE contract_id=c.id AND status='pending';
 RETURN jsonb_build_object('state',c.state,'current_version',c.current_version,'suspended_at',c.suspended_at,'pending',pending_data);
END $$;
REVOKE ALL ON FUNCTION public.read_corporate_lifecycle_state(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_corporate_lifecycle_state(uuid) TO service_role;

-- Preserve original OIDs. Wrap, rather than rename, all entry points that can
-- apply commercial changes or expose corporate access. Paid-turn validators stay untouched.
DO $$
DECLARE src text;
BEGIN
 src:=pg_get_functiondef('public.apply_corporate_commercial_due(uuid)'::regprocedure);
 EXECUTE replace(src,'FUNCTION public.apply_corporate_commercial_due(','FUNCTION public.apply_corporate_commercial_before_lifecycle(');
 src:=pg_get_functiondef('public.read_corporate_access(uuid,uuid)'::regprocedure);
 EXECUTE replace(src,'FUNCTION public.read_corporate_access(','FUNCTION public.read_corporate_access_before_lifecycle(');
 src:=pg_get_functiondef('public.manage_corporate_commercial(uuid,uuid,uuid,text,jsonb)'::regprocedure);
 EXECUTE replace(src,'FUNCTION public.manage_corporate_commercial(','FUNCTION public.manage_corporate_commercial_before_lifecycle(');
END $$;
REVOKE ALL ON FUNCTION public.apply_corporate_commercial_before_lifecycle(uuid),
 public.read_corporate_access_before_lifecycle(uuid,uuid),
 public.manage_corporate_commercial_before_lifecycle(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.apply_corporate_commercial_due(p_contract_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM public.apply_corporate_lifecycle_due(p_contract_id);
 PERFORM public.apply_corporate_commercial_before_lifecycle(p_contract_id);
END $$;
CREATE OR REPLACE FUNCTION public.read_corporate_access(p_actor_id uuid,p_contract_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE cid uuid;
BEGIN
 SELECT contract_id INTO cid FROM public.corporate_seats WHERE assigned_user_id=p_actor_id
   AND (p_contract_id IS NULL OR contract_id=p_contract_id);
 IF cid IS NOT NULL THEN PERFORM public.apply_corporate_lifecycle_due(cid); END IF;
 RETURN public.read_corporate_access_before_lifecycle(p_actor_id,p_contract_id);
END $$;
CREATE OR REPLACE FUNCTION public.manage_corporate_commercial(p_actor_id uuid,p_request_id uuid,p_contract_id uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM public.assert_access_foundation_admin(p_actor_id);
 PERFORM 1 FROM public.corporate_contracts WHERE id=p_contract_id FOR UPDATE;
 IF p_action<>'cancel' AND EXISTS(SELECT 1 FROM public.corporate_terminations WHERE contract_id=p_contract_id AND status='pending')
   AND NOT EXISTS(SELECT 1 FROM public.access_foundation_events WHERE request_id=p_request_id) THEN
   RAISE EXCEPTION 'Pending termination; cancel before commercial editing' USING ERRCODE='40001';
 END IF;
 RETURN public.manage_corporate_commercial_before_lifecycle(p_actor_id,p_request_id,p_contract_id,p_action,p_payload);
END $$;
REVOKE ALL ON FUNCTION public.apply_corporate_commercial_due(uuid),public.read_corporate_access(uuid,uuid),
 public.manage_corporate_commercial(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.apply_corporate_commercial_due(uuid),public.read_corporate_access(uuid,uuid),
 public.manage_corporate_commercial(uuid,uuid,uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
