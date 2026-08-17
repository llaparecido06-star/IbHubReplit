-- v90_market_ai_credit_type.sql
-- Adds 'market_ia' to the credit_type constraint in ai_credit_usage_log

DO $$
BEGIN
  -- Only alter if the constraint exists
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ai_credit_usage_log' AND constraint_name = 'ai_credit_usage_log_credit_type_check'
  ) THEN
    ALTER TABLE ai_credit_usage_log DROP CONSTRAINT ai_credit_usage_log_credit_type_check;
    ALTER TABLE ai_credit_usage_log ADD CONSTRAINT ai_credit_usage_log_credit_type_check
      CHECK (credit_type IN ('search', 'reveal', 'market_ia'));
  END IF;
END $$;
