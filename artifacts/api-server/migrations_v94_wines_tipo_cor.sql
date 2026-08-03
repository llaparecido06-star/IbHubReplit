-- v94: Split wines.tipo into tipo (Vinho/Espumante/Champagne) + cor (Tinto/Branco/Rosé/Laranja)
--
-- Antes: tipo IN ('Tinto','Branco','Rosé','Espumante','Espumoso')
-- Depois:
--   tipo IN ('Vinho','Espumante','Champagne')          — categoria do produto
--   cor  IN ('Tinto','Branco','Rosé','Laranja')        — cor do vinho (nulo para espumantes/champagnes)

-- 1. Adicionar coluna cor
ALTER TABLE wines ADD COLUMN IF NOT EXISTS cor TEXT;

-- 2. Migrar dados existentes ANTES de adicionar constraints
UPDATE wines SET cor = tipo, tipo = 'Vinho'     WHERE tipo IN ('Tinto', 'Branco', 'Rosé');
UPDATE wines SET                tipo = 'Espumante' WHERE tipo = 'Espumoso';
-- Champagne: não havia entrada anterior, nada a migrar

-- 3. Remover constraint antiga
ALTER TABLE wines DROP CONSTRAINT IF EXISTS wines_tipo_check;

-- 4. Adicionar novas constraints
ALTER TABLE wines ADD CONSTRAINT wines_tipo_check
  CHECK (tipo IS NULL OR tipo IN ('Vinho', 'Espumante', 'Champagne'));

ALTER TABLE wines ADD CONSTRAINT wines_cor_check
  CHECK (cor IS NULL OR cor IN ('Tinto', 'Branco', 'Rosé'));

-- 5. Índice para filtro por cor
CREATE INDEX IF NOT EXISTS wines_cor_idx ON wines (cor);
