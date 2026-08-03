-- v96: Full sommelier technical card — additional fields for professional wine evaluation
-- Based on WSET/CMS standard: technical vinification data + service + food pairing

ALTER TABLE wines ADD COLUMN IF NOT EXISTS amadurecimento    TEXT;  -- ex: "12 meses em carvalho francês"
ALTER TABLE wines ADD COLUMN IF NOT EXISTS nivel_doçura      TEXT;  -- Nature / Extra Brut / Seco / Demi-Sec / Doce
ALTER TABLE wines ADD COLUMN IF NOT EXISTS potencial_guarda  TEXT;  -- ex: "Consumo imediato" / "5-10 anos"
ALTER TABLE wines ADD COLUMN IF NOT EXISTS temperatura_servico TEXT; -- ex: "14-16°C"
ALTER TABLE wines ADD COLUMN IF NOT EXISTS harmonizacao       TEXT;  -- ex: "Cordeiro, queijos curados"

CREATE INDEX IF NOT EXISTS wines_nivel_doçura_idx ON wines (nivel_doçura);
