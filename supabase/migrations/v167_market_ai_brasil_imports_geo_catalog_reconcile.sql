-- Reconciles the Brasil Importação geography catalog after a bulk table
-- promotion. Safe to run whether or not the earlier catalog migration landed.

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

REVOKE ALL ON FUNCTION market_ai_normalize_brasil_imports_geography(text) FROM PUBLIC;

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

REVOKE ALL ON FUNCTION refresh_market_ai_brasil_imports_geography_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION refresh_market_ai_brasil_imports_geography_catalog() TO service_role;
GRANT SELECT ON market_ai_brasil_imports_geography_catalog TO service_role;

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

REVOKE ALL ON FUNCTION market_ai_refresh_brasil_imports_geography_catalog_trigger() FROM PUBLIC;

DROP TRIGGER IF EXISTS market_ai_brasil_imports_geography_catalog_refresh
  ON market_brasil_imports;
CREATE TRIGGER market_ai_brasil_imports_geography_catalog_refresh
AFTER INSERT OR DELETE OR UPDATE OF "REGIAO", "DOC"
ON market_brasil_imports
FOR EACH STATEMENT
EXECUTE FUNCTION market_ai_refresh_brasil_imports_geography_catalog_trigger();

SELECT refresh_market_ai_brasil_imports_geography_catalog();

SELECT dimension, display_value, source_row_count
FROM market_ai_brasil_imports_geography_catalog
WHERE normalized_value = 'provence';