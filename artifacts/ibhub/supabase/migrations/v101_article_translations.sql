-- v101: article_translations table
-- Stores translated versions (title, summary, content) of articles in EN/ES/FR/IT.
-- PT is always the master stored in the articles table itself.
-- The API server (service-role) bypasses RLS; policies are defence-in-depth only.
--
-- NOTE: Apply to production via Supabase dashboard SQL editor.

CREATE TABLE IF NOT EXISTS article_translations (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID        NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  language   VARCHAR(5)  NOT NULL,
  title      TEXT        NOT NULL,
  summary    TEXT,
  content    TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT article_translations_lang_check
    CHECK (language IN ('en', 'es', 'fr', 'it')),
  CONSTRAINT article_translations_article_lang_unique
    UNIQUE (article_id, language)
);

CREATE INDEX IF NOT EXISTS article_translations_article_id_idx
  ON article_translations (article_id);

ALTER TABLE article_translations ENABLE ROW LEVEL SECURITY;

-- Anyone can read translations of published articles.
CREATE POLICY "atrans_read_published"
  ON article_translations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM articles a
      WHERE a.id = article_id AND a.published_at IS NOT NULL
    )
  );

-- Authors can manage translations for their own articles.
CREATE POLICY "atrans_author_all"
  ON article_translations FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM articles a
      JOIN profiles p ON (p.id = a.author_id OR p.user_id = a.author_id)
      WHERE a.id = article_id
        AND p.user_id = auth.uid()
    )
  );

-- Admins can manage all translations.
CREATE POLICY "atrans_admin_all"
  ON article_translations FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE (id = auth.uid() OR user_id = auth.uid())
        AND is_admin = true
    )
  );
