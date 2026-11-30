-- Keep cumulative year-to-date observations separate from one-month snapshots.
CREATE TABLE IF NOT EXISTS public.market_ai_brasil_retail_ytd
  (LIKE public.market_ai_brasil_retail_mensal INCLUDING ALL);

-- Preserve barcode text exactly, including leading zeroes and source value "0".
ALTER TABLE public.market_ai_brasil_retail_ytd
  ALTER COLUMN "Código Barras SKU" TYPE text
  USING "Código Barras SKU"::text;

ALTER TABLE public.market_ai_brasil_retail_ytd ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.market_ai_brasil_retail_ytd FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.market_ai_brasil_retail_ytd TO service_role;

CREATE INDEX IF NOT EXISTS market_ai_brasil_retail_ytd_period_idx
  ON public.market_ai_brasil_retail_ytd ("ANO", "MÊS", "DATA");

NOTIFY pgrst, 'reload schema';
