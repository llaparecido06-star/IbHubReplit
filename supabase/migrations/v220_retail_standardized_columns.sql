-- Additive columns for the authorized standardized Retail datasets.
-- Keep the deployed read-model names, table identity, policies and ACLs.
ALTER TABLE public.market_brasil_retail
  ADD COLUMN IF NOT EXISTS "ID FONTE" text,
  ADD COLUMN IF NOT EXISTS "PERIODO" text,
  ADD COLUMN IF NOT EXISTS "DATA" text,
  ADD COLUMN IF NOT EXISTS "REGIAO" text,
  ADD COLUMN IF NOT EXISTS "DOC" text,
  ADD COLUMN IF NOT EXISTS "UVA" text,
  ADD COLUMN IF NOT EXISTS "TIPO ESPUMANTE" text,
  ADD COLUMN IF NOT EXISTS "FORMATO EMBALAGEM" text;

ALTER TABLE public.market_ai_brasil_retail_mensal
  ADD COLUMN IF NOT EXISTS "DATA" text,
  ADD COLUMN IF NOT EXISTS "REGIAO" text,
  ADD COLUMN IF NOT EXISTS "DOC" text,
  ADD COLUMN IF NOT EXISTS "FORMATO_EMBALAGEM" text;

-- This deployed table is published by supabase_realtime but has no primary key.
-- Retain the publication; full old-row identity permits authorized snapshot
-- replacement without disabling replication or assuming an invented unique key.
ALTER TABLE public.market_ai_brasil_retail_mensal REPLICA IDENTITY FULL;

NOTIFY pgrst, 'reload schema';
