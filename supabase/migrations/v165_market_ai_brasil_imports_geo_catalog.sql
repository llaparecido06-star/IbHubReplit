-- v165: catalog real values from the independent REGIAO and DOC columns.
-- It is intentionally derived from market_brasil_imports instead of maintaining
-- a hand-written list of wine places.

CREATE TABLE IF NOT EXISTS market_ai_brasil_imports_geography_catalog (
  dimension text NOT NULL CHECK (dimension IN ('regiao', 'doc')),
  display_value text NOT NULL,
  normalized_value text NOT NULL,
  source_row_count bigint NOT NULL DEFAULT 0,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dimension, normalized_value)
);

ALTER TABLE market_ai_brasil_imports_geography_catalog ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION market_ai_normalize_brasil_imports_geography(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT trim(regexp_replace(
    lower(translate(coalesce(p_value, ''),
      'ÁÀÃÂÄáàãâäÉÊËéêëÍÎÏíîïÓÔÕÖóôõöÚÛÜúûüÇçÑñ',
      'AAAAAaaaaaEEEeeeIIIiiiOOOOooooUUUuuuCcNn'
    )),
    '[^a-z0-9]+', ' ', 'g'
  ));
$fn$;

CREATE OR REPLACE FUNCTION refresh_market_ai_brasil_imports_geography_catalog()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  refresh_started timestamptz := clock_timestamp();
BEGIN
  WITH source_terms AS (
    SELECT 'regiao'::text AS dimension, trim("REGIAO"::text) AS display_value
    FROM market_brasil_imports
    UNION ALL
    SELECT 'doc'::text AS dimension, trim("DOC"::text) AS display_value
    FROM market_brasil_imports
  ), clean_terms AS (
    SELECT
      dimension,
      display_value,
      market_ai_normalize_brasil_imports_geography(display_value) AS normalized_value
    FROM source_terms
    WHERE coalesce(trim(display_value), '') <> ''
  ), grouped_terms AS (
    SELECT dimension, min(display_value) AS display_value, normalized_value, count(*) AS source_row_count
    FROM clean_terms
    WHERE normalized_value NOT IN ('', '-', 'sem especificacao')
    GROUP BY dimension, normalized_value
  )
  INSERT INTO market_ai_brasil_imports_geography_catalog (
    dimension, display_value, normalized_value, source_row_count, refreshed_at
  )
  SELECT dimension, display_value, normalized_value, source_row_count, refresh_started
  FROM grouped_terms
  ON CONFLICT (dimension, normalized_value) DO UPDATE SET
    display_value = EXCLUDED.display_value,
    source_row_count = EXCLUDED.source_row_count,
    refreshed_at = EXCLUDED.refreshed_at;

  DELETE FROM market_ai_brasil_imports_geography_catalog
  WHERE refreshed_at < refresh_started;
END;
$fn$;

REVOKE ALL ON FUNCTION market_ai_normalize_brasil_imports_geography(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION refresh_market_ai_brasil_imports_geography_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION refresh_market_ai_brasil_imports_geography_catalog() TO service_role;
GRANT SELECT ON market_ai_brasil_imports_geography_catalog TO service_role;

SELECT refresh_market_ai_brasil_imports_geography_catalog();

-- Keep the catalog derived from the actual source after every batch load or
-- geography correction. This is statement-level so a CSV import refreshes once,
-- rather than once per source row.
CREATE OR REPLACE FUNCTION market_ai_refresh_brasil_imports_geography_catalog_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM refresh_market_ai_brasil_imports_geography_catalog();
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS market_ai_brasil_imports_geography_catalog_refresh
  ON market_brasil_imports;
CREATE TRIGGER market_ai_brasil_imports_geography_catalog_refresh
AFTER INSERT OR DELETE OR UPDATE OF "REGIAO", "DOC"
ON market_brasil_imports
FOR EACH STATEMENT
EXECUTE FUNCTION market_ai_refresh_brasil_imports_geography_catalog_trigger();

REVOKE ALL ON FUNCTION market_ai_refresh_brasil_imports_geography_catalog_trigger() FROM PUBLIC;

-- Existing installations already have canonical filtered, exact-price and
-- exact-total functions. Recreate their current bodies with DOC mapped to the
-- physical DOC column, avoiding overloaded signatures.
DO $$
DECLARE
  fn_name text;
  fn_oid oid;
  definition text;
  function_count integer;
BEGIN
  FOREACH fn_name IN ARRAY ARRAY[
    'market_brasil_imports_filtered',
    'market_ai_exact_trade_price_range',
    'market_ai_exact_trade_totals'
  ]
  LOOP
    SELECT count(*), max(p.oid)
    INTO function_count, fn_oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = fn_name;
    IF function_count <> 1 OR fn_oid IS NULL THEN
      RAISE EXCEPTION '% must have exactly one canonical signature before v165; found %', fn_name, function_count;
    END IF;
    definition := pg_get_functiondef(fn_oid);
    IF position('"subregiao":"SUBREGIAO"' IN definition) = 0 THEN
      RAISE EXCEPTION 'unexpected % geography map', fn_name;
    END IF;
    EXECUTE replace(definition, '"subregiao":"SUBREGIAO"', '"doc":"DOC"');
  END LOOP;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT oid::regprocedure AS sig
    FROM pg_proc
    WHERE proname IN (
      'market_brasil_imports_filtered',
      'market_ai_exact_trade_price_range',
      'market_ai_exact_trade_totals'
    )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;