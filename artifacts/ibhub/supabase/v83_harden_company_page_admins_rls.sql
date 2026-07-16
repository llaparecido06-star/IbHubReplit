-- ═══════════════════════════════════════════════════════════════════════════════
-- Migration v83 — Harden company_page_admins write policies
-- ───────────────────────────────────────────────────────────────────────────────
-- Vulnerability: cpa_insert, cpa_update, and cpa_delete were authorised for ANY
-- existing admin via is_company_page_admin(), which returns true for every role
-- including 'visualizador' and 'moderador'. A low-privilege team member could
-- therefore upsert their own company_page_admins row to role='editor' and then
-- exploit v72's cp_update policy to modify company_pages content.
--
-- Fix: introduce is_company_page_editor() which requires role='editor', and use
-- it (alongside the page owner check) to guard all write policies. Only the page
-- owner or an existing editor may add, change, or remove team members.
-- Self-removal (an admin leaving voluntarily) is still permitted on cpa_delete.
--
-- Run in Supabase Dashboard → SQL Editor
-- ═══════════════════════════════════════════════════════════════════════════════


-- ── Step 1: Role-restricted membership helper ────────────────────────────────
-- Returns true only when the current user has role='editor' on the given company.
-- SECURITY DEFINER bypasses RLS to avoid the recursion problem from v63.
CREATE OR REPLACE FUNCTION public.is_company_page_editor(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_page_admins
    WHERE company_id = p_company_id
      AND user_id    = auth.uid()
      AND role       = 'editor'
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_company_page_editor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_company_page_editor(uuid) TO anon;


-- ── Step 2: Rewrite cpa_insert ───────────────────────────────────────────────
-- Only the page owner or an existing editor may add new team members.
DROP POLICY IF EXISTS "cpa_insert" ON public.company_page_admins;
CREATE POLICY "cpa_insert" ON public.company_page_admins
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.company_pages p
      WHERE p.id       = company_id
        AND p.owner_id = auth.uid()
    )
    OR public.is_company_page_editor(company_id)
  );


-- ── Step 3: Rewrite cpa_update ───────────────────────────────────────────────
-- Only the page owner or an existing editor may change a team member's role.
DROP POLICY IF EXISTS "cpa_update" ON public.company_page_admins;
CREATE POLICY "cpa_update" ON public.company_page_admins
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.company_pages p
      WHERE p.id       = company_id
        AND p.owner_id = auth.uid()
    )
    OR public.is_company_page_editor(company_id)
  );


-- ── Step 4: Rewrite cpa_delete ───────────────────────────────────────────────
-- An admin may always remove their own row (voluntary leave).
-- Only the page owner or an existing editor may remove other team members.
DROP POLICY IF EXISTS "cpa_delete" ON public.company_page_admins;
CREATE POLICY "cpa_delete" ON public.company_page_admins
  FOR DELETE USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.company_pages p
      WHERE p.id       = company_id
        AND p.owner_id = auth.uid()
    )
    OR public.is_company_page_editor(company_id)
  );


-- ── Verify ────────────────────────────────────────────────────────────────────
SELECT tablename, policyname, cmd, qual
FROM pg_policies
WHERE tablename = 'company_page_admins'
ORDER BY policyname;
