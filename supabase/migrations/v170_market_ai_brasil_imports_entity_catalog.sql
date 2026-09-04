-- Catálogo semântico dos valores reais usados pela IA de Mercado em Brasil
-- Importação. Mantém o texto físico rastreável e oferece uma camada canônica
-- para variações de acento, pontuação, caixa e aliases confirmados.

CREATE TABLE IF NOT EXISTS market_ai_brasil_imports_entity_catalog (
  dimension text NOT NULL CHECK (dimension IN (
    'pais_origem', 'distribuidor', 'regiao', 'doc', 'produtor', 'rotulo'
  )),
  display_value text NOT NULL,
  normalized_value text NOT NULL,
  source_row_count bigint NOT NULL DEFAULT 0,
  first_year integer,
  last_year integer,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dimension, normalized_value)
);

CREATE TABLE IF NOT EXISTS market_ai_brasil_imports_entity_aliases (
  dimension text NOT NULL,
  alias_value text NOT NULL,
  normalized_alias text NOT NULL,
  canonical_normalized_value text NOT NULL,
  confirmed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dimension, normalized_alias),
  FOREIGN KEY (dimension, canonical_normalized_value)
    REFERENCES market_ai_brasil_imports_entity_catalog(dimension, normalized_value)
    ON UPDATE CASCADE ON DELETE CASCADE
);

ALTER TABLE market_ai_brasil_imports_entity_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_ai_brasil_imports_entity_aliases ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION market_ai_normalize_brasil_imports_entity(p_value text)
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

REVOKE ALL ON FUNCTION market_ai_normalize_brasil_imports_entity(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION refresh_market_ai_brasil_imports_entity_catalog()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  refresh_started timestamptz := clock_timestamp();
BEGIN
  WITH source_terms AS (
    SELECT 'pais_origem'::text AS dimension, trim("PAIS ORIGEM"::text) AS display_value, "ANO"::integer AS source_year
    FROM market_brasil_imports
    UNION ALL
    SELECT 'distribuidor', trim("PROVÁVEL DISTRIBUIDOR"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'regiao', trim("REGIAO"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'doc', trim("DOC"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'produtor', trim("MARCA RELATORIO"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'rotulo', trim("MARCA COMPLETA"::text), "ANO"::integer FROM market_brasil_imports
  ), clean_terms AS (
    SELECT
      dimension,
      display_value,
      market_ai_normalize_brasil_imports_entity(display_value) AS normalized_value,
      source_year
    FROM source_terms
    WHERE coalesce(trim(display_value), '') <> ''
  ), grouped_terms AS (
    SELECT
      dimension,
      min(display_value) AS display_value,
      normalized_value,
      count(*) AS source_row_count,
      min(source_year) AS first_year,
      max(source_year) AS last_year
    FROM clean_terms
    WHERE normalized_value NOT IN ('', '-', 'sem especificacao')
    GROUP BY dimension, normalized_value
  )
  INSERT INTO market_ai_brasil_imports_entity_catalog (
    dimension, display_value, normalized_value, source_row_count,
    first_year, last_year, refreshed_at
  )
  SELECT
    dimension, display_value, normalized_value, source_row_count,
    first_year, last_year, refresh_started
  FROM grouped_terms
  ON CONFLICT (dimension, normalized_value) DO UPDATE SET
    display_value = EXCLUDED.display_value,
    source_row_count = EXCLUDED.source_row_count,
    first_year = EXCLUDED.first_year,
    last_year = EXCLUDED.last_year,
    refreshed_at = EXCLUDED.refreshed_at;

  DELETE FROM market_ai_brasil_imports_entity_catalog
  WHERE refreshed_at < refresh_started;
END;
$fn$;

REVOKE ALL ON FUNCTION refresh_market_ai_brasil_imports_entity_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION refresh_market_ai_brasil_imports_entity_catalog() TO service_role;
GRANT SELECT ON market_ai_brasil_imports_entity_catalog TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON market_ai_brasil_imports_entity_aliases TO service_role;

CREATE OR REPLACE FUNCTION market_ai_refresh_brasil_imports_entity_catalog_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM refresh_market_ai_brasil_imports_entity_catalog();
  RETURN NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION market_ai_refresh_brasil_imports_entity_catalog_trigger() FROM PUBLIC;

DROP TRIGGER IF EXISTS market_ai_brasil_imports_entity_catalog_refresh
  ON market_brasil_imports;
CREATE TRIGGER market_ai_brasil_imports_entity_catalog_refresh
AFTER INSERT OR DELETE OR UPDATE OF
  "PAIS ORIGEM", "PROVÁVEL DISTRIBUIDOR", "REGIAO", "DOC",
  "MARCA RELATORIO", "MARCA COMPLETA"
ON market_brasil_imports
FOR EACH STATEMENT
EXECUTE FUNCTION market_ai_refresh_brasil_imports_entity_catalog_trigger();

SELECT refresh_market_ai_brasil_imports_entity_catalog();
