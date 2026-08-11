-- ── Correção: policy de leitura pública para o bucket article-covers ────────
--
-- O bucket foi criado na v99 com public=true, mas o Supabase exige também uma
-- RLS policy explícita em storage.objects para que as URLs públicas funcionem.
-- Sem isso, qualquer GET em /storage/v1/object/public/article-covers/* retorna 400.
--
-- Execute este arquivo no SQL Editor do Supabase.

-- 1. Garante que o bucket existe e está marcado como público
INSERT INTO storage.buckets (id, name, public)
VALUES ('article-covers', 'article-covers', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 2. Policy de leitura anônima (necessária mesmo em buckets public=true)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'article-covers: public read'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "article-covers: public read"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'article-covers')
    $p$;
  END IF;
END $$;
