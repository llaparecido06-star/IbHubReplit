-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration v84 — Grant EXECUTE on is_company_page_admin() to anon + authenticated
-- ───────────────────────────────────────────────────────────────────────────────
-- Why: the cpa_select RLS policy on company_page_admins (v63) calls the
-- SECURITY DEFINER helper public.is_company_page_admin(uuid). v54 granted EXECUTE
-- to `authenticated` only. Any request that reaches that policy WITHOUT a valid
-- user JWT runs as the `anon` role and throws:
--     42501  "permission denied for function is_company_page_admin"
-- supabase-js swallows that error, so the client silently gets zero rows from
-- company_page_admins — making admin/editor company pages disappear (while owned
-- pages still load, because company_pages.cp_select = USING(true)). This is the
-- asymmetry behind "the page only shows for the owner, not the admin".
--
-- Fix: also grant EXECUTE to anon. The function only checks auth.uid() (NULL for
-- anon → always returns false), so exposing it to anon leaks nothing.
-- Idempotent — safe to run multiple times.
--
-- Run in Supabase Dashboard → SQL Editor.
-- ═══════════════════════════════════════════════════════════════════════════════

GRANT EXECUTE ON FUNCTION public.is_company_page_admin(uuid) TO anon, authenticated;

-- Verify (anon + authenticated should appear in proacl)
SELECT proname, proacl
FROM pg_proc
WHERE proname = 'is_company_page_admin';
