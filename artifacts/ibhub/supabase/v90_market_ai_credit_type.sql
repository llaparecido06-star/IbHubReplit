-- v90_market_ai_credit_type.sql
-- Adds 'market_ia' to the credit_type constraint in ai_credit_usage_log.
-- IMPORTANTE: mantém os valores originais 'ai_search' e 'bi_reveal' (produzidos
-- pelo código atual). Uma versão anterior deste arquivo os trocava por
-- 'search'/'reveal' — se essa versão já foi aplicada, este script corrige.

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
