-- v92: PDF attachments in feed posts
-- Adds pdf_url and pdf_name to posts table + creates post-pdfs storage bucket

ALTER TABLE posts ADD COLUMN IF NOT EXISTS pdf_url  text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS pdf_name text;

-- Create post-pdfs storage bucket (50 MB limit, PDF only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('post-pdfs', 'post-pdfs', true, 52428800, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- RLS: authenticated users can upload to their own folder
CREATE POLICY "post-pdfs: upload own folder"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'post-pdfs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- RLS: public read access
CREATE POLICY "post-pdfs: public read"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'post-pdfs');

-- RLS: users can delete their own files
CREATE POLICY "post-pdfs: delete own files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'post-pdfs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
