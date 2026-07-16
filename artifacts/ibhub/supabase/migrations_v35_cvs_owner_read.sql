-- ============================================================
-- v35 — Restrict CV read access to owner only + ensure bucket is private
--
-- Prior policies (v34) allowed any authenticated user to read
-- any CV in the bucket, and in one migration path the bucket
-- was created with public = true (internet-accessible).
--
-- This migration:
--   1. Ensures the cvs bucket is NOT public.
--   2. Drops both prior SELECT policy variants.
--   3. Creates an owner-only SELECT policy.
--
-- Company access to applicant CVs must go through a server-side
-- API endpoint that verifies the requesting company owns the
-- corresponding job application record.
--
-- Upload path convention (client-side):
--   supabase.storage.from('cvs').upload(`cvs/<userId>/<file>`, ...)
--   → object name = 'cvs/<userId>/<file>'
--   → storage.foldername(name) = ARRAY['cvs', '<userId>']
--   → index [2] = userId
-- ============================================================

-- 1. Ensure the cvs bucket is private
UPDATE storage.buckets
SET public = false
WHERE id = 'cvs';

-- 2. Drop both prior variants of the read policy (either may be live)
DROP POLICY IF EXISTS "cvs_select"    ON storage.objects;
DROP POLICY IF EXISTS "cvs_auth_read" ON storage.objects;

-- 3. Owner-only read: only the uploader can download their own CV
CREATE POLICY "cvs_owner_read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'cvs'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );
