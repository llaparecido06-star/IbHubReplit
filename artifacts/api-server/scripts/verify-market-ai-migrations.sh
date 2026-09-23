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
  id bigserial PRIMARY KEY, session_id uuid NOT NULL, role text NOT NULL, content text NOT NULL,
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
  id bigserial PRIMARY KEY, user_id uuid NOT NULL, credit_type text NOT NULL,
  credits_used int NOT NULL, session_id uuid, created_at timestamptz DEFAULT now()
);
CREATE OR REPLACE FUNCTION sync_paid_plan_ai_credits(p_user_id uuid)
RETURNS void LANGUAGE sql AS $$ SELECT 1 $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE profiles (id uuid PRIMARY KEY REFERENCES auth.users(id), plan text, billing_day int);
CREATE TABLE plans (id text PRIMARY KEY, ai_search_credits int);
CREATE TABLE company_pages (id uuid PRIMARY KEY, owner_id uuid NOT NULL, name text);
CREATE TABLE company_page_admins (company_id uuid, user_id uuid);
CREATE TABLE company_ai_wallet_shares (
  company_id uuid PRIMARY KEY, owner_id uuid NOT NULL, enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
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
  v187_company_ai_wallet.sql; do
  "${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/$migration" >/dev/null
done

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
INSERT INTO ai_search_credits(user_id,credits_remaining,credits_total)
 VALUES ('10000000-0000-0000-0000-000000000001',0,5);
DO $$
DECLARE r jsonb; owner uuid := '10000000-0000-0000-0000-000000000001';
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
  UPDATE ai_search_credits SET credits_remaining=1 WHERE user_id=owner;
  IF (consume_company_ai_search_credit('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001')->>'credits_remaining') <> '0' THEN
    RAISE EXCEPTION 'owner wallet was not debited'; END IF;
  UPDATE company_pages SET owner_id='10000000-0000-0000-0000-000000000003' WHERE id='20000000-0000-0000-0000-000000000001';
  PERFORM set_company_ai_wallet_sharing('10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001',true);
  IF EXISTS (SELECT 1 FROM company_ai_wallet_shares WHERE company_id='20000000-0000-0000-0000-000000000001' AND owner_id=owner AND enabled) THEN
    RAISE EXCEPTION 'stale owner share remained enabled'; END IF;
END $$;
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
  "MARCA RELATORIO" text, "DESCRICAO_NCM" text, "TIPO" text
);
INSERT INTO market_brasil_imports VALUES
  ('500', '10', '2025', '5', 'Marca Tinto', 'VINHOS', 'TINTO'),
  ('600', '10', '2025', '5', 'Marca Espumante', 'ESPUMANTES', 'TINTO'),
  ('700', '10', '2025', '5', 'Marca Branco', 'VINHOS', 'BRANCO');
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

"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/v166_market_ai_global_country_and_cx9l_normalization.sql" >/dev/null
"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/v186_market_ai_exact_totals_rolling.sql" >/dev/null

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

echo "Market AI migrations compile and exact-trade/Global ranking RPCs passed."