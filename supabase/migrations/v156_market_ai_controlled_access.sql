-- v156_market_ai_controlled_access.sql
-- Lançamento controlado da IA de Mercado:
--   1) convidados individuais durante o pré-lançamento
--   2) chave global para abrir a todos sem novo deploy

CREATE TABLE IF NOT EXISTS public.market_ai_access_grants (
  user_id      UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_market_ai_access_grants_granted_by
  ON public.market_ai_access_grants(granted_by);

ALTER TABLE public.market_ai_access_grants ENABLE ROW LEVEL SECURITY;

-- A lista de convidados contém decisões administrativas e não deve ser
-- consultada ou alterada diretamente pelos clientes.
REVOKE ALL ON TABLE public.market_ai_access_grants FROM PUBLIC;
REVOKE ALL ON TABLE public.market_ai_access_grants FROM anon;
REVOKE ALL ON TABLE public.market_ai_access_grants FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.market_ai_access_grants TO service_role;

-- OFF por padrão: aplicar a migração nunca lança a funcionalidade sozinho.
INSERT INTO public.feature_flags (key, enabled, updated_at)
VALUES ('market_ai_enabled', FALSE, NOW())
ON CONFLICT (key) DO NOTHING;