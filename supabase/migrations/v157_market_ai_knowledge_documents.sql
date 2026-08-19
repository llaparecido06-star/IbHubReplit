-- Administração dos documentos privados que alimentam o modo Ideal 360°.
-- O binário fica no App Storage; esta tabela guarda somente metadados e estado.

CREATE TABLE IF NOT EXISTS public.market_ai_knowledge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  original_name text NOT NULL CHECK (char_length(original_name) BETWEEN 1 AND 220),
  mime_type text NOT NULL CHECK (
    mime_type IN (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
  ),
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 26214400),
  object_path text NOT NULL UNIQUE CHECK (object_path LIKE '/objects/uploads/%'),
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'processing', 'ready', 'failed')),
  chunk_count integer NOT NULL DEFAULT 0 CHECK (chunk_count >= 0),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

ALTER TABLE public.knowledge_docs
  ADD COLUMN IF NOT EXISTS source_document_id uuid
  REFERENCES public.market_ai_knowledge_documents(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS market_ai_knowledge_documents_created_at_idx
  ON public.market_ai_knowledge_documents (created_at DESC);
CREATE INDEX IF NOT EXISTS knowledge_docs_source_document_id_idx
  ON public.knowledge_docs (source_document_id);

ALTER TABLE public.market_ai_knowledge_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.market_ai_knowledge_documents FROM anon, authenticated;
GRANT ALL ON TABLE public.market_ai_knowledge_documents TO service_role;