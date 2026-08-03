-- v95: Add denominacao (Denomination of Origin / DO / AOC) column to wines
ALTER TABLE wines ADD COLUMN IF NOT EXISTS denominacao TEXT;
CREATE INDEX IF NOT EXISTS wines_denominacao_idx ON wines (denominacao);
