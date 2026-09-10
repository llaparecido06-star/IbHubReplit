-- Safety fixes for the transactional outbox.  This migration deliberately
-- follows 20260910193001_artifact_queue.sql and does not modify that file.

CREATE OR REPLACE FUNCTION public.claim_artifacts(
  p_owner uuid, p_limit integer DEFAULT 1, p_lease_seconds integer DEFAULT 300
) RETURNS SETOF public.artifact_queue
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  -- A lease expiring after the final attempt is a permanent failure, not a
  -- new opportunity to run the same work.
  UPDATE public.artifact_queue
     SET status = 'dead',
         lease_owner = NULL,
         lease_expires_at = NULL,
         last_error = COALESCE(last_error, 'maximum attempts exceeded'),
         updated_at = now()
   WHERE status = 'running'
     AND lease_expires_at <= now()
     AND attempts >= max_attempts;

  UPDATE public.artifact_queue
     SET status = 'pending',
         lease_owner = NULL,
         lease_expires_at = NULL,
         updated_at = now()
   WHERE status = 'running'
     AND lease_expires_at <= now()
     AND attempts < max_attempts;

  RETURN QUERY
  WITH picked AS (
    SELECT id
      FROM public.artifact_queue
     WHERE status = 'pending'
       AND available_at <= now()
       AND attempts < max_attempts
     ORDER BY priority DESC, created_at
     FOR UPDATE SKIP LOCKED
     LIMIT greatest(p_limit, 0)
  )
  UPDATE public.artifact_queue q
     SET status = 'running',
         attempts = q.attempts + 1,
         lease_owner = p_owner,
         lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 1)),
         updated_at = now()
    FROM picked
   WHERE q.id = picked.id
  RETURNING q.*;
END
$$;

REVOKE ALL ON FUNCTION public.claim_artifacts(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_artifacts(uuid, integer, integer) TO service_role;

-- Insert an event registration and its confirmation email in one transaction.
-- registrationId is filled after the sequence-backed registration row exists.
CREATE OR REPLACE FUNCTION public.create_event_registration_with_email(
  p_name text,
  p_email text,
  p_whatsapp text,
  p_company text,
  p_event_slug text,
  p_email_payload jsonb
) RETURNS public.event_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  result public.event_registrations;
  payload jsonb;
BEGIN
  INSERT INTO public.event_registrations(name, email, whatsapp, company, event_slug)
  VALUES (p_name, p_email, p_whatsapp, p_company, p_event_slug)
  RETURNING * INTO result;

  payload := jsonb_set(
    p_email_payload,
    '{registrationId}',
    to_jsonb(result.id::text),
    true
  );
  PERFORM public.enqueue_artifact(
    'transactionalEmailJob',
    payload,
    'eventRegistration:' || result.id::text
  );
  RETURN result;
END
$$;

REVOKE ALL ON FUNCTION public.create_event_registration_with_email(text, text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_event_registration_with_email(text, text, text, text, text, jsonb)
  TO service_role;

-- Claiming and enqueueing are one transaction, so a process crash cannot leave
-- welcome_email_sent_at set without a durable outbox row.
CREATE OR REPLACE FUNCTION public.claim_welcome_email(
  p_profile_id uuid,
  p_email_payload jsonb,
  p_idempotency_key text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
     SET welcome_email_sent_at = now()
   WHERE id = p_profile_id
     AND welcome_email_sent_at IS NULL;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM public.enqueue_artifact(
    'transactionalEmailJob', p_email_payload, p_idempotency_key
  );
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION public.claim_welcome_email(uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_welcome_email(uuid, jsonb, text)
  TO service_role;