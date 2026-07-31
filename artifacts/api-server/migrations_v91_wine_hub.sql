-- v91: Wine Hub — source-agnostic wine evaluation tables
-- Creates wines (product entity) and wine_reviews (any evaluation, from any source).
-- Official sources (Revista Adega, Wine Spectator, etc.) are differentiated from
-- user reviews via is_official + source columns, not separate tables.

-- Required for trigram search on wine names
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ── wines ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wines (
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
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique product identity: same wine from the same producer in the same vintage.
-- COALESCE(safra, -1) makes the index null-safe — rows with safra IS NULL are
-- treated as safra = -1 for uniqueness purposes, so repeated imports of
-- vintage-less wines don't create duplicate records.
CREATE UNIQUE INDEX IF NOT EXISTS wines_identity_key
  ON wines (nome, produtor, COALESCE(safra, -1));

-- Lookup / filter indexes
CREATE INDEX IF NOT EXISTS wines_pais_idx       ON wines (pais);
CREATE INDEX IF NOT EXISTS wines_tipo_idx       ON wines (tipo);
CREATE INDEX IF NOT EXISTS wines_importador_idx ON wines (importador);
CREATE INDEX IF NOT EXISTS wines_safra_idx      ON wines (safra);
CREATE INDEX IF NOT EXISTS wines_nome_trgm_idx  ON wines USING gin (nome gin_trgm_ops);

ALTER TABLE wines ENABLE ROW LEVEL SECURITY;

-- Anyone (including anonymous) can read the wine catalogue
CREATE POLICY "wines_public_select" ON wines
  FOR SELECT USING (true);

-- Only admins can insert/update wine records (import via API server service-role bypasses RLS)
CREATE POLICY "wines_admin_insert" ON wines
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "wines_admin_update" ON wines
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ── wine_reviews ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wine_reviews (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wine_id       UUID NOT NULL REFERENCES wines(id) ON DELETE CASCADE,
  source        TEXT NOT NULL,            -- 'Revista Adega' | 'Wine Spectator' | user display name
  is_official   BOOLEAN NOT NULL DEFAULT false,
  source_url    TEXT,                     -- link to original review (official only)
  nota          INTEGER NOT NULL CHECK (nota BETWEEN 0 AND 100),
  resenha       TEXT,
  reviewer_id   UUID REFERENCES profiles(id) ON DELETE SET NULL,   -- NULL for official reviews
  tasting_date  DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One review per user per wine (partial: NULL reviewer_id = official, excluded)
CREATE UNIQUE INDEX IF NOT EXISTS wine_reviews_wine_reviewer_unique
  ON wine_reviews (wine_id, reviewer_id)
  WHERE reviewer_id IS NOT NULL;

-- One official review per source per wine — enforces idempotent import at DB level.
-- NOTE: partial unique indexes cannot be used as PostgREST ON CONFLICT targets;
-- the import endpoint uses DELETE + INSERT to guarantee idempotency instead.
CREATE UNIQUE INDEX IF NOT EXISTS wine_reviews_official_wine_source_unique
  ON wine_reviews (wine_id, source)
  WHERE is_official = true;

CREATE INDEX IF NOT EXISTS wine_reviews_wine_id_idx     ON wine_reviews (wine_id);
CREATE INDEX IF NOT EXISTS wine_reviews_source_idx      ON wine_reviews (source);
CREATE INDEX IF NOT EXISTS wine_reviews_is_official_idx ON wine_reviews (is_official);
CREATE INDEX IF NOT EXISTS wine_reviews_reviewer_idx    ON wine_reviews (reviewer_id);

ALTER TABLE wine_reviews ENABLE ROW LEVEL SECURITY;

-- Public read
CREATE POLICY "wine_reviews_public_select" ON wine_reviews
  FOR SELECT USING (true);

-- Authenticated users can insert their own (non-official) review
-- Official reviews are inserted server-side via service-role key (bypasses RLS)
CREATE POLICY "wine_reviews_auth_insert" ON wine_reviews
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND reviewer_id = auth.uid()
    AND is_official = false
  );

-- Users update/delete their own review; admins can touch any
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
