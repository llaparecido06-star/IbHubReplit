-- DB-first rollout. No backfill: old removals and their authors cannot be inferred.
-- IDs deliberately have no cascading profile FK, so account deletion cannot erase
-- the evidence. No names, emails, credentials, financial or credit data are stored.
CREATE TABLE IF NOT EXISTS public.admin_module_access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL,
  target_user_id uuid NOT NULL,
  module text NOT NULL CHECK (module IN ('market_ai', 'market', 'presentations')),
  action text NOT NULL CHECK (action IN ('grant', 'revoke')),
  changed boolean NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS admin_module_access_audit_user_module_id
  ON public.admin_module_access_audit (target_user_id, module, id DESC);
ALTER TABLE public.admin_module_access_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_module_access_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_module_access_audit TO service_role;
REVOKE ALL ON SEQUENCE public.admin_module_access_audit_id_seq FROM PUBLIC, anon, authenticated, service_role;

-- The API authenticates the actor and checks named module permissions first.
-- Serialize all three module mutations for a user, including grant-after-revoke.
-- Every successful request gets a record; duplicate requests explicitly say
-- changed=false, not that a second entitlement was granted.
CREATE OR REPLACE FUNCTION public.set_admin_module_access(
  p_actor_id uuid, p_user_id uuid, p_module text, p_enabled boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_exists boolean;
  v_event_id bigint;
BEGIN
  IF p_actor_id IS NULL OR p_user_id IS NULL OR p_enabled IS NULL
    OR p_module IS NULL OR p_module NOT IN ('market_ai', 'market', 'presentations') THEN
    RAISE EXCEPTION 'Invalid access request' USING ERRCODE = '22023';
  END IF;
  -- Validate both identities without storing personal attributes.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor_id)
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'Profile unavailable' USING ERRCODE = '23503';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('admin-module-access:' || p_user_id::text, 0));
  IF p_module = 'market_ai' THEN
    SELECT EXISTS (SELECT 1 FROM public.market_ai_access_grants WHERE user_id = p_user_id) INTO v_exists;
    IF p_enabled AND NOT v_exists THEN
      INSERT INTO public.market_ai_access_grants(user_id, granted_by, updated_at)
      VALUES (p_user_id, p_actor_id, now());
    ELSIF NOT p_enabled AND v_exists THEN
      DELETE FROM public.market_ai_access_grants WHERE user_id = p_user_id;
    END IF;
  ELSE
    SELECT EXISTS (SELECT 1 FROM public.market_module_access_grants
      WHERE user_id = p_user_id AND module = p_module) INTO v_exists;
    IF p_enabled AND NOT v_exists THEN
      INSERT INTO public.market_module_access_grants(user_id, module, granted_by, updated_at)
      VALUES (p_user_id, p_module, p_actor_id, now());
    ELSIF NOT p_enabled AND v_exists THEN
      DELETE FROM public.market_module_access_grants WHERE user_id = p_user_id AND module = p_module;
    END IF;
  END IF;
  INSERT INTO public.admin_module_access_audit(actor_id, target_user_id, module, action, changed)
    VALUES (p_actor_id, p_user_id, p_module, CASE WHEN p_enabled THEN 'grant' ELSE 'revoke' END, v_exists <> p_enabled)
    RETURNING id INTO v_event_id;
  RETURN jsonb_build_object('granted', p_enabled, 'changed', v_exists <> p_enabled, 'audit_id', v_event_id::text);
END;
$$;
REVOKE ALL ON FUNCTION public.set_admin_module_access(uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_admin_module_access(uuid, uuid, text, boolean) TO service_role;
