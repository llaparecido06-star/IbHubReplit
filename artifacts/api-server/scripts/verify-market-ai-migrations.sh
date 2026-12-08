#!/usr/bin/env bash
set -euo pipefail

# Compiles the Market AI migration chain in an isolated PostgreSQL cluster and
# invokes the exact-trade and Global ranking RPCs with fixture data. This catches SQL errors
# that string-contract tests cannot detect.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
PG_BIN="$(dirname "$(command -v psql)")"
PG_TEMP_DIR="$(mktemp -d /tmp/market-ai-migrations.XXXXXX)"
PG_DATA="$PG_TEMP_DIR/data"
PG_SOCKET="$PG_TEMP_DIR/socket"
PG_PORT="${MARKET_AI_MIGRATION_TEST_PORT:-$((55000 + RANDOM % 1000))}"
PG_USER="$(id -un)"
DB_NAME="market_ai_validate"

for command in initdb pg_ctl createdb psql; do
  command -v "$command" >/dev/null || {
    echo "PostgreSQL command '$command' is required for Market AI migration validation." >&2
    exit 1
  }
done

cleanup() {
  "$PG_BIN/pg_ctl" -D "$PG_DATA" -m fast stop >/dev/null 2>&1 || true
  rm -rf "$PG_TEMP_DIR"
}
trap cleanup EXIT

mkdir -p "$PG_SOCKET"
"$PG_BIN/initdb" -D "$PG_DATA" --no-locale -E UTF8 >/dev/null
"$PG_BIN/pg_ctl" -D "$PG_DATA" -o "-p $PG_PORT -k $PG_SOCKET" -w start >/dev/null
"$PG_BIN/createdb" -h "$PG_SOCKET" -p "$PG_PORT" -U "$PG_USER" "$DB_NAME"
PSQL=("$PG_BIN/psql" -X -v ON_ERROR_STOP=1 -h "$PG_SOCKET" -p "$PG_PORT" -U "$PG_USER" -d "$DB_NAME")

"${PSQL[@]}" -c "CREATE ROLE service_role; CREATE ROLE authenticated; CREATE ROLE anon;" >/dev/null

# Minimal, local-only prerequisites for the paid-turn migration chain.  These
# deliberately contain no credentials or Supabase objects; the cluster above
# is disposable and is removed by cleanup().
"${PSQL[@]}" <<'SQL' >/dev/null
CREATE SCHEMA extensions;
CREATE TABLE market_ai_sessions (
  id uuid PRIMARY KEY, user_id uuid NOT NULL, filtros jsonb DEFAULT '{}'::jsonb,
  title text, updated_at timestamptz DEFAULT now()
);
CREATE TABLE market_ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, role text NOT NULL, content text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE ai_search_credits (
  user_id uuid PRIMARY KEY, credits_remaining int NOT NULL, credits_total int NOT NULL,
  one_time_credits int NOT NULL DEFAULT 0, one_time_credits_expires_at timestamptz,
  updated_at timestamptz DEFAULT now()
);
CREATE TABLE ai_ia_credits (
  user_id uuid PRIMARY KEY, credits_remaining int NOT NULL, credits_total int NOT NULL,
  one_time_credits int NOT NULL DEFAULT 0, one_time_credits_expires_at timestamptz,
  updated_at timestamptz DEFAULT now()
);
CREATE TABLE ai_credit_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, credit_type text NOT NULL,
  credits_used int NOT NULL, session_id uuid, created_at timestamptz DEFAULT now()
);
CREATE OR REPLACE FUNCTION sync_paid_plan_ai_credits(p_user_id uuid)
RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE profiles (id uuid PRIMARY KEY REFERENCES auth.users(id), plan text, billing_day int);
CREATE TABLE plans (id text PRIMARY KEY, ai_search_credits int);
CREATE TABLE company_pages (id uuid PRIMARY KEY, owner_id uuid NOT NULL, name text);
GRANT ALL ON TABLE company_pages TO service_role;
CREATE TABLE company_page_admins (
  company_id uuid, user_id uuid, role text NOT NULL DEFAULT 'admin',
  PRIMARY KEY (company_id, user_id)
);
CREATE TABLE company_ai_wallet_shares (
  company_id uuid PRIMARY KEY, owner_id uuid NOT NULL, enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION auth.role()
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'service_role')
$$;
CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn(
  uuid, uuid, text, text
) RETURNS int LANGUAGE sql AS $$ SELECT -1 $$;
SQL

for migration in \
  v160_market_ai_exact_trade_price_ranges.sql \
  v161_market_ai_global_shares_and_direction.sql \
  v162_brasil_imports_single_filtered_rpc.sql \
  v163_brasil_imports_ten_filters.sql \
  v164_market_ai_exact_totals.sql; do
  "${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/$migration" >/dev/null
done

# Exercise the paid-turn chain from both a fresh v181 base and the v184
# upgrade boundary (v181/v182 create the legacy contract; v184/v185 add the
# durable response/linkage contract).
for migration in \
  v181_market_ai_atomic_validated_paid_turn.sql \
  v182_market_ai_confirmation_plan_binding.sql \
  v184_market_ai_paid_turn_replay_audit.sql \
  v185_market_ai_paid_turn_v4.sql \
  v187_company_ai_wallet.sql \
  v188_company_ai_wallet_transactional_authorization.sql \
  v189_market_ai_paid_message_identity.sql \
  v190_market_ai_focused_pilot.sql; do
  "${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/$migration" >/dev/null
done

