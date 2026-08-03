-- v93: Add grape variety (uva) column to wines table
-- Allows storing and searching wines by grape variety (e.g. "Cabernet Sauvignon", "Merlot").
-- Free-text field — can hold multiple varieties separated by comma.

ALTER TABLE wines ADD COLUMN IF NOT EXISTS uva TEXT;

CREATE INDEX IF NOT EXISTS wines_uva_idx ON wines (uva);
