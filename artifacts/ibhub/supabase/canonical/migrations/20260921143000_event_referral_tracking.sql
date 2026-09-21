BEGIN;

CREATE TABLE IF NOT EXISTS public.event_referral_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_slug text NOT NULL,
  code text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('representative', 'ambassador')),
  owner_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_referral_links_code_format CHECK (code ~ '^[a-z0-9][a-z0-9-]{2,63}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS event_referral_links_event_code_unique
  ON public.event_referral_links(event_slug, lower(code));
CREATE INDEX IF NOT EXISTS event_referral_links_owner_idx
  ON public.event_referral_links(owner_user_id);

CREATE TABLE IF NOT EXISTS public.event_referral_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_link_id uuid NOT NULL REFERENCES public.event_referral_links(id) ON DELETE CASCADE,
  session_id text NOT NULL CHECK (char_length(session_id) BETWEEN 16 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referral_link_id, session_id)
);

CREATE INDEX IF NOT EXISTS event_referral_visits_link_created_idx
  ON public.event_referral_visits(referral_link_id, created_at DESC);

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS referral_link_id uuid
  REFERENCES public.event_referral_links(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS event_registrations_referral_link_idx
  ON public.event_registrations(referral_link_id);

ALTER TABLE public.event_referral_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_referral_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_referral_links, public.event_referral_visits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.event_referral_links, public.event_referral_visits TO service_role;

CREATE OR REPLACE FUNCTION public.create_event_registration_with_email_v2(
  p_name text,
  p_email text,
  p_whatsapp text,
  p_company text,
  p_event_slug text,
  p_email_payload jsonb,
  p_referral_code text DEFAULT NULL
) RETURNS public.event_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  result public.event_registrations;
  payload jsonb;
  resolved_referral_id uuid;
BEGIN
  IF p_referral_code IS NOT NULL THEN
    SELECT id INTO resolved_referral_id
    FROM public.event_referral_links
    WHERE event_slug = p_event_slug
      AND lower(code) = lower(trim(p_referral_code))
      AND active = true
    LIMIT 1;
  END IF;

  INSERT INTO public.event_registrations(
    name, email, whatsapp, company, event_slug, referral_link_id
  ) VALUES (
    p_name, p_email, p_whatsapp, p_company, p_event_slug, resolved_referral_id
  )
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

REVOKE ALL ON FUNCTION public.create_event_registration_with_email_v2(
  text, text, text, text, text, jsonb, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_event_registration_with_email_v2(
  text, text, text, text, text, jsonb, text
) TO service_role;

COMMIT;