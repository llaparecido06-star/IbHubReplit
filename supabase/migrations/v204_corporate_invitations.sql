-- Phase 1: reservations/invitations ONLY. No activation, renewal, provider or
-- personal/corporate wallet writes. Explicit DB-first install, no backfill.
CREATE TABLE public.corporate_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.corporate_contracts(id),
  seat_number integer NOT NULL CHECK (seat_number BETWEEN 1 AND 1000),
  email text NOT NULL CHECK (email=lower(btrim(email)) AND length(email)<=320
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','cancelled')),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  recipient_user_id uuid,
  expires_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Expired pending invitations still reserve a seat until cancelled or resent.
CREATE UNIQUE INDEX corporate_invitation_live_seat ON public.corporate_invitations(contract_id,seat_number)
  WHERE state IN ('pending','accepted');
CREATE UNIQUE INDEX corporate_invitation_pending_email ON public.corporate_invitations(email) WHERE state='pending';
ALTER TABLE public.corporate_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.corporate_invitations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.corporate_invitations TO service_role;

-- Protect reservations even when the older draft RPC is called directly.
CREATE FUNCTION public.protect_corporate_invitation_seat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF EXISTS(SELECT 1 FROM public.corporate_invitations WHERE contract_id=OLD.contract_id
      AND seat_number=OLD.seat_number AND state IN ('pending','accepted')) THEN
      RAISE EXCEPTION 'Cancel invitations before removing seats' USING ERRCODE='40001';
    END IF;
    -- Historical invitations retain contract/seat evidence, even after shrinking.
    RETURN OLD;
  END IF;
  IF NEW.assigned_user_id IS DISTINCT FROM OLD.assigned_user_id THEN
    IF EXISTS(SELECT 1 FROM public.corporate_invitations WHERE contract_id=NEW.contract_id
      AND seat_number=NEW.seat_number AND state='pending') THEN
      RAISE EXCEPTION 'Pending invitation reserves this seat' USING ERRCODE='40001';
    END IF;
    IF NEW.assigned_user_id IS NULL THEN
      UPDATE public.corporate_invitations SET state='cancelled',version=version+1,updated_at=clock_timestamp()
        WHERE contract_id=NEW.contract_id AND seat_number=NEW.seat_number AND state='accepted';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.protect_corporate_invitation_seat() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER protect_corporate_invitation_seat BEFORE UPDATE OR DELETE ON public.corporate_seats
  FOR EACH ROW EXECUTE FUNCTION public.protect_corporate_invitation_seat();

-- Do not change the offer after inviting people without cancelling first.
CREATE FUNCTION public.protect_corporate_invitation_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE old_plan text;
BEGIN
  SELECT plan_snapshot->>'id' INTO old_plan FROM public.corporate_contract_revisions
    WHERE contract_id=NEW.contract_id ORDER BY version DESC LIMIT 1;
  IF old_plan IS NOT NULL AND old_plan IS DISTINCT FROM NEW.plan_snapshot->>'id'
    AND EXISTS(SELECT 1 FROM public.corporate_invitations WHERE contract_id=NEW.contract_id AND state='pending') THEN
    RAISE EXCEPTION 'Cancel invitations before changing plan' USING ERRCODE='40001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.protect_corporate_invitation_plan() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER protect_corporate_invitation_plan BEFORE INSERT ON public.corporate_contract_revisions
  FOR EACH ROW EXECUTE FUNCTION public.protect_corporate_invitation_plan();

CREATE FUNCTION public.manage_corporate_invitation(
  p_actor_id uuid,p_request_id uuid,p_action text,p_contract_id uuid,
  p_invitation_id uuid,p_expected_version integer,p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  previous public.access_foundation_events%ROWTYPE;
  c public.corporate_contracts%ROWTYPE;
  r public.corporate_contract_revisions%ROWTYPE;
  i public.corporate_invitations%ROWTYPE;
  cid uuid;
  recipient uuid;
  target_email text;
  seat integer;
  request_data jsonb;
  result_data jsonb;
  channel text;
BEGIN
  IF p_actor_id IS NULL OR p_request_id IS NULL OR p_action IS NULL
    OR p_action NOT IN ('invite','resend','cancel','accept') OR p_expected_version IS NULL
    OR p_expected_version NOT BETWEEN 1 AND 1999999999 OR p_payload IS NULL
    OR jsonb_typeof(p_payload)<>'object' THEN
    RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
  END IF;
  IF p_action<>'accept' THEN PERFORM public.assert_access_foundation_admin(p_actor_id);
  ELSIF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor_id) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  request_data:=jsonb_build_object('actor',p_actor_id,'action',p_action,'contract',p_contract_id,
    'invitation',p_invitation_id,'version',p_expected_version,'payload',p_payload);
  PERFORM pg_advisory_xact_lock(hashtextextended('access-foundation:'||p_request_id::text,0));
  SELECT * INTO previous FROM public.access_foundation_events WHERE request_id=p_request_id;
  IF FOUND THEN
    IF previous.entity_kind<>'corporate' OR previous.request IS DISTINCT FROM request_data THEN
      RAISE EXCEPTION 'Idempotency conflict' USING ERRCODE='23505';
    END IF;
    RETURN previous.result||'{"replayed":true}'::jsonb;
  END IF;
  IF p_action='invite' THEN
    IF p_contract_id IS NULL OR p_invitation_id IS NOT NULL
      OR NOT p_payload ?& ARRAY['seat_number','email']
      OR p_payload-ARRAY['seat_number','email']<>'{}'::jsonb
      OR jsonb_typeof(p_payload->'seat_number')<>'number'
      OR (p_payload->>'seat_number')!~'^[0-9]+$'
      OR (p_payload->>'seat_number')::numeric NOT BETWEEN 1 AND 1000
      OR jsonb_typeof(p_payload->'email')<>'string' THEN
      RAISE EXCEPTION 'Invalid invitation' USING ERRCODE='22023';
    END IF;
    cid:=p_contract_id;
  ELSE
    IF p_invitation_id IS NULL OR p_payload<>'{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid invitation action' USING ERRCODE='22023';
    END IF;
    SELECT contract_id INTO cid FROM public.corporate_invitations WHERE id=p_invitation_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
    IF (p_action='accept' AND p_contract_id IS NOT NULL)
      OR (p_action<>'accept' AND p_contract_id IS DISTINCT FROM cid) THEN
      RAISE EXCEPTION 'Wrong contract' USING ERRCODE='P0002';
    END IF;
  END IF;
  -- Common lock order serializes capacity, revisions, acceptance and cancellation.
  SELECT * INTO c FROM public.corporate_contracts WHERE id=cid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE='P0002'; END IF;
  IF c.state<>'draft' OR c.current_version>=2000000000
    OR (p_action<>'accept' AND c.current_version<>p_expected_version) THEN
    RAISE EXCEPTION 'Contract version conflict' USING ERRCODE='40001';
  END IF;
  SELECT * INTO STRICT r FROM public.corporate_contract_revisions
    WHERE contract_id=cid AND version=c.current_version;
  IF p_action<>'cancel' AND (r.terms->>'ends_at')::timestamptz<=clock_timestamp() THEN
    RAISE EXCEPTION 'Contract period ended' USING ERRCODE='40001';
  END IF;
  IF p_action='invite' THEN
    seat:=(p_payload->>'seat_number')::integer;
    target_email:=lower(btrim(p_payload->>'email'));
    IF length(target_email)>320 OR target_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM public.corporate_seats WHERE contract_id=cid AND seat_number=seat
      AND assigned_user_id IS NULL) THEN
      RAISE EXCEPTION 'Seat unavailable' USING ERRCODE='40001';
    END IF;
    IF (SELECT count(*) FROM auth.users u JOIN public.profiles p ON p.id=u.id
      WHERE lower(u.email)=target_email AND u.email_confirmed_at IS NOT NULL)>1 THEN
      RAISE EXCEPTION 'Ambiguous recipient' USING ERRCODE='40001';
    END IF;
    SELECT u.id INTO recipient FROM auth.users u JOIN public.profiles p ON p.id=u.id
      WHERE lower(u.email)=target_email AND u.email_confirmed_at IS NOT NULL LIMIT 1;
    IF recipient IS NOT NULL AND EXISTS(SELECT 1 FROM public.corporate_seats WHERE assigned_user_id=recipient) THEN
      RAISE EXCEPTION 'Recipient already has corporate seat' USING ERRCODE='23505';
    END IF;
    INSERT INTO public.corporate_invitations(contract_id,seat_number,email,recipient_user_id,expires_at,created_by)
      VALUES(cid,seat,target_email,recipient,least(clock_timestamp()+interval '7 days',(r.terms->>'ends_at')::timestamptz),p_actor_id)
      RETURNING * INTO i;
  ELSE
    SELECT * INTO STRICT i FROM public.corporate_invitations WHERE id=p_invitation_id FOR UPDATE;
    IF i.state<>'pending' THEN RAISE EXCEPTION 'Invitation not pending' USING ERRCODE='40001'; END IF;
    IF p_action='accept' THEN
      IF i.version<>p_expected_version OR i.expires_at<=clock_timestamp() THEN
        RAISE EXCEPTION 'Invitation expired or changed' USING ERRCODE='40001';
      END IF;
      IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor_id AND email_confirmed_at IS NOT NULL
        AND lower(email)=i.email) THEN RAISE EXCEPTION 'Wrong or unverified recipient' USING ERRCODE='42501'; END IF;
      IF EXISTS(SELECT 1 FROM public.corporate_seats WHERE assigned_user_id=p_actor_id)
        OR NOT EXISTS(SELECT 1 FROM public.corporate_seats WHERE contract_id=cid
          AND seat_number=i.seat_number AND assigned_user_id IS NULL) THEN
        RAISE EXCEPTION 'Seat conflict' USING ERRCODE='23505';
      END IF;
      UPDATE public.corporate_invitations SET state='accepted',recipient_user_id=p_actor_id,
        version=version+1,updated_at=clock_timestamp() WHERE id=i.id RETURNING * INTO i;
      UPDATE public.corporate_seats SET assigned_user_id=p_actor_id,updated_at=clock_timestamp()
        WHERE contract_id=cid AND seat_number=i.seat_number;
    ELSIF p_action='cancel' THEN
      UPDATE public.corporate_invitations SET state='cancelled',version=version+1,updated_at=clock_timestamp()
        WHERE id=i.id RETURNING * INTO i;
    ELSE
      IF i.updated_at>clock_timestamp()-interval '60 seconds' THEN
        RAISE EXCEPTION 'Wait before resending' USING ERRCODE='40001';
      END IF;
      SELECT CASE WHEN count(*)=1 THEN (array_agg(u.id))[1] ELSE NULL END INTO recipient
        FROM auth.users u JOIN public.profiles p ON p.id=u.id
        WHERE lower(u.email)=i.email AND u.email_confirmed_at IS NOT NULL;
      -- The original mailbox remains the intended recipient; never substitute another.
      UPDATE public.corporate_invitations SET version=version+1,updated_at=clock_timestamp(),
        recipient_user_id=recipient,
        expires_at=least(clock_timestamp()+interval '7 days',(r.terms->>'ends_at')::timestamptz)
        WHERE id=i.id RETURNING * INTO i;
    END IF;
  END IF;
  UPDATE public.corporate_contracts SET current_version=current_version+1,updated_at=clock_timestamp()
    WHERE id=cid RETURNING * INTO c;
  INSERT INTO public.corporate_contract_revisions(contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by)
    VALUES(cid,c.current_version,r.terms,r.plan_snapshot,r.gross_cents,r.total_cents,p_actor_id);
  result_data:=jsonb_build_object('id',cid,'version',c.current_version,'state','draft',
    'replayed',false,'invitation_id',i.id);
  INSERT INTO public.access_foundation_events(request_id,entity_kind,entity_id,actor_id,action,version,request,result)
    VALUES(p_request_id,'corporate',cid,p_actor_id,'corporate_'||p_action,c.current_version,request_data,result_data);
  IF p_action IN ('invite','resend') THEN
    FOREACH channel IN ARRAY ARRAY['corporateInvitationEmail','corporateInvitationExpo','corporateInvitationWeb'] LOOP
      PERFORM public.enqueue_artifact(p_type=>channel,
        p_payload=>jsonb_build_object('invitation_id',i.id,'version',i.version),
        p_idempotency_key=>format('corporate-invitation:%s:%s:%s',i.id,i.version,channel),
        p_priority=>0,p_max_attempts=>5,p_available_at=>clock_timestamp());
    END LOOP;
  END IF;
  RETURN result_data;
END $$;
REVOKE ALL ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb) TO service_role;

CREATE FUNCTION public.read_my_corporate_invitations(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'version',i.version,
    'company_name',r.terms->>'company_name','plan_name',r.plan_snapshot->>'name',
    'seat_number',i.seat_number,'expires_at',i.expires_at) ORDER BY i.created_at DESC,i.id),'[]'::jsonb)
  FROM public.corporate_invitations i JOIN public.corporate_contracts c ON c.id=i.contract_id
    JOIN public.corporate_contract_revisions r ON r.contract_id=c.id AND r.version=c.current_version
    JOIN auth.users u ON u.id=p_user_id AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=i.email
    JOIN public.profiles p ON p.id=u.id
  WHERE i.state='pending' AND i.expires_at>now() AND c.state='draft' AND (r.terms->>'ends_at')::timestamptz>now()
$$;
REVOKE ALL ON FUNCTION public.read_my_corporate_invitations(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_my_corporate_invitations(uuid) TO service_role;
NOTIFY pgrst,'reload schema';
