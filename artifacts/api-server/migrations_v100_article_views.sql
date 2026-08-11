-- Migration v100: persistent article view deduplication
-- Replaces in-memory Map (lost on server restart) with a DB table.
-- One row per (article, viewer, day) — unique constraint prevents double-counting.

CREATE TABLE IF NOT EXISTS public.article_views (
  article_id  uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  viewer_id   text NOT NULL,   -- auth.uid of the viewer
  viewed_date date NOT NULL DEFAULT CURRENT_DATE,
  PRIMARY KEY (article_id, viewer_id, viewed_date)
);

-- Only the API service role needs access; no public/anon access.
REVOKE ALL ON public.article_views FROM PUBLIC;
GRANT ALL ON public.article_views TO service_role;

-- ─── record_article_view ────────────────────────────────────────────────────
-- Inserts a view record (one per user per day) and, only on the first insert,
-- increments the denormalized views_count on the article. Returns true when
-- the view was actually counted, false when already seen today.

CREATE OR REPLACE FUNCTION public.record_article_view(
  p_article_id uuid,
  p_viewer_id  text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rows integer;
BEGIN
  INSERT INTO public.article_views(article_id, viewer_id, viewed_date)
  VALUES (p_article_id, p_viewer_id, CURRENT_DATE)
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    UPDATE public.articles
    SET    views_count = views_count + 1
    WHERE  id = p_article_id;
  END IF;

  RETURN v_rows > 0;
END;
$$;

-- Lock down execution: only service_role (API server) may call it.
REVOKE ALL ON FUNCTION public.record_article_view(uuid, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.record_article_view(uuid, text) TO service_role;
