BEGIN;

-- Read-only contact export. Auth emails are joined in the database so exporting
-- all contacts does not require a fragile full scan of the Auth Admin HTTP API.
CREATE OR REPLACE FUNCTION public.admin_crm_export_contacts(
  p_search text DEFAULT NULL,
  p_plan text DEFAULT NULL,
  p_account text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_period_days integer DEFAULT NULL,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 500
)
RETURNS SETOF jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
SET statement_timeout = '20s'
AS $function$
  SELECT jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'username', p.username,
    'email', u.email, 'created_at', p.created_at,
    'phone', COALESCE(NULLIF(p.phone, ''), NULLIF(u.phone, '')),
    'areas_of_expertise', p.areas_of_expertise,
    'plan', COALESCE(pl.name, p.plan, 'Gratuito'), 'plan_id', p.plan,
    'company', p.company, 'position', p.position, 'country', p.country,
    'lang', p.lang, 'is_admin', COALESCE(p.is_admin, false),
    'is_banned', COALESCE(p.is_banned, false),
    'is_shadowbanned', COALESCE(p.is_shadowbanned, false),
    'courtesy_until', p.courtesy_until
  )
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = COALESCE(p.user_id, p.id)
  LEFT JOIN public.plans pl ON pl.id::text = p.plan
  WHERE COALESCE(p.username, '') NOT ILIKE 'campanha_%'
    AND COALESCE(p.full_name, '') NOT ILIKE '[Campanha]%'
    AND (NULLIF(p_search, '') IS NULL
      OR strpos(lower(COALESCE(p.full_name, '')), lower(p_search)) > 0
      OR strpos(lower(COALESCE(p.username, '')), lower(p_search)) > 0
      OR strpos(lower(COALESCE(u.email, '')), lower(p_search)) > 0)
    AND (NULLIF(p_plan, '') IS NULL OR p.plan = p_plan)
    AND (NULLIF(p_account, '') IS NULL
      OR (p_account = 'admin' AND COALESCE(p.is_admin, false))
      OR (p_account = 'regular' AND NOT COALESCE(p.is_admin, false)))
    AND (NULLIF(p_status, '') IS NULL
      OR (p_status = 'active' AND NOT COALESCE(p.is_banned, false) AND NOT COALESCE(p.is_shadowbanned, false))
      OR (p_status = 'banned' AND COALESCE(p.is_banned, false))
      OR (p_status = 'shadowbanned' AND COALESCE(p.is_shadowbanned, false)))
    AND (p_period_days IS NULL OR p.created_at >= CURRENT_TIMESTAMP - make_interval(days => p_period_days))
    AND (p_cursor_id IS NULL
      OR (COALESCE(p.created_at, '-infinity'::timestamptz), p.id)
        < (COALESCE(p_cursor_created_at, '-infinity'::timestamptz), p_cursor_id))
  ORDER BY p.created_at DESC NULLS LAST, p.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000);
$function$;

REVOKE ALL ON FUNCTION public.admin_crm_export_contacts(
  text, text, text, text, integer, timestamptz, uuid, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_crm_export_contacts(
  text, text, text, text, integer, timestamptz, uuid, integer
) TO service_role;

COMMIT;