# SECURITY DEFINER replacements are service-role-only. The paid-turn wrapper is
# service-role-only, its renamed implementation is private, and company transfer
# is authenticated-user-only.
"${PSQL[@]}" <<'SQL' >/dev/null
DO $$
DECLARE
  v_function text;
  v_functions text[] := ARRAY[
    'public.set_company_ai_wallet_sharing(uuid,uuid,boolean)',
    'public.resolve_company_ai_wallet(uuid,uuid)',
    'public.list_company_ai_wallets(uuid)',
    'public.consume_company_ai_search_credit(uuid,uuid)'
  ];
BEGIN
  FOREACH v_function IN ARRAY v_functions LOOP
    IF NOT has_function_privilege('service_role', v_function, 'EXECUTE')
      OR has_function_privilege('anon', v_function, 'EXECUTE')
      OR has_function_privilege('authenticated', v_function, 'EXECUTE')
    THEN
      RAISE EXCEPTION 'Unexpected SECURITY DEFINER ACL on %', v_function;
    END IF;
  END LOOP;

  IF has_column_privilege(
      'authenticated', 'public.company_pages', 'owner_id', 'UPDATE')
    OR has_column_privilege('anon', 'public.company_pages', 'owner_id', 'UPDATE')
    OR has_column_privilege('authenticated', 'public.company_pages', 'name', 'UPDATE') IS NOT TRUE
    OR has_column_privilege('anon', 'public.company_pages', 'name', 'UPDATE')
    OR has_column_privilege('service_role', 'public.company_pages', 'owner_id', 'UPDATE') IS NOT TRUE
  THEN
    RAISE EXCEPTION 'company_pages column UPDATE grants do not protect owner_id or preserve intended roles';
  END IF;

  IF NOT has_function_privilege(
      'service_role',
      'public.commit_market_ai_paid_turn_v5(uuid,uuid,uuid,text,text,jsonb,jsonb)',
      'EXECUTE')
    OR has_function_privilege(
      'anon',
      'public.commit_market_ai_paid_turn_v5(uuid,uuid,uuid,text,text,jsonb,jsonb)',
      'EXECUTE')
    OR has_function_privilege(
      'authenticated',
      'public.commit_market_ai_paid_turn_v5(uuid,uuid,uuid,text,text,jsonb,jsonb)',
      'EXECUTE')
  THEN
    RAISE EXCEPTION 'Unexpected paid-turn wrapper ACL';
  END IF;

  IF has_function_privilege(
      'service_role',
      'public.commit_market_ai_paid_turn_v5_unlocked(uuid,uuid,uuid,text,text,jsonb,jsonb)',
      'EXECUTE')
    OR has_function_privilege(
      'anon',
      'public.commit_market_ai_paid_turn_v5_unlocked(uuid,uuid,uuid,text,text,jsonb,jsonb)',
      'EXECUTE')
    OR has_function_privilege(
      'authenticated',
      'public.commit_market_ai_paid_turn_v5_unlocked(uuid,uuid,uuid,text,text,jsonb,jsonb)',
      'EXECUTE')
  THEN
    RAISE EXCEPTION 'Renamed paid-turn implementation must not be directly executable';
  END IF;

  IF NOT has_function_privilege(
      'authenticated',
      'public.transfer_company_ownership(uuid,uuid,uuid)',
      'EXECUTE')
    OR has_function_privilege(
      'service_role',
      'public.transfer_company_ownership(uuid,uuid,uuid)',
      'EXECUTE')
    OR has_function_privilege(
      'anon',
      'public.transfer_company_ownership(uuid,uuid,uuid)',
      'EXECUTE')
  THEN
    RAISE EXCEPTION 'Unexpected company-transfer ACL';
  END IF;
END $$;
SQL

# Company-wallet contract smoke test: all data is disposable and local.
"${PSQL[@]}" <<'SQL' >/dev/null
INSERT INTO auth.users VALUES
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000003');
INSERT INTO profiles(id,plan) VALUES
 ('10000000-0000-0000-0000-000000000001','professional'),
 ('10000000-0000-0000-0000-000000000002','free'),
 ('10000000-0000-0000-0000-000000000003','professional');
INSERT INTO company_pages VALUES
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Acme');
INSERT INTO company_page_admins VALUES
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
UPDATE company_page_admins
SET role='editor'
WHERE company_id='20000000-0000-0000-0000-000000000001'
  AND user_id='10000000-0000-0000-0000-000000000002';
INSERT INTO ai_search_credits(user_id,credits_remaining,credits_total)
 VALUES ('10000000-0000-0000-0000-000000000001',0,5);
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
GRANT SELECT ON TABLE company_pages TO authenticated;
CREATE OR REPLACE FUNCTION public.test_company_page_editor(p_company_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_page_admins a
    WHERE a.company_id=p_company_id
      AND a.user_id=auth.uid()
      AND a.role='editor'
  )
$$;
ALTER TABLE company_pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_pages_editor_select_test ON company_pages
  FOR SELECT TO authenticated
  USING (public.test_company_page_editor(id));
CREATE POLICY company_pages_editor_update_test ON company_pages
  FOR UPDATE TO authenticated
  USING (public.test_company_page_editor(id))
  WITH CHECK (public.test_company_page_editor(id));
DO $$
DECLARE
  r jsonb;
  receipt jsonb;
  owner uuid := '10000000-0000-0000-0000-000000000001';
  paid_result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM list_company_ai_wallets(owner) WHERE company_id='20000000-0000-0000-0000-000000000001' AND NOT enabled) THEN
    RAISE EXCEPTION 'pre-enable owner option missing'; END IF;
  PERFORM set_company_ai_wallet_sharing(owner,'20000000-0000-0000-0000-000000000001',true);
  IF NOT EXISTS (SELECT 1 FROM list_company_ai_wallets('10000000-0000-0000-0000-000000000002') WHERE can_spend) THEN
    RAISE EXCEPTION 'active member was not authorized'; END IF;
  IF consume_company_ai_search_credit('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001') IS NOT NULL THEN
    RAISE EXCEPTION 'zero balance unexpectedly debited'; END IF;
  INSERT INTO market_ai_sessions(id,user_id) VALUES
    ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
  r := jsonb_build_object(
    'execution',jsonb_build_object('required_blocks',jsonb_build_array('totals')),
    'question','wallet zero','table_name','market_global','version',1);
  r := jsonb_build_object('canonical_payload',r::text,'execution',r->'execution',
    'question',r->>'question','table_name',r->>'table_name','version',1,
    'plan_hash',encode(extensions.digest(convert_to(r::text,'UTF8'),'sha256'),'hex'));
  -- Build a matching approved receipt and verify v5 reports no charge.
  IF (commit_market_ai_paid_turn_v5(
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001','wallet zero','answer',r,
    jsonb_build_object('turn_id','40000000-0000-4000-8000-000000000001',
      'pre_ok',true,'post_ok',true,'charged',true,'plan_version',1,
      'plan_hash',r->>'plan_hash','table_name','market_global','question','wallet zero',
      'answer_hash',encode(extensions.digest(convert_to('answer','UTF8'),'sha256'),'hex'),
      'evidence',jsonb_build_object('used_tools',true,'tool_returned_data',true,'executed_blocks',jsonb_build_array('totals'))))
      ->>'charged') IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'v5 zero balance was not charged:false'; END IF;
  UPDATE ai_search_credits SET credits_remaining=2 WHERE user_id=owner;
  r := jsonb_build_object(
    'execution',jsonb_build_object('required_blocks',jsonb_build_array('totals')),
    'question','wallet paid','table_name','market_global','version',1);
  r := jsonb_build_object('canonical_payload',r::text,'execution',r->'execution',
    'question',r->>'question','table_name',r->>'table_name','version',1,
    'plan_hash',encode(extensions.digest(convert_to(r::text,'UTF8'),'sha256'),'hex'));
  receipt := jsonb_build_object('turn_id','40000000-0000-4000-8000-000000000002',
    'pre_ok',true,'post_ok',true,'charged',true,'plan_version',1,
    'plan_hash',r->>'plan_hash','table_name','market_global','question','wallet paid',
    'answer_hash',encode(extensions.digest(convert_to('paid answer','UTF8'),'sha256'),'hex'),
    'evidence',jsonb_build_object('used_tools',true,'tool_returned_data',true,'executed_blocks',jsonb_build_array('totals')));
  paid_result := commit_market_ai_paid_turn_v5(
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    'wallet paid','paid answer',r,receipt);
  IF paid_result->>'charged' IS DISTINCT FROM 'true' OR paid_result->>'replayed' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'company-wallet Market AI turn was not charged once'; END IF;
  paid_result := commit_market_ai_paid_turn_v5(
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',
    'wallet paid','paid answer',r,receipt);
  IF paid_result->>'replayed' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'company-wallet paid-turn retry was not replayed'; END IF;
  IF (SELECT credits_remaining FROM ai_search_credits WHERE user_id=owner) <> 1 THEN
    RAISE EXCEPTION 'paid-turn replay charged a second canonical credit'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ai_credit_usage_log
    WHERE paid_turn_id='40000000-0000-4000-8000-000000000002'
      AND user_id='10000000-0000-0000-0000-000000000002'
      AND wallet_owner_id=owner
      AND company_id='20000000-0000-0000-0000-000000000001'
      AND credit_type='market_ia'
  ) THEN RAISE EXCEPTION 'company Market AI usage log lost actor or wallet identity'; END IF;

  IF (consume_company_ai_search_credit('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001')->>'credits_remaining') <> '0' THEN
    RAISE EXCEPTION 'owner wallet was not debited'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ai_credit_usage_log
    WHERE user_id='10000000-0000-0000-0000-000000000002'
      AND wallet_owner_id=owner
      AND company_id='20000000-0000-0000-0000-000000000001'
      AND credit_type='ai_search'
  ) THEN RAISE EXCEPTION 'company search usage log lost actor or wallet identity'; END IF;
  UPDATE company_pages SET owner_id='10000000-0000-0000-0000-000000000003' WHERE id='20000000-0000-0000-0000-000000000001';
  PERFORM set_company_ai_wallet_sharing('10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001',true);
  IF EXISTS (SELECT 1 FROM company_ai_wallet_shares WHERE company_id='20000000-0000-0000-0000-000000000001' AND owner_id=owner AND enabled) THEN
    RAISE EXCEPTION 'stale owner share remained enabled'; END IF;
END $$;
SQL

# Simulate the canonical editor UPDATE policy: ordinary page fields remain
# editable, but the editor cannot change owner_id even though RLS allows edits.
page_update_result="$("${PSQL[@]}" -At <<'SQL'
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
UPDATE company_pages SET name='Editor may update fields'
WHERE id='20000000-0000-0000-0000-000000000001'
RETURNING id;
COMMIT;
SQL
)"
if ! grep -qx '20000000-0000-0000-0000-000000000001' <<<"$page_update_result"; then
  echo "Authenticated editor could not update a normal page field: $page_update_result" >&2
  exit 1
fi
if "${PSQL[@]}" <<'SQL' >/dev/null 2>&1
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
UPDATE company_pages SET owner_id='10000000-0000-0000-0000-000000000003'
WHERE id='20000000-0000-0000-0000-000000000001';
COMMIT;
SQL
then
  echo "An authenticated editor directly changed company_pages.owner_id." >&2
  exit 1
fi
page_state="$("${PSQL[@]}" -Atc "SELECT name || '|' || owner_id FROM company_pages WHERE id='20000000-0000-0000-0000-000000000001';")"
if [[ "$page_state" != 'Editor may update fields|10000000-0000-0000-0000-000000000003' ]]; then
  echo "Ordinary company-page edits or owner_id protection failed: $page_state" >&2
  exit 1
