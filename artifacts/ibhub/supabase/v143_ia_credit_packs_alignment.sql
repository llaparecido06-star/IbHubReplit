-- v143_ia_credit_packs_alignment.sql
-- Alinha o banco à documentação dos Pacotes Avulsos de Créditos IA:
--   1. credit_packages.stripe_price_id (opcional, editável pelo admin)
--   2. ai_ia_credits: rastreamento dos créditos avulsos (validade de 1 ano)
--   3. credit_purchase_log.ia_credits_granted
-- ⚠️ Aplicar manualmente no Supabase SQL Editor (dev e depois produção).
-- ⚠️ Ordem: aplicar v143 ANTES de v142 (v142 semeia os pacotes IA nesta tabela).

-- 0. Tabelas-base (podem não existir se a migração original nunca foi aplicada)
CREATE TABLE IF NOT EXISTS credit_packages (
  id                 TEXT        PRIMARY KEY,
  label              TEXT        NOT NULL,
  ai_credits         INTEGER     NOT NULL DEFAULT 0,
  revelation_credits INTEGER     NOT NULL DEFAULT 0,
  price_brl          INTEGER     NOT NULL,   -- centavos, ex.: 10000 = R$100,00
  stripe_price_id    TEXT,
  active             BOOLEAN     NOT NULL DEFAULT true,
  sort_order         INTEGER     NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE credit_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can read active credit packages" ON credit_packages;
CREATE POLICY "Public can read active credit packages"
  ON credit_packages FOR SELECT
  USING (active = true);

CREATE TABLE IF NOT EXISTS credit_purchase_log (
  id                  BIGSERIAL   PRIMARY KEY,
  checkout_session_id TEXT        NOT NULL UNIQUE,  -- Stripe cs_xxx ou rc_<txn>
  user_id             UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credited_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE credit_purchase_log ENABLE ROW LEVEL SECURITY;
-- Sem policies: somente o service role (API server) acessa esta tabela.

-- Saldo de créditos IA (normalmente criado pela v89 — incluído aqui por segurança)
CREATE TABLE IF NOT EXISTS ai_ia_credits (
  user_id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  credits_remaining INT NOT NULL DEFAULT 0,
  credits_total     INT NOT NULL DEFAULT 0,
  period_start      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE ai_ia_credits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own ia credits" ON ai_ia_credits;
CREATE POLICY "Users can view own ia credits"
  ON ai_ia_credits FOR SELECT
  USING (auth.uid() = user_id);

-- 1. Coluna opcional de Stripe Price ID por pacote
ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS stripe_price_id TEXT;

-- 2. Créditos avulsos: quantidade e expiração (1 ano após a compra)
ALTER TABLE ai_ia_credits ADD COLUMN IF NOT EXISTS one_time_credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_ia_credits ADD COLUMN IF NOT EXISTS one_time_credits_expires_at TIMESTAMPTZ;

-- 3. Registro de créditos IA concedidos por compra
ALTER TABLE credit_purchase_log ADD COLUMN IF NOT EXISTS ia_credits_granted INTEGER DEFAULT 0;

-- 4. RPCs atômicos para evitar corrida de leitura-modificação-escrita
--    (concessão de avulsos e consumo de crédito no chat)
CREATE OR REPLACE FUNCTION grant_one_time_ia_credits(p_user_id UUID, p_qty INT)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE ai_ia_credits SET
    credits_remaining           = credits_remaining + p_qty,
    one_time_credits            = one_time_credits + p_qty,
    one_time_credits_expires_at = NOW() + INTERVAL '1 year',
    updated_at                  = NOW()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ai_ia_credits row missing for user %', p_user_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION grant_one_time_ia_credits(UUID, INT) FROM PUBLIC;

CREATE OR REPLACE FUNCTION consume_ia_credit(p_user_id UUID)
RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_remaining INT;
BEGIN
  -- Decremento condicional atômico; avulsos são clampados ao novo saldo
  UPDATE ai_ia_credits SET
    credits_remaining = credits_remaining - 1,
    one_time_credits  = LEAST(one_time_credits, credits_remaining - 1),
    updated_at        = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING credits_remaining INTO v_remaining;

  IF v_remaining IS NULL THEN
    RETURN -1; -- sem créditos (ou linha inexistente)
  END IF;
  RETURN v_remaining;
END;
$$;
REVOKE ALL ON FUNCTION consume_ia_credit(UUID) FROM PUBLIC;
