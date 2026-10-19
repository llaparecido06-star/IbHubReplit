-- Independent, additive module grants. Removing a grant restores plan rules;
-- it never cancels a subscription, changes credits or removes paid entitlements.
CREATE TABLE IF NOT EXISTS public.market_module_access_grants (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('market', 'presentations')),
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, module)
);
ALTER TABLE public.market_module_access_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_module_access_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.market_module_access_grants TO service_role;
