-- No historical backfill, invitations or program activation.
BEGIN;
CREATE FUNCTION public.enqueue_individual_guest_invitation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.individual_guest_agreements%ROWTYPE; channel text; notification_payload jsonb;
BEGIN
  IF NEW.entity_kind<>'guest' OR NEW.action<>'invite' THEN RETURN NEW; END IF;
  SELECT * INTO a FROM public.individual_guest_agreements WHERE id=NEW.entity_id;
  IF a.state IS DISTINCT FROM 'pending' OR a.version IS DISTINCT FROM NEW.version OR a.guest_user_id IS NULL THEN
    RAISE EXCEPTION 'Invitation notification state mismatch';
  END IF;
  notification_payload:=jsonb_build_object('agreement_id',a.id,'guest_user_id',a.guest_user_id,'version',a.version);
  FOREACH channel IN ARRAY ARRAY['guestInvitationEmail','guestInvitationExpo','guestInvitationWeb'] LOOP
    PERFORM public.enqueue_artifact(p_type=>channel,p_payload=>notification_payload,
      p_idempotency_key=>format('guest-invitation:%s:%s:%s',a.id,a.version,channel),
      p_priority=>0,p_max_attempts=>5,p_available_at=>clock_timestamp());
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_individual_guest_invitation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER individual_guest_invitation_outbox AFTER INSERT ON public.access_foundation_events
  FOR EACH ROW WHEN (NEW.entity_kind='guest' AND NEW.action='invite')
  EXECUTE FUNCTION public.enqueue_individual_guest_invitation();
NOTIFY pgrst,'reload schema';
COMMIT;
