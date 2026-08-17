-- v142_ia_credit_packages.sql
-- Desativa pacotes antigos (não IA); insere os 5 pacotes de IA de Mercado;
-- trigger de referral concede 5 créditos IA.

-- Garantir coluna ia_credits
ALTER TABLE credit_packages ADD COLUMN IF NOT EXISTS ia_credits INT NOT NULL DEFAULT 0;

-- Inserir pacotes IA (idempotente via ON CONFLICT)
INSERT INTO credit_packages (id, label, ai_credits, revelation_credits, ia_credits, price_brl, sort_order)
VALUES
  ('ia_20',  '20 Créditos IA',  0, 0, 20,  10000, 10),
  ('ia_30',  '30 Créditos IA',  0, 0, 30,  15000, 11),
  ('ia_50',  '50 Créditos IA',  0, 0, 50,  25000, 12),
  ('ia_100', '100 Créditos IA', 0, 0, 100, 50000, 13),
  ('ia_200', '200 Créditos IA', 0, 0, 200, 80000, 14)
ON CONFLICT (id) DO UPDATE SET
  label             = EXCLUDED.label,
  ia_credits        = EXCLUDED.ia_credits,
  price_brl         = EXCLUDED.price_brl,
  sort_order        = EXCLUDED.sort_order;

-- Trigger: concede 5 créditos IA ao indicador quando novo perfil é criado
CREATE OR REPLACE FUNCTION grant_ia_credits_on_referral()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_referrer_id UUID;
BEGIN
  -- Find referrer from referrals table
  SELECT referrer_id INTO v_referrer_id
  FROM referrals
  WHERE referred_id = NEW.id
  LIMIT 1;

  IF v_referrer_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Upsert ia_credits for referrer
  INSERT INTO ai_ia_credits (user_id, credits_remaining, credits_total, period_start)
  VALUES (v_referrer_id, 5, 5, NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    credits_remaining = ai_ia_credits.credits_remaining + 5,
    updated_at        = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_referral_grant_ia_credits ON profiles;
CREATE TRIGGER on_referral_grant_ia_credits
  AFTER INSERT ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION grant_ia_credits_on_referral();

-- Grant execute on SECURITY DEFINER function to authenticated
REVOKE ALL ON FUNCTION grant_ia_credits_on_referral() FROM PUBLIC;
