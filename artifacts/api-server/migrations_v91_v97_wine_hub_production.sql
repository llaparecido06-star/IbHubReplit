-- ============================================================
-- Wine Hub — Migração completa de produção (v91 → v97)
-- Execute TUDO de uma vez no SQL Editor do Supabase.
-- Seguro para rodar quando as tabelas ainda NÃO existem em produção.
-- ============================================================

-- ── EXTENSÃO ─────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ── v91 + v92: wines + wine_reviews (base) ───────────────────
DROP TABLE IF EXISTS wine_reviews CASCADE;
DROP TABLE IF EXISTS wines CASCADE;

CREATE TABLE wines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome            TEXT NOT NULL,
  produtor        TEXT NOT NULL,
  safra           INTEGER,
  regiao          TEXT,
  pais            TEXT,
  tipo            TEXT CHECK (tipo IN ('Tinto','Branco','Rosé','Espumante','Espumoso')),
  teor_alcoolico  TEXT,
  importador      TEXT,
  preco_real      NUMERIC(10,2),
  ean             TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX wines_identity_key
  ON wines (nome, produtor, COALESCE(safra, -1));

CREATE UNIQUE INDEX wines_ean_unique
  ON wines (ean)
  WHERE ean IS NOT NULL;

CREATE INDEX wines_pais_idx       ON wines (pais);
CREATE INDEX wines_tipo_idx       ON wines (tipo);
CREATE INDEX wines_importador_idx ON wines (importador);
CREATE INDEX wines_safra_idx      ON wines (safra);
CREATE INDEX wines_nome_trgm_idx  ON wines USING gin (nome gin_trgm_ops);

ALTER TABLE wines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wines_public_select" ON wines
  FOR SELECT USING (true);

CREATE POLICY "wines_admin_insert" ON wines
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "wines_admin_update" ON wines
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE TABLE wine_reviews (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wine_id       UUID NOT NULL REFERENCES wines(id) ON DELETE CASCADE,
  source        TEXT NOT NULL,
  is_official   BOOLEAN NOT NULL DEFAULT false,
  source_url    TEXT,
  nota          INTEGER NOT NULL CHECK (nota BETWEEN 0 AND 100),
  resenha       TEXT,
  reviewer_id   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  tasting_date  DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX wine_reviews_wine_reviewer_unique
  ON wine_reviews (wine_id, reviewer_id)
  WHERE reviewer_id IS NOT NULL;

CREATE UNIQUE INDEX wine_reviews_official_wine_source_unique
  ON wine_reviews (wine_id, source)
  WHERE is_official = true;

CREATE INDEX wine_reviews_wine_id_idx     ON wine_reviews (wine_id);
CREATE INDEX wine_reviews_source_idx      ON wine_reviews (source);
CREATE INDEX wine_reviews_is_official_idx ON wine_reviews (is_official);
CREATE INDEX wine_reviews_reviewer_idx    ON wine_reviews (reviewer_id);

ALTER TABLE wine_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wine_reviews_public_select" ON wine_reviews
  FOR SELECT USING (true);

CREATE POLICY "wine_reviews_auth_insert" ON wine_reviews
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND reviewer_id = auth.uid()
    AND is_official = false
  );

CREATE POLICY "wine_reviews_update" ON wine_reviews
  FOR UPDATE USING (
    reviewer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "wine_reviews_delete" ON wine_reviews
  FOR DELETE USING (
    reviewer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ── v93: uva (grape variety) ──────────────────────────────────
ALTER TABLE wines ADD COLUMN IF NOT EXISTS uva TEXT;
CREATE INDEX IF NOT EXISTS wines_uva_idx ON wines (uva);

-- ── v94: tipo/cor split + Laranja ─────────────────────────────
ALTER TABLE wines ADD COLUMN IF NOT EXISTS cor TEXT;

-- Remover constraint antiga de tipo (a tabela foi recriada acima com
-- a constraint inline — mas removemos aqui por segurança)
ALTER TABLE wines DROP CONSTRAINT IF EXISTS wines_tipo_check;

ALTER TABLE wines ADD CONSTRAINT wines_tipo_check
  CHECK (tipo IS NULL OR tipo IN ('Vinho', 'Espumante', 'Champagne'));

ALTER TABLE wines ADD CONSTRAINT wines_cor_check
  CHECK (cor IS NULL OR cor IN ('Tinto', 'Branco', 'Rosé', 'Laranja'));

CREATE INDEX IF NOT EXISTS wines_cor_idx ON wines (cor);

-- ── v95: denominação de origem ────────────────────────────────
ALTER TABLE wines ADD COLUMN IF NOT EXISTS denominacao TEXT;
CREATE INDEX IF NOT EXISTS wines_denominacao_idx ON wines (denominacao);

-- ── v96: campos técnicos sommelier ────────────────────────────
ALTER TABLE wines ADD COLUMN IF NOT EXISTS amadurecimento     TEXT;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS nivel_doçura       TEXT;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS potencial_guarda   TEXT;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS temperatura_servico TEXT;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS harmonizacao        TEXT;

CREATE INDEX IF NOT EXISTS wines_nivel_doçura_idx ON wines (nivel_doçura);

-- ── v97: sensorial (wine_reviews) + barrica (wines) ───────────
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS corpo              TEXT;
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS acidez             TEXT;
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS taninos            TEXT;
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS potencial_evolucao TEXT;

ALTER TABLE wines ADD COLUMN IF NOT EXISTS barrica       BOOLEAN DEFAULT false;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS barrica_meses INTEGER;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS barrica_tipo  TEXT;

-- ============================================================
-- Verificação final: as duas tabelas devem estar visíveis.
-- ============================================================
SELECT 'wines'        AS tabela, count(*) AS linhas FROM wines
UNION ALL
SELECT 'wine_reviews' AS tabela, count(*) AS linhas FROM wine_reviews;
