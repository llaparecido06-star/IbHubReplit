-- v143_ia_credit_packs_alignment.sql
-- Alinha o banco à documentação dos Pacotes Avulsos de Créditos IA:
--   1. credit_packages.stripe_price_id (opcional, editável pelo admin)
--   2. ai_ia_credits: rastreamento dos créditos avulsos (validade de 1 ano)
--   3. credit_purchase_log.ia_credits_granted
-- ⚠️ Aplicar manualmente no Supabase SQL Editor (dev e depois produção).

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