fi

# Personal Market AI credits must keep the actor and canonical wallet owner
# explicit, while company-wallet authorization tests use a separate company.
"${PSQL[@]}" <<'SQL' >/dev/null
INSERT INTO market_ai_sessions(id, user_id)
VALUES ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
INSERT INTO company_pages(id, owner_id, name)
VALUES ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Acme concurrency');
INSERT INTO company_page_admins(company_id, user_id)
VALUES ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
UPDATE ai_search_credits SET credits_remaining=10 WHERE user_id='10000000-0000-0000-0000-000000000001';
SELECT set_company_ai_wallet_sharing(
  '10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000002', true
);
SQL

"${PSQL[@]}" <<'SQL' >/dev/null
DO $$
DECLARE
  v_plan jsonb;
  v_receipt jsonb;
  v_result jsonb;
  v_actor uuid := '10000000-0000-0000-0000-000000000001';
BEGIN
  v_plan := jsonb_build_object(
    'execution',jsonb_build_object('required_blocks',jsonb_build_array('totals')),
    'question','personal wallet','table_name','market_global','version',1);
  v_plan := jsonb_build_object('canonical_payload',v_plan::text,'execution',v_plan->'execution',
    'question',v_plan->>'question','table_name',v_plan->>'table_name','version',1,
    'plan_hash',encode(extensions.digest(convert_to(v_plan::text,'UTF8'),'sha256'),'hex'));
  v_receipt := jsonb_build_object('turn_id','40000000-0000-4000-8000-000000000003',
    'pre_ok',true,'post_ok',true,'charged',true,'plan_version',1,
    'plan_hash',v_plan->>'plan_hash','table_name','market_global','question','personal wallet',
    'answer_hash',encode(extensions.digest(convert_to('personal answer','UTF8'),'sha256'),'hex'),
    'evidence',jsonb_build_object('used_tools',true,'tool_returned_data',true,'executed_blocks',jsonb_build_array('totals')));
  v_result := commit_market_ai_paid_turn_v5(
    v_actor, NULL, '30000000-0000-0000-0000-000000000002',
    'personal wallet','personal answer',v_plan,v_receipt);
  IF v_result->>'charged' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'personal Market AI turn was not charged'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ai_credit_usage_log
    WHERE paid_turn_id='40000000-0000-4000-8000-000000000003'
      AND user_id=v_actor
      AND wallet_owner_id=v_actor
      AND company_id IS NULL
      AND credit_type='market_ia'
  ) THEN RAISE EXCEPTION 'personal Market AI usage log lost its wallet identity'; END IF;
END $$;
SQL

# Deterministic two-session tests: the spend transaction acquires authorization
# locks, signals readiness, and pauses before commit. Each concurrent revoke,
# sharing toggle, downgrade, or transfer must remain blocked until that debit
# transaction commits. The PostgreSQL cluster is disposable and local-only.
wait_for_file() {
  local file="$1"
  local attempt
  for attempt in $(seq 1 500); do
    [[ -e "$file" ]] && return 0
    sleep 0.01
  done
  echo "Timed out waiting for concurrency-test marker: $file" >&2
  return 1
}

wait_for_database_lock_wait() {
  local application_name="$1-mutation"
  local attempt
  for attempt in $(seq 1 50); do
    if "${PSQL[@]}" -Atc "
      SELECT wait_event_type
      FROM pg_stat_activity
      WHERE application_name = '$application_name'
        AND state = 'active'
        AND wait_event_type = 'Lock'
      LIMIT 1;" | grep -qx 'Lock'; then
      return 0
    fi
    sleep 0.01
  done
  echo "Mutation session '$application_name' never entered a PostgreSQL lock wait." >&2
  return 1
}

run_wallet_lock_race() {
  local name="$1"
  local actor_id="$2"
  local company_id="$3"
  local mutation_sql="$4"
  local ready_file="$PG_TEMP_DIR/${name}.spend-ready"
  local mutation_started="$PG_TEMP_DIR/${name}.mutation-started"
  local spend_output="$PG_TEMP_DIR/${name}.spend.out"
  local mutation_output="$PG_TEMP_DIR/${name}.mutation.out"
  rm -f "$ready_file" "$mutation_started"

  (
    "${PSQL[@]}" <<SQL
BEGIN;
SELECT consume_company_ai_search_credit('$actor_id','$company_id');
\\! touch $ready_file
SELECT pg_sleep(0.75);
COMMIT;
SQL
  ) >"$spend_output" 2>&1 &
  local spend_pid=$!
  wait_for_file "$ready_file"

  (
    PGAPPNAME="${name}-mutation" "${PSQL[@]}" <<SQL
BEGIN;
\\! touch $mutation_started
$mutation_sql
COMMIT;
SQL
  ) >"$mutation_output" 2>&1 &
  local mutation_pid=$!
  wait_for_file "$mutation_started"
  if ! wait_for_database_lock_wait "$name"; then
    cat "$mutation_output" >&2
    kill "$spend_pid" 2>/dev/null || true
    kill "$mutation_pid" 2>/dev/null || true
    wait "$spend_pid" 2>/dev/null || true
    wait "$mutation_pid" 2>/dev/null || true
    return 1
  fi

  wait "$spend_pid"
  wait "$mutation_pid"
}

COMPANY_TEST_ID=20000000-0000-0000-0000-000000000002
OWNER_TEST_ID=10000000-0000-0000-0000-000000000001
MEMBER_TEST_ID=10000000-0000-0000-0000-000000000002
NEW_OWNER_TEST_ID=10000000-0000-0000-0000-000000000003

