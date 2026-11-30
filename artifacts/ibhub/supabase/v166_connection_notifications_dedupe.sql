-- Stop implicit follows from duplicating connection request/acceptance alerts.
-- The auto-follow remains, but its notification is suppressed whenever the
-- same pair already has a pending or accepted connection in either direction.
CREATE OR REPLACE FUNCTION public.notify_on_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.follower_id <> NEW.following_id
    AND NOT EXISTS (
      SELECT 1
      FROM public.connections c
      WHERE c.status IN ('pending', 'accepted')
        AND (
          (c.requester_id = NEW.follower_id AND c.receiver_id = NEW.following_id)
          OR
          (c.requester_id = NEW.following_id AND c.receiver_id = NEW.follower_id)
        )
    )
  THEN
    INSERT INTO public.notifications(user_id, actor_id, type, message)
    VALUES (NEW.following_id, NEW.follower_id, 'follow', 'começou a seguir você');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_on_follow() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_on_follow() TO service_role;

-- Give clients a durable event marker so acceptance is not rendered as a
-- second request, and preserve the connection ID for correct status lookup.
CREATE OR REPLACE FUNCTION public.notify_on_connection_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
    INSERT INTO public.notifications(user_id, actor_id, type, message, metadata)
    VALUES (
      NEW.requester_id,
      NEW.receiver_id,
      'connection',
      'aceitou sua solicitação de conexão',
      jsonb_build_object('connection_id', NEW.id, 'connection_event', 'accepted')
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_on_connection_accepted() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_on_connection_accepted() TO service_role;
