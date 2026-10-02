#!/usr/bin/env bash
set -euo pipefail

# Run the real migration against synthetic rows in a disposable LOCAL database.
# This script does not use any project connection string or Supabase credential.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
PG_BIN="$(dirname "$(command -v psql)")"
TMP="$(mktemp -d /tmp/argentina-destinations.XXXXXX)"
PORT="$((56000 + RANDOM % 1000))"
PG_USER="$(id -un)"
cleanup() {
  "$PG_BIN/pg_ctl" -D "$TMP/data" -m fast stop >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT
mkdir -p "$TMP/socket"
"$PG_BIN/initdb" -D "$TMP/data" --no-locale -E UTF8 >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP/socket" -w start >/dev/null
"$PG_BIN/createdb" -h "$TMP/socket" -p "$PORT" -U "$PG_USER" argentina_validate
PSQL=("$PG_BIN/psql" -X -v ON_ERROR_STOP=1 -h "$TMP/socket" -p "$PORT" -U "$PG_USER" -d argentina_validate)
"${PSQL[@]}" <<'SQL' >/dev/null
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE FUNCTION public._mkt_num(v text) RETURNS numeric LANGUAGE sql IMMUTABLE
AS $$ SELECT coalesce(nullif(v, '')::numeric, 0) $$;
CREATE FUNCTION public._market_ai_fold_text(v text) RETURNS text LANGUAGE sql IMMUTABLE
AS $$ SELECT upper(v) $$;
CREATE TABLE public."EXP_ARGENTINA" (
  "Exportador" text, "País de Destino" text, "TIPO" text,
  "SEG PRECO" text, "Marca ou Descricao" text,
  "U$S FOB" text, "C9L" text, "ANO" text
);
INSERT INTO public."EXP_ARGENTINA" VALUES
  ('RUTINI WINES', 'PARAGUAY', 'WINE', 'A', '', '100', '10', '2025'),
  ('RUTINI WINES', ' Paraguay ', 'WINE', 'A', '', '200', '2', '2025'),
  ('RUTINI WINES', 'BRAZIL', 'WINE', 'B', '', '250', '25', '2025'),
  ('RUTINI WINES', 'United   Kingdom', 'SPARKLING', 'B', '', '50', '5', '2025'),
  ('RUTINI WINES', 'UNITED KINGDOM', 'SPARKLING', 'B', '', '50', '5', '2025'),
  ('OTHER EXPORTER', 'Paraguay', 'SPARKLING', 'A', '', '900', '90', '2025'),
  ('RUTINI WINES', 'PARAGUAY', 'WINE', 'A', '', '9999', '1', '2024');
SQL
"${PSQL[@]}" -f "$ROOT/supabase/migrations/v194_exp_argentina_destination_grouping.sql" >/dev/null
"${PSQL[@]}" <<'SQL'
DO $tests$
DECLARE result record; count_rows integer;
BEGIN
  -- Combined Paraguay wins Top 1 even though neither original spelling did.
  SELECT * INTO result FROM public.market_ai_filtered_exp_argentina(
    p_dimension => 'pais_destino', p_ano => 2025, p_top_n => 1,
    p_filter_dim_1 => 'exportador', p_filter_val_1 => 'RUTINI WINES'
  );
  IF result.entity <> 'PARAGUAY' OR result.share_pct <> 46.2
     OR result.avg_price_c9l <> 25.0 OR result.volume_cx9l <> 12 THEN
    RAISE EXCEPTION 'Merged Top N / weighted price / denominator failed: %', row_to_json(result);
  END IF;
  -- Volume ranking changes the winner and denominator, not the price formula.
  SELECT * INTO result FROM public.market_ai_filtered_exp_argentina(
    p_dimension => 'pais_destino', p_ano => 2025, p_top_n => 1, p_rank_by => 'volume',
    p_filter_dim_1 => 'exportador', p_filter_val_1 => 'RUTINI WINES'
  );
  IF result.entity <> 'BRAZIL' OR result.share_pct <> 53.2 OR result.avg_price_c9l <> 10 THEN
    RAISE EXCEPTION 'Volume ranking failed: %', row_to_json(result);
  END IF;
  SELECT count(*) INTO count_rows FROM public.market_ai_filtered_exp_argentina(
    p_dimension => 'pais_destino', p_ano => 2025,
    p_filter_dim_1 => 'exportador', p_filter_val_1 => 'RUTINI WINES'
  ) WHERE entity = 'PARAGUAY';
  IF count_rows <> 1 THEN RAISE EXCEPTION 'Destination casing is still duplicated'; END IF;
  -- Product AND exporter filters and country whitespace normalization.
  SELECT * INTO result FROM public.market_ai_filtered_exp_argentina(
    p_dimension => 'pais_destino', p_ano => 2025,
    p_filter_dim_1 => 'exportador', p_filter_val_1 => 'RUTINI WINES',
    p_filter_dim_2 => 'tipo', p_filter_val_2 => 'SPARKLING'
  );
  IF result.entity <> 'UNITED KINGDOM' OR result.share_pct <> 100 OR result.volume_cx9l <> 10 THEN
    RAISE EXCEPTION 'Product filter / whitespace grouping failed: %', row_to_json(result);
  END IF;
  -- Removing exporter really queries all sparkling exports.
  SELECT * INTO result FROM public.market_ai_filtered_exp_argentina(
    p_dimension => 'pais_destino', p_ano => 2025, p_top_n => 1,
    p_filter_dim_1 => 'tipo', p_filter_val_1 => 'SPARKLING'
  );
  IF result.entity <> 'PARAGUAY' OR result.share_pct <> 90 THEN
    RAISE EXCEPTION 'Full product scope failed: %', row_to_json(result);
  END IF;
END;
$tests$;
SQL
echo "Argentina destination migration: local fixture checks passed."