run_wallet_lock_race "member-revoke" "$MEMBER_TEST_ID" "$COMPANY_TEST_ID" \
  "DELETE FROM company_page_admins WHERE company_id='$COMPANY_TEST_ID' AND user_id='$MEMBER_TEST_ID';"
if "${PSQL[@]}" -Atc "SELECT consume_company_ai_search_credit('$MEMBER_TEST_ID','$COMPANY_TEST_ID');" >/dev/null 2>&1; then
  echo "A revoked company member was still able to spend." >&2
  exit 1
fi
"${PSQL[@]}" -c "INSERT INTO company_page_admins(company_id,user_id) VALUES ('$COMPANY_TEST_ID','$MEMBER_TEST_ID');" >/dev/null

run_wallet_lock_race "sharing-disable" "$MEMBER_TEST_ID" "$COMPANY_TEST_ID" \
  "SELECT set_company_ai_wallet_sharing('$OWNER_TEST_ID','$COMPANY_TEST_ID',false);"
if "${PSQL[@]}" -Atc "SELECT consume_company_ai_search_credit('$MEMBER_TEST_ID','$COMPANY_TEST_ID');" >/dev/null 2>&1; then
  echo "A disabled company wallet was still spendable." >&2
  exit 1
fi
"${PSQL[@]}" -c "SELECT set_company_ai_wallet_sharing('$OWNER_TEST_ID','$COMPANY_TEST_ID',true);" >/dev/null

run_wallet_lock_race "owner-downgrade" "$MEMBER_TEST_ID" "$COMPANY_TEST_ID" \
  "UPDATE profiles SET plan='free' WHERE id='$OWNER_TEST_ID';"
"${PSQL[@]}" -Atc "SELECT can_spend FROM list_company_ai_wallets('$MEMBER_TEST_ID') WHERE company_id='$COMPANY_TEST_ID';" \
  | grep -qx 'f' || {
    echo "A downgraded owner still appeared spendable in wallet options." >&2
    exit 1
  }
if "${PSQL[@]}" -Atc "SELECT consume_company_ai_search_credit('$MEMBER_TEST_ID','$COMPANY_TEST_ID');" >/dev/null 2>&1; then
  echo "A member spent from a downgraded owner's company wallet." >&2
  exit 1
fi
"${PSQL[@]}" -c "UPDATE profiles SET plan='professional' WHERE id='$OWNER_TEST_ID';" >/dev/null

run_wallet_lock_race "ownership-transfer" "$MEMBER_TEST_ID" "$COMPANY_TEST_ID" \
  "SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$OWNER_TEST_ID',true); SELECT transfer_company_ownership('$COMPANY_TEST_ID','$NEW_OWNER_TEST_ID','$OWNER_TEST_ID');"
"${PSQL[@]}" -Atc "SELECT owner_id FROM company_pages WHERE id='$COMPANY_TEST_ID';" \
  | grep -qx "$NEW_OWNER_TEST_ID" || {
    echo "The authenticated company ownership transfer did not complete." >&2
    exit 1
  }
"${PSQL[@]}" -Atc "SELECT enabled FROM company_ai_wallet_shares WHERE company_id='$COMPANY_TEST_ID';" \
  | grep -qx 'f' || {
    echo "Ownership transfer did not disable the old company's wallet share." >&2
    exit 1
  }
"${PSQL[@]}" <<SQL >/dev/null
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$MEMBER_TEST_ID',true);
DO \$\$
DECLARE v_result jsonb;
BEGIN
  v_result := transfer_company_ownership('$COMPANY_TEST_ID','$OWNER_TEST_ID','$NEW_OWNER_TEST_ID');
  IF v_result->>'ok' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'A non-owner authenticated user transferred a company by supplying its current owner ID';
  END IF;
END \$\$;
COMMIT;
SQL

"${PSQL[@]}" <<'SQL' >/dev/null
INSERT INTO market_ai_sessions (id, user_id) VALUES
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
INSERT INTO ai_search_credits (user_id, credits_remaining, credits_total, one_time_credits)
VALUES ('00000000-0000-0000-0000-000000000002', 3, 3, 3);
INSERT INTO ai_ia_credits (user_id, credits_remaining, credits_total, one_time_credits)
VALUES ('00000000-0000-0000-0000-000000000002', 3, 3, 3);
SQL

