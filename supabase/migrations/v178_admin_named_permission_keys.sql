-- Expand named admin permissions to cover every selectable admin tab.
-- This migration is transactional; the constraint and RPC allowlist change
-- together so roles can never temporarily contain unsupported keys.

ALTER TABLE public.admin_role_permissions
  DROP CONSTRAINT IF EXISTS admin_role_permissions_permission_key_check;

ALTER TABLE public.admin_role_permissions
  ADD CONSTRAINT admin_role_permissions_permission_key_check CHECK (permission_key IN (
    'admin.dashboard', 'admin.logs', 'admin.momentos', 'admin.eventos',
    'admin.marketplace', 'admin.wine_import', 'admin.market',
    'admin.market_ai_credits', 'admin.market_ai', 'admin.market_ai_audit',
    'admin.market_ai_feedback', 'admin.companies_feed', 'admin.articles',
    'admin.presentation_slides', 'admin.publications', 'admin.moderation',
    'admin.campaigns', 'admin.crm_users', 'admin.event_registrations',
    'admin.crm_companies', 'admin.badges', 'admin.referrals',
    'finance.read', 'finance.manage', 'admin.plan_builder',
    'admin.enterprise_leads', 'admin.communication', 'admin.settings'
  ));

CREATE OR REPLACE FUNCTION public.update_admin_role(
  p_role_id UUID,
  p_name TEXT,
  p_description TEXT,
  p_permissions TEXT[]
)
RETURNS public.admin_roles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.admin_roles;
  v_permissions TEXT[] := COALESCE(p_permissions, ARRAY[]::TEXT[]);
BEGIN
  IF 'finance.manage' = ANY(v_permissions) AND NOT 'finance.read' = ANY(v_permissions) THEN
    v_permissions := array_append(v_permissions, 'finance.read');
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_permissions) permission_key
    WHERE permission_key NOT IN (
      'admin.dashboard', 'admin.logs', 'admin.momentos', 'admin.eventos',
      'admin.marketplace', 'admin.wine_import', 'admin.market',
      'admin.market_ai_credits', 'admin.market_ai', 'admin.market_ai_audit',
      'admin.market_ai_feedback', 'admin.companies_feed', 'admin.articles',
      'admin.presentation_slides', 'admin.publications', 'admin.moderation',
      'admin.campaigns', 'admin.crm_users', 'admin.event_registrations',
      'admin.crm_companies', 'admin.badges', 'admin.referrals',
      'finance.read', 'finance.manage', 'admin.plan_builder',
      'admin.enterprise_leads', 'admin.communication', 'admin.settings'
    )
  ) THEN
    RAISE EXCEPTION 'Unsupported admin permission';
  END IF;

  UPDATE public.admin_roles
  SET name = p_name, description = p_description
  WHERE id = p_role_id
  RETURNING * INTO v_role;
  IF v_role.id IS NULL THEN RAISE EXCEPTION 'Admin role not found'; END IF;

  DELETE FROM public.admin_role_permissions WHERE role_id = p_role_id;
  INSERT INTO public.admin_role_permissions (role_id, permission_key)
  SELECT p_role_id, permission_key
  FROM unnest(v_permissions) permission_key
  ON CONFLICT (role_id, permission_key) DO NOTHING;
  RETURN v_role;
END;
$$;

REVOKE ALL ON FUNCTION public.update_admin_role(UUID, TEXT, TEXT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_admin_role(UUID, TEXT, TEXT, TEXT[]) TO service_role;