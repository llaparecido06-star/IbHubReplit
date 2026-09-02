-- All named Market AI filters must match regardless of accents in either the
-- user's question or the source dataset. Display values remain untouched.

CREATE OR REPLACE FUNCTION _market_ai_fold_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $fn$
  SELECT lower(translate(coalesce(p_value, ''),
    'ÁÀÃÂÄÅáàãâäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝŸýÿ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYYyy'
  ));
$fn$;

REVOKE ALL ON FUNCTION _market_ai_fold_text(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _market_ai_fold_text(text) TO service_role;

-- Patch the canonical analytical functions in place. Their signatures and
-- output contracts do not change; only text comparisons are folded on both
-- sides. This covers brands, labels, producers/exporters, importers/
-- distributors, suppliers, countries, regions, DOCs, grapes and categories.
DO $migration$
DECLARE
  fn record;
  original_ddl text;
  patched_ddl text;
BEGIN
  FOR fn IN
    SELECT p.oid, p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        '_mkt_filtered_generic',
        'market_brasil_imports_filtered',
        'market_ai_exact_trade_price_range',
        'market_ai_exact_trade_totals',
        'market_global_filtered',
        'market_global_exact_trade_price_range',
        'market_global_exact_trade_totals'
      )
  LOOP
    original_ddl := pg_get_functiondef(fn.oid);
    patched_ddl := original_ddl;

    patched_ddl := replace(
      patched_ddl,
      'upper(_mg_country_name(%I::text)) LIKE %L',
      '_market_ai_fold_text(_mg_country_name(%I::text)) LIKE _market_ai_fold_text(%L)'
    );
    patched_ddl := replace(
      patched_ddl,
      'upper(%I::text) LIKE %L',
      '_market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)'
    );

    IF patched_ddl <> original_ddl THEN
      EXECUTE patched_ddl;
    END IF;
  END LOOP;
END;
$migration$;

-- CREATE OR REPLACE can reset function ACLs. Restore the private service-role
-- contract for every function touched above.
DO $permissions$
DECLARE fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        '_mkt_filtered_generic',
        'market_brasil_imports_filtered',
        'market_ai_exact_trade_price_range',
        'market_ai_exact_trade_totals',
        'market_global_filtered',
        'market_global_exact_trade_price_range',
        'market_global_exact_trade_totals'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn.signature);
  END LOOP;
END;
$permissions$;
