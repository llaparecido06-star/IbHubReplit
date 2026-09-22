-- Expose the recipient language to non-admin transactional email jobs.
-- Changing a function's table return type requires dropping it first.

DROP FUNCTION IF EXISTS public.get_welcome_pending(integer);
CREATE FUNCTION public.get_welcome_pending(p_limit int DEFAULT 100)
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  username text,
  plan text,
  created_at timestamptz,
  lang text
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, u.email, p.full_name, p.username, p.plan, p.created_at, p.lang
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE u.email_confirmed_at IS NOT NULL
    AND p.welcome_email_sent_at IS NULL
    AND u.email IS NOT NULL
  ORDER BY u.email_confirmed_at ASC
  LIMIT p_limit;
$$;
REVOKE ALL ON FUNCTION public.get_welcome_pending(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_welcome_pending(int) TO service_role;

DROP FUNCTION IF EXISTS public.get_digest_recipients();
CREATE FUNCTION public.get_digest_recipients()
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  username text,
  plan text,
  created_at timestamptz,
  brevo_contact_synced_at timestamptz,
  lang text
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, u.email, p.full_name, p.username, p.plan, p.created_at,
         p.brevo_contact_synced_at, p.lang
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE u.email_confirmed_at IS NOT NULL
    AND p.notif_email IS TRUE
    AND COALESCE(p.is_banned, false) = false
    AND u.email IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.get_digest_recipients() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_digest_recipients() TO service_role;