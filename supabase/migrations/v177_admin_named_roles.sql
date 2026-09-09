-- Named administrator roles. profiles.is_admin remains the unrestricted
-- super-admin switch and is intentionally not replaced by this model.

CREATE TABLE IF NOT EXISTS public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL CHECK (permission_key IN ('finance.read', 'finance.manage')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE IF NOT EXISTS public.admin_user_roles (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS admin_user_roles_user_id_idx ON public.admin_user_roles(user_id);
CREATE INDEX IF NOT EXISTS admin_role_permissions_key_idx ON public.admin_role_permissions(permission_key);

CREATE OR REPLACE FUNCTION public.set_admin_role_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS admin_roles_updated_at ON public.admin_roles;
CREATE TRIGGER admin_roles_updated_at BEFORE UPDATE ON public.admin_roles
FOR EACH ROW EXECUTE FUNCTION public.set_admin_role_updated_at();

ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_roles_super_admin_only ON public.admin_roles;
CREATE POLICY admin_roles_super_admin_only ON public.admin_roles
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS admin_role_permissions_super_admin_only ON public.admin_role_permissions;
CREATE POLICY admin_role_permissions_super_admin_only ON public.admin_role_permissions
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS admin_user_roles_super_admin_only ON public.admin_user_roles;
CREATE POLICY admin_user_roles_super_admin_only ON public.admin_user_roles
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true));

INSERT INTO public.admin_roles (name, description)
VALUES ('Financeiro', 'Acesso ao painel financeiro')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.admin_role_permissions (role_id, permission_key)
SELECT id, permission_key
FROM public.admin_roles
CROSS JOIN (VALUES ('finance.read'), ('finance.manage')) AS permissions(permission_key)
WHERE name = 'Financeiro'
ON CONFLICT (role_id, permission_key) DO NOTHING;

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
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) permission_key
    WHERE permission_key NOT IN ('finance.read', 'finance.manage')
  ) THEN
    RAISE EXCEPTION 'Unsupported admin permission';
  END IF;

  UPDATE public.admin_roles
  SET name = p_name, description = p_description
  WHERE id = p_role_id
  RETURNING * INTO v_role;

  IF v_role.id IS NULL THEN
    RAISE EXCEPTION 'Admin role not found';
  END IF;

  DELETE FROM public.admin_role_permissions WHERE role_id = p_role_id;
  INSERT INTO public.admin_role_permissions (role_id, permission_key)
  SELECT p_role_id, permission_key
  FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) permission_key
  ON CONFLICT (role_id, permission_key) DO NOTHING;

  RETURN v_role;
END;
$$;

REVOKE ALL ON FUNCTION public.update_admin_role(UUID, TEXT, TEXT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_admin_role(UUID, TEXT, TEXT, TEXT[]) TO service_role;