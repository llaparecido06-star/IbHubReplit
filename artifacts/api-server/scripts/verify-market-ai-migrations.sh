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
for migration in \
  v160_market_ai_exact_trade_price_ranges.sql \
  v161_market_ai_global_shares_and_direction.sql \
  v162_brasil_imports_single_filtered_rpc.sql \
  v163_brasil_imports_ten_filters.sql \
  v164_market_ai_exact_totals.sql; do
  "${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/$migration" >/dev/null
done

"${PSQL[@]}" <<'SQL' >/dev/null
CREATE FUNCTION _mg_num(v text) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT v::numeric $$;
CREATE FUNCTION _mg_int(v text) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT v::int $$;
CREATE FUNCTION _mg_mes(v text) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT v::int $$;
CREATE FUNCTION _mkt_num(v text) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT v::numeric $$;
CREATE FUNCTION _mkt_mes(v text) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT v::int $$;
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
SQL

"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/v166_market_ai_global_country_and_cx9l_normalization.sql" >/dev/null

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