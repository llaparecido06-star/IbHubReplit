-- v143_ia_credit_packages_table.sql
-- Cria a tabela ia_credit_packages usada pelo admin (Créditos IA → Pacotes Avulsos)
-- e pelo endpoint GET /market-ai/ia-packages. Inclui stripe_price_id por pacote.
-- ⚠️ Aplicar manualmente no Supabase (SQL Editor) — dev e depois produção.

CREATE TABLE IF NOT EXISTS ia_credit_packages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text NOT NULL UNIQUE,
  label           text NOT NULL,
  credits         int  NOT NULL CHECK (credits > 0),
  price_brl       int  NOT NULL CHECK (price_brl >= 0),  -- em centavos
  stripe_price_id text,
  sort_order      int  NOT NULL DEFAULT 99,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Coluna stripe_price_id caso a tabela já exista sem ela
ALTER TABLE ia_credit_packages ADD COLUMN IF NOT EXISTS stripe_price_id text;

-- RLS: leitura para autenticados; escrita só via service role (API server)
ALTER TABLE ia_credit_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ia_credit_packages_read ON ia_credit_packages;
CREATE POLICY ia_credit_packages_read ON ia_credit_packages
  FOR SELECT TO authenticated USING (true);

-- Seed dos 5 pacotes IA (idempotente)
INSERT INTO ia_credit_packages (code, label, credits, price_brl, sort_order, active)
VALUES
  ('ia_20',  '20 Créditos IA',  20,  10000, 1, true),
  ('ia_30',  '30 Créditos IA',  30,  15000, 2, true),
  ('ia_50',  '50 Créditos IA',  50,  25000, 3, true),
  ('ia_100', '100 Créditos IA', 100, 50000, 4, true),
  ('ia_200', '200 Créditos IA', 200, 80000, 5, true)
ON CONFLICT (code) DO UPDATE SET
  label      = EXCLUDED.label,
  credits    = EXCLUDED.credits,
  price_brl  = EXCLUDED.price_brl,
  sort_order = EXCLUDED.sort_order;
