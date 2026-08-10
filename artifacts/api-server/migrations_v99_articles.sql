-- v99 — Artigos (Blog do Mercado de Vinho)
-- Cria a tabela articles, flags de permissão can_post_articles e bucket de capas.
-- APLICAR MANUALMENTE EM PRODUÇÃO (mesmo fluxo das migrations anteriores).

-- ── Permissões de publicação ────────────────────────────────────────────────
ALTER TABLE public.company_pages
  ADD COLUMN IF NOT EXISTS can_post_articles boolean NOT NULL DEFAULT false;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_post_articles boolean NOT NULL DEFAULT false;

-- ── Tabela de artigos ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.articles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              text NOT NULL UNIQUE,
  title             text NOT NULL,
  summary           text,
  content           text NOT NULL,               -- HTML sanitizado no cliente web
  cover_url         text,
  tags              text[] NOT NULL DEFAULT '{}',
  read_time_minutes integer NOT NULL DEFAULT 1,
  views_count       bigint  NOT NULL DEFAULT 0,
  is_featured       boolean NOT NULL DEFAULT false,
  author_id         uuid NOT NULL,               -- auth user id do autor
  company_page_id   uuid REFERENCES public.company_pages(id) ON DELETE SET NULL,
  published_at      timestamptz,                 -- NULL = rascunho
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Apenas 1 artigo em destaque por vez
CREATE UNIQUE INDEX IF NOT EXISTS articles_one_featured_idx
  ON public.articles (is_featured) WHERE is_featured = true;

CREATE INDEX IF NOT EXISTS articles_published_at_idx ON public.articles (published_at DESC) WHERE published_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS articles_author_idx ON public.articles (author_id);
CREATE INDEX IF NOT EXISTS articles_tags_idx ON public.articles USING gin (tags);

-- ── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

-- Leitura direta: apenas artigos publicados. Rascunhos são servidos exclusivamente
-- pelo API server (service role), que resolve o aliasing profiles.id <-> user_id;
-- por isso NÃO há cláusula de autor aqui (evita semântica enganosa para contas legadas).
DROP POLICY IF EXISTS articles_read_published ON public.articles;
CREATE POLICY articles_read_published ON public.articles
  FOR SELECT TO authenticated
  USING (published_at IS NOT NULL);

-- Escrita: somente via API server (service role). Nenhuma policy de INSERT/UPDATE/DELETE.

-- ── RPC atômico de contagem de views ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.increment_article_views(p_article_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.articles SET views_count = views_count + 1 WHERE id = p_article_id;
$$;

REVOKE ALL ON FUNCTION public.increment_article_views(uuid) FROM PUBLIC;
-- Chamado apenas pelo API server (service role); nenhum GRANT adicional necessário.

-- ── Bucket de capas ─────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('article-covers', 'article-covers', true)
ON CONFLICT (id) DO NOTHING;
