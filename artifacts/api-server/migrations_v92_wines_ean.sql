-- v92: Add EAN/barcode column to wines table
-- EAN is the unique barcode identifier for a wine product.
-- Used to detect duplicates when users add wines to the Pontuação de Vinhos hub.

ALTER TABLE public.wines ADD COLUMN IF NOT EXISTS ean TEXT;

-- Partial unique index: only enforces uniqueness for non-null EAN values.
-- Wines without an EAN can still coexist (uniqueness falls back to nome+produtor+safra).
CREATE UNIQUE INDEX IF NOT EXISTS wines_ean_unique
  ON public.wines (ean)
  WHERE ean IS NOT NULL;