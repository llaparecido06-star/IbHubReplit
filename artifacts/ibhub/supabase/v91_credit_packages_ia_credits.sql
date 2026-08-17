-- v91_credit_packages_ia_credits.sql
-- Adds ia_credits column to credit_packages table

ALTER TABLE credit_packages
  ADD COLUMN IF NOT EXISTS ia_credits INT NOT NULL DEFAULT 0;
