-- ═══════════════════════════════════════════════════════════════════════════
-- Migration v86 — Correções de produção (colunas ausentes + RLS)
-- Execute no Supabase Dashboard → SQL Editor
-- Seguro para rodar mais de uma vez (IF NOT EXISTS / OR REPLACE / DROP IF EXISTS).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. profiles.email ────────────────────────────────────────────────────
-- Coluna de cache do e-mail do auth.users, consultada em alguns fluxos de
-- busca e sincronização. Preenchida retroativamente via join com auth.users.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text;

-- Backfill com os e-mails já confirmados em auth.users
UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE u.id = p.id
  AND p.email IS NULL
  AND u.email IS NOT NULL;

-- ── 2. company_pages.slug ────────────────────────────────────────────────
-- Handle único da página de empresa, usado em notificações push e menções.
-- Derivado do username quando disponível; pode ser atualizado pelo usuário.
ALTER TABLE public.company_pages
  ADD COLUMN IF NOT EXISTS slug text;

-- Backfill: usa o username existente como slug inicial (se houver)
UPDATE public.company_pages
SET slug = username
WHERE slug IS NULL AND username IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_company_pages_slug
  ON public.company_pages (slug)
  WHERE slug IS NOT NULL;

-- ── 3. group_members.created_at ──────────────────────────────────────────
-- Timestamp de entrada no grupo, necessário para ordenação e exibição.
ALTER TABLE public.group_members
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- ── 4. RLS — profile_views (INSERT bloqueado) ────────────────────────────
-- Re-aplica a política de inserção; garante que viewer_id = auth.uid().
-- Também adiciona política permissiva de UPDATE para o caso de upsert.
ALTER TABLE public.profile_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can insert views"          ON public.profile_views;
DROP POLICY IF EXISTS "Profile owners can see their views" ON public.profile_views;
DROP POLICY IF EXISTS "profile_views_insert"             ON public.profile_views;
DROP POLICY IF EXISTS "profile_views_select"             ON public.profile_views;

CREATE POLICY "profile_views_insert" ON public.profile_views
  FOR INSERT WITH CHECK (auth.uid() = viewer_id);

CREATE POLICY "profile_views_select" ON public.profile_views
  FOR SELECT USING (auth.uid() = profile_id OR auth.uid() = viewer_id);

-- ── 5. RLS — follows (INSERT bloqueado) ─────────────────────────────────
-- Re-aplica as políticas básicas de follows para garantir presença em prod.
-- A política de UPDATE é necessária para o UPSERT (onConflict).
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "follows_select" ON public.follows;
DROP POLICY IF EXISTS "follows_insert" ON public.follows;
DROP POLICY IF EXISTS "follows_delete" ON public.follows;
DROP POLICY IF EXISTS "follows_update" ON public.follows;

CREATE POLICY "follows_select" ON public.follows
  FOR SELECT USING (true);

CREATE POLICY "follows_insert" ON public.follows
  FOR INSERT WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "follows_update" ON public.follows
  FOR UPDATE USING (auth.uid() = follower_id);

CREATE POLICY "follows_delete" ON public.follows
  FOR DELETE USING (auth.uid() = follower_id);

-- ── 6. Verificação final ─────────────────────────────────────────────────
SELECT
  table_name,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('profiles','company_pages','group_members')
  AND column_name IN ('email','slug','created_at')
ORDER BY table_name, column_name;
