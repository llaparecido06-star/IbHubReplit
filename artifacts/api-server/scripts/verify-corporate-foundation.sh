#!/usr/bin/env bash
set -euo pipefail
# Isolated PostgreSQL fixtures only. NEVER consumes SUPABASE_DB_URL/DATABASE_URL.
root="$(cd "$(dirname "$0")/../../.." && pwd)"
tmp="$(mktemp -d /tmp/ibhub-corporate-foundation.XXXXXX)"
cleanup() { pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
initdb -D "$tmp/db" -A trust -U postgres >/dev/null
pg_ctl -D "$tmp/db" -l "$tmp/postgres.log" -o "-F -k $tmp -h '' -p 25489" -w start >/dev/null
export PGHOST="$tmp" PGPORT=25489 PGUSER=postgres PGDATABASE=postgres
psql -X -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, is_admin boolean DEFAULT false,
  plan text DEFAULT 'legacy-paid', credits integer DEFAULT 17, extras integer DEFAULT 9);
CREATE TABLE public.admin_user_roles(user_id uuid,role_id uuid);
CREATE TABLE public.admin_role_permissions(role_id uuid,permission_key text);
CREATE TABLE public.plans(id text PRIMARY KEY,name text,is_active boolean,price_cents integer,
  features text[],ai_search_credits integer,reveal_credits integer,delivery_strategy text);
INSERT INTO public.profiles(id,is_admin) VALUES ('00000000-0000-4000-8000-000000000001',true);
INSERT INTO public.profiles(id) SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(2,12) n;
INSERT INTO public.plans VALUES
 ('basico','Basic',true,14999,ARRAY['mercado:ano'],10,2,'NONE'),
 ('professional','Professional',true,24999,ARRAY['mercado:ano','mercado:trimestre'],40,10,'NONE'),
 ('empresa','Exclusive',true,37499,ARRAY['mercado:ano','mercado:trimestre'],75,20,'NONE'),
 ('executivo','Enterprise',true,74999,ARRAY['mercado:idealbi','mercado:apresentacoes'],150,30,'FULL_ACCESS');
SQL
psql -X -v ON_ERROR_STOP=1 -q -f "$root/supabase/migrations/v201_corporate_access_foundation.sql"
psql -X -v ON_ERROR_STOP=1 -q -f "$root/artifacts/api-server/src/tests/fixtures/corporate-foundation.sql"

# Real competing transactions: the unique user reservation must allow only one.
psql -X -v ON_ERROR_STOP=1 -q <<'SQL' >"$tmp/a.log" 2>&1 &
BEGIN;
SELECT public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000901','assign',
 (SELECT id FROM fixture_contracts WHERE label='race-a'),1,
 '{"seat_number":1,"user_id":"00000000-0000-4000-8000-000000000010"}');
SELECT pg_sleep(0.3);
COMMIT;
SQL
first=$!
psql -X -v ON_ERROR_STOP=1 -q <<'SQL' >"$tmp/b.log" 2>&1 &
SELECT public.manage_corporate_draft('00000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000902','assign',
 (SELECT id FROM fixture_contracts WHERE label='race-b'),1,
 '{"seat_number":1,"user_id":"00000000-0000-4000-8000-000000000010"}');
SQL
second=$!
set +e
wait "$first"; status_a=$?
wait "$second"; status_b=$?
set -e
if ! { { [ "$status_a" -eq 0 ] && [ "$status_b" -ne 0 ]; } || { [ "$status_a" -ne 0 ] && [ "$status_b" -eq 0 ]; }; }; then
  cat "$tmp/a.log" "$tmp/b.log"; exit 1
fi
psql -X -v ON_ERROR_STOP=1 -q <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM public.corporate_seats WHERE assigned_user_id='00000000-0000-4000-8000-000000000010')<>1
 OR (SELECT count(*) FROM public.access_foundation_events WHERE request_id IN
   ('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000902'))<>1
 THEN RAISE EXCEPTION 'Concurrent reservation or audit was not atomic'; END IF;
END $$;
SQL
printf 'PASS: isolated SQL fixtures, four plans, price rounding, snapshots, versions, replay, guest intent, authorization, audit rollback, ACLs and concurrent seat exclusivity; legacy profiles untouched.\n'