TURN_ID=00000000-0000-4000-8000-000000000003
USER_ID=00000000-0000-0000-0000-000000000002
SESSION_ID=00000000-0000-0000-0000-000000000001
QUESTION='total importado?'
ANSWER='O total importado foi 42.'
CANONICAL='{"execution":{"required_blocks":["totals"]},"question":"total importado?","table_name":"market_global","version":1}'
PLAN_HASH="$("${PSQL[@]}" -Atc "SELECT encode(extensions.digest(convert_to('$CANONICAL','UTF8'),'sha256'),'hex');")"
ANSWER_HASH="$("${PSQL[@]}" -Atc "SELECT encode(extensions.digest(convert_to('$ANSWER','UTF8'),'sha256'),'hex');")"
CANONICAL_JSON=${CANONICAL//\"/\\\"}
PLAN="{\"canonical_payload\":\"$CANONICAL_JSON\",\"execution\":{\"required_blocks\":[\"totals\"]},\"question\":\"$QUESTION\",\"table_name\":\"market_global\",\"version\":1,\"plan_hash\":\"$PLAN_HASH\"}"
RECEIPT="{\"answer_hash\":\"$ANSWER_HASH\",\"charged\":true,\"evidence\":{\"executed_blocks\":[\"totals\"],\"tool_returned_data\":true,\"used_tools\":true},\"plan_hash\":\"$PLAN_HASH\",\"plan_version\":1,\"post_ok\":true,\"pre_ok\":true,\"question\":\"$QUESTION\",\"table_name\":\"market_global\",\"turn_id\":\"$TURN_ID\"}"
[[ -n "$PLAN" && -n "$RECEIPT" ]] || { echo "Unable to construct paid-turn fixtures." >&2; exit 1; }
"${PSQL[@]}" -Atc "SELECT ('$PLAN'::jsonb ->> 'plan_hash') = ('$RECEIPT'::jsonb ->> 'plan_hash'), ('$PLAN'::jsonb ->> 'table_name') = ('$RECEIPT'::jsonb ->> 'table_name'), ('$RECEIPT'::jsonb #> '{evidence,executed_blocks}') = ('$PLAN'::jsonb #> '{execution,required_blocks}');" | grep -qx 't|t|t' || {
  echo "Paid-turn fixture JSON does not match its plan." >&2; exit 1;
}
export PGPASSWORD=

run_paid_turn() {
  "${PSQL[@]}" -Atc "SELECT public.commit_market_ai_paid_turn_v4('$USER_ID','$SESSION_ID','$QUESTION','$ANSWER','$PLAN'::jsonb,'$RECEIPT'::jsonb);" >"$1"
}
out_a="$PG_TEMP_DIR/a.out"; out_b="$PG_TEMP_DIR/b.out"
run_paid_turn "$out_a" & pid_a=$!
run_paid_turn "$out_b" & pid_b=$!
wait "$pid_a"; wait "$pid_b"
grep -q '"answer_content": "O total importado foi 42."' "$out_a" "$out_b" || {
  echo "Concurrent v4 calls did not return the durable answer." >&2; exit 1;
}
"${PSQL[@]}" -Atc "SELECT credits_remaining FROM ai_search_credits WHERE user_id='$USER_ID';" | grep -qx '2' || {
  echo "Concurrent v4 calls debited more than one credit." >&2; exit 1;
}
"${PSQL[@]}" -Atc "SELECT count(*) FROM market_ai_paid_turns WHERE turn_id='$TURN_ID';" | grep -qx '1' || {
  echo "Expected exactly one paid turn." >&2; exit 1;
}
"${PSQL[@]}" -Atc "SELECT count(*) FROM ai_credit_usage_log WHERE paid_turn_id='$TURN_ID';" | grep -qx '1' || {
  echo "Expected exactly one linked usage row." >&2; exit 1;
}
"${PSQL[@]}" -Atc "SELECT count(*) FROM market_ai_messages WHERE session_id='$SESSION_ID';" | grep -qx '2' || {
  echo "Expected exactly one user/assistant message pair." >&2; exit 1;
}
bad_receipt="${RECEIPT/$PLAN_HASH/$(printf '%064d' 9)}"
if "${PSQL[@]}" -Atc "SELECT public.commit_market_ai_paid_turn_v4('$USER_ID','$SESSION_ID','$QUESTION','different','$PLAN'::jsonb,'$bad_receipt'::jsonb);" >/dev/null 2>&1; then
  echo "Conflicting plan reuse unexpectedly succeeded." >&2; exit 1
fi

"${PSQL[@]}" <<'SQL' >/dev/null
CREATE FUNCTION _mg_num(v text) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT v::numeric $$;
CREATE FUNCTION _mg_int(v text) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT v::int $$;
CREATE FUNCTION _mg_mes(v text) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT v::int $$;
CREATE FUNCTION _mkt_num(v text) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT v::numeric $$;
CREATE FUNCTION _mkt_mes(v text) RETURNS int
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE s text := upper(trim(coalesce(v, ''))); c int;
BEGIN
  IF s = '' THEN RETURN NULL; END IF;
  c := ascii(s);
  IF c >= 65 AND c <= 76 THEN RETURN c - 64; END IF;
  RETURN CASE WHEN s ~ '^[0-9]{1,2}$' AND s::int BETWEEN 1 AND 12 THEN s::int ELSE NULL END;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
CREATE TABLE market_global (
  "FOB US$" text, "CX9L" text, "ANO" text, "MÊS" text, "IMP/EXP" text,
  "País de Origem" text, "país base" text, "DESCRICAO HTS" text, "Código HTS" text
);
INSERT INTO market_global VALUES
  ('1000', '10', '2025', '4', 'IMP', 'Portugal', 'Brasil', 'Vinhos', '2204'),
  ('500', '10', '2025', '6', 'IMP', 'Portugal', 'Brasil', 'Vinhos', '2204'),
  ('900', '10', '2025', '6', 'EXP', 'Portugal', 'Brasil', 'Vinhos', '2204'),
  ('18225', '1350000', '2025', '6', 'IMP', 'Brasil', 'Paraguai', 'Vinhos', '2204'),
  ('68634.12', '9714666.67', '2025', '6', 'IMP', 'Brazil', 'Paraguai', 'Vinhos', '2204');
CREATE TABLE market_brasil_imports (
  "FOB US$" text, "C9L" text, "ANO" text, "MÊS" text,
  "MARCA RELATORIO" text, "DESCRICAO_NCM" text, "TIPO" text,
  "PAIS ORIGEM" text, "PROVÁVEL DISTRIBUIDOR" text
);
INSERT INTO market_brasil_imports (
  "FOB US$", "C9L", "ANO", "MÊS", "MARCA RELATORIO", "DESCRICAO_NCM", "TIPO"
) VALUES
  ('500', '10', '2025', '5', 'Marca Tinto', 'VINHOS', 'TINTO'),
  ('600', '10', '2025', '5', 'Marca Espumante', 'ESPUMANTES', 'TINTO'),
  ('700', '10', '2025', '5', 'Marca Branco', 'VINHOS', 'BRANCO');
INSERT INTO market_brasil_imports (
  "FOB US$", "C9L", "ANO", "MÊS", "MARCA RELATORIO", "DESCRICAO_NCM",
  "TIPO", "PAIS ORIGEM", "PROVÁVEL DISTRIBUIDOR"
) VALUES
  ('100', '1', '2026', '1', 'Marca A Chile', 'VINHOS', 'TINTO', 'CHILE', 'Importador A'),
  ('200', '2', '2026', '1', 'Marca A Argentina', 'VINHOS', 'TINTO', 'ARGENTINA', 'Importador A'),
  ('300', '3', '2026', '1', 'Marca B Argentina', 'VINHOS', 'TINTO', 'ARGENTINA', 'Importador B'),
  ('400', '4', '2026', '1', 'Marca D Espumante', 'ESPUMANTES', 'TINTO', 'CHILE', 'Importador D'),
  ('500', '5', '2025', '1', 'Marca C Chile', 'VINHOS', 'TINTO', 'CHILE', 'Importador C');
CREATE TABLE "EXP_ARGENTINA" (
  "U$S FOB" text, "C9L" text, "ANO" text, "Data" text, "TIPO" text,
  "Exportador" text, "País de Destino" text, "SEG PRECO" text, "Marca ou Descricao" text
);
INSERT INTO "EXP_ARGENTINA" VALUES
  ('900', '9', '2024', 'F - JUN', 'VINOS', 'Bodega Teste', 'BRASIL', 'A', 'Teste'),
  ('100', '1', '2024', 'G - JUL', 'VINOS', 'Bodega Teste', 'BRASIL', 'A', 'Teste'),
  ('200', '2', '2024', 'L - DEZ', 'VINOS', 'Bodega Teste', 'BRASIL', 'A', 'Teste'),
  ('300', '3', '2025', 'A - JAN', 'VINOS', 'Bodega Teste', 'BRASIL', 'A', 'Teste'),
  ('400', '4', '2025', 'F - JUN', 'VINOS', 'Bodega Teste', 'BRASIL', 'A', 'Teste'),
  ('800', '8', '2025', 'G - JUL', 'VINOS', 'Bodega Teste', 'BRASIL', 'A', 'Teste');
SQL

"${PSQL[@]}" <<'SQL' >/dev/null
CREATE OR REPLACE FUNCTION _market_ai_fold_text(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(coalesce(p_value, ''))
$$;
SQL

"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/v166_market_ai_global_country_and_cx9l_normalization.sql" >/dev/null
"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/v186_market_ai_exact_totals_rolling.sql" >/dev/null
"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/v223_market_brasil_imports_importer_origin_exclusion.sql" >/dev/null

"${PSQL[@]}" -Atc "SELECT count(*) FROM pg_proc WHERE proname='market_ai_exact_trade_totals';" | grep -qx '1' || {
  echo "v186 must leave exactly one canonical exact-total RPC." >&2; exit 1;
}

argentina_rolling="$("${PSQL[@]}" -Atc "SELECT total_fob || '|' || total_cx9l FROM market_ai_exact_trade_totals('EXP_ARGENTINA', 2024, 2025, 7, 6, '[]', NULL, NULL, NULL, NULL, 12);")"
[[ "$argentina_rolling" == "1000|10" ]] || {
  echo "Unexpected Argentina cross-year rolling result: $argentina_rolling" >&2; exit 1;
}

argentina_ytd="$("${PSQL[@]}" -Atc "SELECT total_fob || '|' || total_cx9l FROM market_ai_exact_trade_totals('EXP_ARGENTINA', 2025, 2025, 1, 6, '[]', NULL, NULL, NULL, NULL, NULL);")"
[[ "$argentina_ytd" == "700|7" ]] || {
  echo "Unexpected Argentina YTD result: $argentina_ytd" >&2; exit 1;
}

totals="$("${PSQL[@]}" -Atc "SELECT total_fob || '|' || total_cx9l FROM market_ai_exact_trade_totals('market_global', 2025, 2025, 4, 6, '[]', NULL, 40, 80, 'IMP');")"
[[ "$totals" == "500|10" ]] || {
  echo "Unexpected exact totals result: $totals" >&2
  exit 1
}

price_range="$("${PSQL[@]}" -Atc "SELECT entity || '|' || avg_price_c9l || '|' || volume_cx9l FROM market_ai_exact_trade_price_range('market_global', 'categoria_hts', 2025, 2025, 4, 6, 5, 'value', '[]', 40, 80, 'IMP');")"
[[ "$price_range" == "Vinhos|50.00|10.0" ]] || {
  echo "Unexpected exact price-range result: $price_range" >&2
  exit 1
}

global_ranking="$("${PSQL[@]}" -Atc "SELECT entity || '|' || fob_usd || '|' || volume_cx9l FROM market_global_filtered('pais_origem', 2025, 1, 12, 5, 'value', 'pais_base', 'PARAGUAI', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2025, 'IMP');")"
[[ "$global_ranking" == "BRASIL|86859.12|11064.7" ]] || {
  echo "Unexpected normalized Global ranking result: $global_ranking" >&2
  exit 1
}

global_price_range="$("${PSQL[@]}" -Atc "SELECT entity || '|' || avg_price_c9l || '|' || volume_cx9l FROM market_global_exact_trade_price_range('market_global', 'pais_origem', 2025, 2025, 1, 12, 5, 'value', '[{\"dim\":\"pais_base\",\"val\":\"PARAGUAI\"}]', 7, 14, 'IMP');")"
[[ "$global_price_range" == "BRASIL|7.85|11064.7" ]] || {
  echo "Unexpected normalized Global price-range result: $global_price_range" >&2
  exit 1
}

global_totals="$("${PSQL[@]}" -Atc "SELECT total_fob || '|' || round(total_cx9l, 5) FROM market_global_exact_trade_totals('market_global', 2025, 2025, 1, 12, '[{\"dim\":\"pais_base\",\"val\":\"PARAGUAI\"}]', NULL, NULL, NULL, 'IMP');")"
[[ "$global_totals" == "86859.12|11064.66667" ]] || {
  echo "Unexpected normalized Global totals result: $global_totals" >&2
  exit 1
}

brasil_filters='[{"dim":"descricao_ncm","val":"VINHOS"},{"dim":"tipo","val":"TINTO"}]'
brasil_totals="$("${PSQL[@]}" -Atc "SELECT total_fob || '|' || total_cx9l FROM market_ai_exact_trade_totals('market_brasil_imports', 2025, 2025, 5, 5, '$brasil_filters', ARRAY['VINHOS'], 40, 80, NULL);")"
[[ "$brasil_totals" == "500|10" ]] || {
  echo "Unexpected Brasil exact totals result: $brasil_totals" >&2
  exit 1
}

brasil_price_range="$("${PSQL[@]}" -Atc "SELECT entity || '|' || avg_price_c9l || '|' || volume_cx9l FROM market_ai_exact_trade_price_range('market_brasil_imports', 'marca', 2025, 2025, 5, 5, 5, 'value', '$brasil_filters', 40, 80, NULL);")"
[[ "$brasil_price_range" == "Marca Tinto|50.00|10.0" ]] || {
  echo "Unexpected Brasil exact price-range result: $brasil_price_range" >&2
  exit 1
}

brasil_importer_exclusion="$("${PSQL[@]}" -Atc "SELECT entity || '|' || share_pct FROM market_brasil_imports_filtered(p_dimension => 'distribuidor', p_ano_corte => 2026, p_ano_fim => 2026, p_mes_min => 1, p_mes_max => 1, p_top_n => 100, p_rank_by => 'fob', p_produtos => ARRAY['VINHOS'], p_filter1_dim => 'tipo', p_filter1_val => 'TINTO', p_exclude_origin => 'CHILE');")"
[[ "$brasil_importer_exclusion" == "Importador B|100.0" ]] || {
  echo "Unexpected whole-importer Chile exclusion result: $brasil_importer_exclusion" >&2
  exit 1
}

# v6 uses v5's locked wallet path while identifying the exact message even
# when another bubble in the same session has identical content.
"${PSQL[@]}" <<'SQL' >/dev/null
INSERT INTO auth.users VALUES ('10000000-0000-0000-0000-000000000010');
INSERT INTO ai_search_credits(user_id,credits_remaining,credits_total)
  VALUES ('10000000-0000-0000-0000-000000000010',2,2);
INSERT INTO ai_ia_credits(user_id,credits_remaining,credits_total)
  VALUES ('10000000-0000-0000-0000-000000000010',2,2);
INSERT INTO market_ai_sessions(id,user_id) VALUES
  ('30000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000010');
INSERT INTO market_ai_messages(session_id,role,content) VALUES
  ('30000000-0000-0000-0000-000000000010','assistant','same answer');
DO $$
DECLARE
  plan jsonb; payload jsonb; receipt jsonb; result jsonb;
  v_turn_id uuid := '40000000-0000-4000-8000-000000000010';
  v_user_id uuid := '10000000-0000-0000-0000-000000000010';
  v_session_id uuid := '30000000-0000-0000-0000-000000000010';
BEGIN
  payload := jsonb_build_object('execution',jsonb_build_object('required_blocks',jsonb_build_array('totals')),
    'question','which total','table_name','market_global','version',1);
  plan := payload || jsonb_build_object('canonical_payload',payload::text,
    'plan_hash',encode(extensions.digest(convert_to(payload::text,'UTF8'),'sha256'),'hex'));
  receipt := jsonb_build_object('turn_id',v_turn_id,'pre_ok',true,'post_ok',true,
    'charged',true,'plan_version',1,'plan_hash',plan->>'plan_hash','table_name','market_global',
    'question','which total','answer_hash',
    encode(extensions.digest(convert_to('same answer','UTF8'),'sha256'),'hex'),
    'evidence',jsonb_build_object('used_tools',true,'tool_returned_data',true,
      'executed_blocks',jsonb_build_array('totals')));
  result := commit_market_ai_paid_turn_v6(
    v_user_id,NULL,v_session_id,'which total','same answer',plan,receipt);
  IF result->>'replayed' <> 'false'
    OR result->>'assistant_message_id' IS NULL OR result->>'usage_log_id' IS NULL
    OR (SELECT count(*) FROM market_ai_messages
        WHERE session_id=v_session_id
          AND content='same answer' AND paid_turn_id=v_turn_id) <> 1
    OR (SELECT count(*) FROM ai_credit_usage_log WHERE paid_turn_id=v_turn_id) <> 1
    OR (SELECT t.receipt->>'assistant_message_id' FROM market_ai_paid_turns t
        WHERE t.turn_id=v_turn_id)
      IS DISTINCT FROM result->>'assistant_message_id'
  THEN RAISE EXCEPTION 'v6 did not persist exact debit and message identity'; END IF;
  result := commit_market_ai_paid_turn_v6(
    v_user_id,NULL,v_session_id,'which total','same answer',plan,receipt);
  IF result->>'replayed' <> 'true'
    OR (SELECT credits_remaining FROM ai_search_credits WHERE ai_search_credits.user_id=v_user_id) <> 1
    OR (SELECT count(*) FROM ai_credit_usage_log WHERE paid_turn_id=v_turn_id) <> 1
  THEN RAISE EXCEPTION 'v6 retry duplicated a charge'; END IF;
END $$;
SQL

echo "Market AI migrations compile, exact-trade/Global rankings and paid-message linkage passed."