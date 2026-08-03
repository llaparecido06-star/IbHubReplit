-- ============================================================
-- Migração completa: Wine Hub (v91 + v92 combinados)
-- Execute este arquivo se a tabela wines ainda não existir ou
-- se foi criada com o schema mínimo (id SERIAL, sem UUID etc.)
--
-- ATENÇÃO: o DROP CASCADE apaga wines e wine_reviews.
-- Só rode isso se ainda não houver dados que você queira manter.
-- ============================================================

-- Remove tabelas antigas caso existam com schema incorreto
DROP TABLE IF EXISTS wine_reviews CASCADE;
DROP TABLE IF EXISTS wines CASCADE;

-- Extensão para busca por trigrama (nome do vinho)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ── wines ────────────────────────────────────────────────────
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
  ean             TEXT,                          -- código de barras/EAN (v92)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Identidade do vinho: mesmo nome + produtor + safra = mesmo produto
CREATE UNIQUE INDEX wines_identity_key
  ON wines (nome, produtor, COALESCE(safra, -1));

-- EAN único (índice parcial — só aplica quando ean não é nulo)
CREATE UNIQUE INDEX wines_ean_unique
  ON wines (ean)
  WHERE ean IS NOT NULL;

-- Índices de filtro / lookup
CREATE INDEX wines_pais_idx       ON wines (pais);
CREATE INDEX wines_tipo_idx       ON wines (tipo);
CREATE INDEX wines_importador_idx ON wines (importador);
CREATE INDEX wines_safra_idx      ON wines (safra);
CREATE INDEX wines_nome_trgm_idx  ON wines USING gin (nome gin_trgm_ops);

-- RLS
ALTER TABLE wines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wines_public_select" ON wines
  FOR SELECT USING (true);

-- Inserção/atualização via API server usa service-role (bypassa RLS).
-- Esta policy cobre inserts diretos de admins pelo client.
CREATE POLICY "wines_admin_insert" ON wines
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "wines_admin_update" ON wines
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ── wine_reviews ─────────────────────────────────────────────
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

-- Uma avaliação por usuário por vinho
CREATE UNIQUE INDEX wine_reviews_wine_reviewer_unique
  ON wine_reviews (wine_id, reviewer_id)
  WHERE reviewer_id IS NOT NULL;

-- Uma avaliação oficial por fonte por vinho
CREATE UNIQUE INDEX wine_reviews_official_wine_source_unique
  ON wine_reviews (wine_id, source)
  WHERE is_official = true;

CREATE INDEX wine_reviews_wine_id_idx     ON wine_reviews (wine_id);
CREATE INDEX wine_reviews_source_idx      ON wine_reviews (source);
CREATE INDEX wine_reviews_is_official_idx ON wine_reviews (is_official);
CREATE INDEX wine_reviews_reviewer_idx    ON wine_reviews (reviewer_id);

-- RLS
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
