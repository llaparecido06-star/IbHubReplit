-- v90_market_ai_credit_type.sql
-- Adds 'market_ia' to the credit_type constraint in ai_credit_usage_log.
-- IMPORTANTE: mantém os valores originais 'ai_search' e 'bi_reveal' (produzidos
-- pelo código atual). Uma versão anterior deste arquivo os trocava por
-- 'search'/'reveal' — se essa versão já foi aplicada, este script corrige.

-- Tabela-base (normalmente criada pela v82 — incluída aqui por segurança
-- para bancos onde a v82 nunca foi aplicada)
CREATE TABLE IF NOT EXISTS public.ai_credit_usage_log (
  id           uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credit_type  text        NOT NULL,
  credits_used integer     NOT NULL DEFAULT 1,
  created_at   timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS ai_credit_usage_log_created_at_idx
  ON public.ai_credit_usage_log (created_at DESC);
CREATE INDEX IF NOT EXISTS ai_credit_usage_log_user_idx
  ON public.ai_credit_usage_log (user_id, created_at DESC);

ALTER TABLE public.ai_credit_usage_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_credit_usage_log_no_access" ON public.ai_credit_usage_log;
CREATE POLICY "ai_credit_usage_log_no_access" ON public.ai_credit_usage_log
  FOR ALL USING (false) WITH CHECK (false);

DO $$
BEGIN
  -- Only alter if the constraint exists
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ai_credit_usage_log' AND constraint_name = 'ai_credit_usage_log_credit_type_check'
  ) THEN
    ALTER TABLE ai_credit_usage_log DROP CONSTRAINT ai_credit_usage_log_credit_type_check;
  END IF;
  ALTER TABLE ai_credit_usage_log ADD CONSTRAINT ai_credit_usage_log_credit_type_check
    CHECK (credit_type IN ('ai_search', 'bi_reveal', 'market_ia'));
END $$;
