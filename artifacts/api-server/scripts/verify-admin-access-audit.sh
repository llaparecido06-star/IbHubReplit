#!/usr/bin/env bash
# Isolated local PostgreSQL fixtures only. Never reads a connection secret.
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
tmp="$(mktemp -d /tmp/ibhub-access-audit.XXXXXX)"
cleanup() { pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
initdb -D "$tmp/db" -A trust -U postgres >/dev/null
pg_ctl -D "$tmp/db" -l "$tmp/postgres.log" -o "-F -k $tmp -h '' -p 25487" -w start >/dev/null
export PGHOST="$tmp" PGPORT=25487 PGUSER=postgres PGDATABASE=postgres
psql -X -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, plan text DEFAULT 'fixture-paid', credits integer DEFAULT 17);
CREATE TABLE public.market_ai_access_grants(
  user_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE,
  granted_by uuid, updated_at timestamptz DEFAULT now());
INSERT INTO public.profiles(id) VALUES
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
SQL
psql -X -q -v ON_ERROR_STOP=1 -f "$root/supabase/migrations/v199_market_module_access_grants.sql"
psql -X -q -v ON_ERROR_STOP=1 -f "$root/supabase/migrations/v200_admin_module_access_audit.sql"
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE module_name text; result jsonb;
BEGIN
  FOREACH module_name IN ARRAY ARRAY['market_ai','market','presentations'] LOOP
    result := public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002', module_name, true);
    IF result->>'changed' <> 'true' THEN RAISE EXCEPTION 'grant did not change'; END IF;
    result := public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002', module_name, true);
    IF result->>'changed' <> 'false' THEN RAISE EXCEPTION 'repeat changed'; END IF;
    result := public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002', module_name, false);
    IF result->>'changed' <> 'true' THEN RAISE EXCEPTION 'revoke did not change'; END IF;
    PERFORM public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002', module_name, false);
  END LOOP;
  IF (SELECT count(*) FROM public.admin_module_access_audit) <> 12
    OR (SELECT count(*) FROM public.admin_module_access_audit WHERE NOT changed) <> 6
    OR EXISTS(SELECT 1 FROM public.market_module_access_grants)
    OR EXISTS(SELECT 1 FROM public.market_ai_access_grants) THEN
    RAISE EXCEPTION 'repeat/revoke trail mismatch';
  END IF;
END $$;
CREATE FUNCTION public.fixture_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'fixture audit failure'; END $$;
CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON public.admin_module_access_audit
  FOR EACH ROW EXECUTE FUNCTION public.fixture_reject_audit();
DO $$
DECLARE module_name text;
BEGIN
  FOREACH module_name IN ARRAY ARRAY['market_ai','market','presentations'] LOOP
    BEGIN
      PERFORM public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000002', module_name, true);
      RAISE EXCEPTION 'expected failure missing';
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM <> 'fixture audit failure' THEN RAISE; END IF;
    END;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.market_module_access_grants)
    OR EXISTS(SELECT 1 FROM public.market_ai_access_grants) THEN
    RAISE EXCEPTION 'grant persisted despite failed audit';
  END IF;
END $$;
DROP TRIGGER fixture_reject_audit ON public.admin_module_access_audit;
SET ROLE service_role;
SELECT public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002','market',true) IS NOT NULL AS service_rpc_ok;
RESET ROLE;
CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON public.admin_module_access_audit
  FOR EACH ROW EXECUTE FUNCTION public.fixture_reject_audit();
DO $$
BEGIN
  BEGIN
    PERFORM public.set_admin_module_access('00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002','market',false);
    RAISE EXCEPTION 'expected failure missing';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'fixture audit failure' THEN RAISE; END IF;
  END;
  IF NOT EXISTS(SELECT 1 FROM public.market_module_access_grants WHERE module='market')
    OR (SELECT count(*) FROM public.admin_module_access_audit) <> 13 THEN
    RAISE EXCEPTION 'failed revoke was not atomic';
  END IF;
  IF EXISTS(SELECT 1 FROM public.profiles WHERE plan <> 'fixture-paid' OR credits <> 17) THEN
    RAISE EXCEPTION 'financial state changed';
  END IF;
  IF has_function_privilege('anon','public.set_admin_module_access(uuid,uuid,text,boolean)','EXECUTE')
    OR has_function_privilege('authenticated','public.set_admin_module_access(uuid,uuid,text,boolean)','EXECUTE')
    OR has_table_privilege('authenticated','public.admin_module_access_audit','SELECT')
    OR has_table_privilege('service_role','public.admin_module_access_audit','INSERT')
    OR has_table_privilege('service_role','public.admin_module_access_audit','DELETE')
    OR has_table_privilege('service_role','public.admin_module_access_audit','UPDATE')
    OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.admin_module_access_audit'::regclass) THEN
    RAISE EXCEPTION 'audit ACL failure';
  END IF;
END $$;
DROP TRIGGER fixture_reject_audit ON public.admin_module_access_audit;
DELETE FROM public.profiles;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.admin_module_access_audit) <> 13 THEN
    RAISE EXCEPTION 'account removal erased audit';
  END IF;
END $$;
SQL
printf 'PASS: atomic grant/revoke, repeated requests, audit failures, ACLs, retained history, untouched plan/credits (isolated fixtures only).\n'
