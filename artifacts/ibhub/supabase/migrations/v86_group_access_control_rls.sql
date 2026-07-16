-- ============================================================
-- v86 — Group and Chat Access Control: tighten RLS
--
-- Fixes two authorization weaknesses:
--
-- 1. gm_insert (group_members INSERT) was WITH CHECK (auth.uid() IS NOT NULL),
--    meaning any authenticated user could insert arbitrary membership rows
--    (any role, any group). This is replaced with a policy that:
--    - Restricts inserts to the caller's own user_id (user_id = auth.uid())
--    - Limits direct client inserts to open ('aberto') groups only
--    - Restricts direct client inserts to the 'member' role only
--    Closed/restricted group memberships (pending, moderator, admin, etc.)
--    are always written via supabaseAdmin (service-role) in the API server,
--    which bypasses RLS — so tightening this policy does not break those flows.
--
-- 2. groups_insert was WITH CHECK (auth.uid() IS NOT NULL), allowing any
--    authenticated user to create a group with any owner_id. This is replaced
--    with a policy that enforces owner_id = auth.uid().
--
-- All DROPs use IF EXISTS → idempotent.
-- ============================================================

-- ─── group_members: gm_insert ──────────────────────────────
DROP POLICY IF EXISTS gm_insert ON public.group_members;
CREATE POLICY gm_insert ON public.group_members
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND role = 'member'
    AND EXISTS (
      SELECT 1
      FROM public.groups g
      WHERE g.id = group_id
        AND g.access = 'aberto'
    )
  );

-- ─── groups: groups_insert ─────────────────────────────────
DROP POLICY IF EXISTS groups_insert ON public.groups;
CREATE POLICY groups_insert ON public.groups
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND owner_id = auth.uid()
  );
