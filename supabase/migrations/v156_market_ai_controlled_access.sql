-- Rollout control for IA de Mercado.
-- The API uses service_role for every write; RLS protects the table from direct
-- client access and the missing-table path in code remains fail-closed.

CREATE TABLE IF NOT EXISTS public.market_ai_access_grants (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.market_ai_access_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.market_ai_access_grants FROM anon, authenticated;
GRANT ALL ON TABLE public.market_ai_access_grants TO service_role;

-- Default to pre-launch. Administrators and individual grants still work while
-- the global flag is off.
INSERT INTO public.feature_flags (key, enabled)
VALUES ('market_ai_enabled', false)
ON CONFLICT (key) DO NOTHING;