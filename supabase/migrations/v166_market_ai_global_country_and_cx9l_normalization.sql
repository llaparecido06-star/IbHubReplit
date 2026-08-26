-- v166_market_ai_global_country_and_cx9l_normalization.sql
-- Global source rows contain two data-quality quirks that must be normalized
-- before aggregation:
--   1. country names can appear in multiple languages/codes;
--   2. a small set of CX9L values is 1,000x too large, producing impossible
--      sub-US$1/C9L prices (observed for Paraguay imports from Brazil/Argentina).
-- Keep the source table immutable and normalize only in the analytical RPC.

CREATE OR REPLACE FUNCTION _mg_country_name(v text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT CASE upper(trim(replace(coalesce(v, ''), '.', '')))
    WHEN 'BR' THEN 'BRASIL'
    WHEN 'BRAZIL' THEN 'BRASIL'
    WHEN 'BRASIL' THEN 'BRASIL'
    WHEN 'ARGENTINA' THEN 'ARGENTINA'
    WHEN 'CHILE' THEN 'CHILE'
    WHEN 'URUGUAY' THEN 'URUGUAI'
    WHEN 'URUGUAI' THEN 'URUGUAI'
    WHEN 'PARAGUAY' THEN 'PARAGUAI'
    WHEN 'PARAGUAI' THEN 'PARAGUAI'
    WHEN 'FRANCE' THEN 'FRANÇA'
    WHEN 'FRANCA' THEN 'FRANÇA'
    WHEN 'FRANÇA' THEN 'FRANÇA'
    WHEN 'ITALY' THEN 'ITÁLIA'
    WHEN 'ITALIA' THEN 'ITÁLIA'
    WHEN 'ITÁLIA' THEN 'ITÁLIA'
    WHEN 'SPAIN' THEN 'ESPANHA'
    WHEN 'ESPAÑA' THEN 'ESPANHA'
    WHEN 'ESPANHA' THEN 'ESPANHA'
    WHEN 'PORTUGAL' THEN 'PORTUGAL'
    WHEN 'GERMANY' THEN 'ALEMANHA'
    WHEN 'FR GERMANY' THEN 'ALEMANHA'
    WHEN 'DEUTSCHLAND' THEN 'ALEMANHA'
    WHEN 'ALEMANHA' THEN 'ALEMANHA'
    WHEN 'US' THEN 'EUA'
    WHEN 'USA' THEN 'EUA'
    WHEN 'UNITED STATES' THEN 'EUA'
    WHEN 'UNITED STATES OF AMERICA' THEN 'EUA'
    WHEN 'ESTADOS UNIDOS' THEN 'EUA'
    WHEN 'EUA' THEN 'EUA'
    WHEN 'SOUTH AFRICA' THEN 'ÁFRICA DO SUL'
    WHEN 'AFRICA DO SUL' THEN 'ÁFRICA DO SUL'
    WHEN 'ÁFRICA DO SUL' THEN 'ÁFRICA DO SUL'
    WHEN 'AUSTRALIA' THEN 'AUSTRÁLIA'
    WHEN 'AUSTRÁLIA' THEN 'AUSTRÁLIA'
    WHEN 'NEW ZEALAND' THEN 'NOVA ZELÂNDIA'
    WHEN 'NOVA ZELÂNDIA' THEN 'NOVA ZELÂNDIA'
    WHEN 'UNITED KINGDOM' THEN 'REINO UNIDO'
    WHEN 'UK' THEN 'REINO UNIDO'
    WHEN 'REINO UNIDO' THEN 'REINO UNIDO'
    WHEN 'NETHERLANDS' THEN 'PAÍSES BAIXOS'
    WHEN 'HOLANDA' THEN 'PAÍSES BAIXOS'
    WHEN 'PAÍSES BAIXOS' THEN 'PAÍSES BAIXOS'
    WHEN 'COLOMBIA' THEN 'COLÔMBIA'
    WHEN 'COLÔMBIA' THEN 'COLÔMBIA'
    WHEN 'MEXICO' THEN 'MÉXICO'
    WHEN 'MÉXICO' THEN 'MÉXICO'
    WHEN 'PANAMA' THEN 'PANAMÁ'
    WHEN 'PANAMÁ' THEN 'PANAMÁ'
    ELSE trim(coalesce(v, ''))
  END
$fn$;

CREATE OR REPLACE FUNCTION _mg_global_cx9l(fob_text text, cx_text text) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $fn$
DECLARE
  fob numeric := _mg_num(fob_text);
  cx numeric := _mg_num(cx_text);
BEGIN
  -- Wine customs rows below US$1/C9L are data-scale errors in this source.
  -- The affected raw CX9L values carry exactly three extra decimal places.
  IF fob > 0 AND cx > 0 AND fob / cx < 1 THEN
    RETURN cx / 1000;
  END IF;
  RETURN cx;
END;
$fn$;

CREATE OR REPLACE FUNCTION market_global_filtered(
  p_dimension    text,
  p_ano          int  DEFAULT NULL,
  p_mes          int  DEFAULT NULL,
  p_mes_fim      int  DEFAULT NULL,
  p_top_n        int  DEFAULT 15,
  p_rank_by      text DEFAULT 'value',
  p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL,
  p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL,
  p_filter_dim_3 text DEFAULT NULL, p_filter_val_3 text DEFAULT NULL,
  p_filter_dim_4 text DEFAULT NULL, p_filter_val_4 text DEFAULT NULL,
  p_filter_dim_5 text DEFAULT NULL, p_filter_val_5 text DEFAULT NULL,
  p_filter_dim_6 text DEFAULT NULL, p_filter_val_6 text DEFAULT NULL,
  p_ano_fim      int  DEFAULT NULL,
  p_direcao      text DEFAULT NULL
) RETURNS TABLE(entity text, share_pct numeric, volume_cx9l numeric, fob_usd numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dim_col text;
  entity_expr text;
  where_f text := 'TRUE';
  d text; v text; c text;
BEGIN
  FOR d, v IN SELECT * FROM (VALUES
      (p_filter_dim_1,p_filter_val_1),(p_filter_dim_2,p_filter_val_2),(p_filter_dim_3,p_filter_val_3),
      (p_filter_dim_4,p_filter_val_4),(p_filter_dim_5,p_filter_val_5),(p_filter_dim_6,p_filter_val_6)) AS f(d,v)
  LOOP
    c := CASE lower(coalesce(d,''))
      WHEN 'pais_origem'   THEN 'País de Origem'
      WHEN 'pais_base'     THEN 'país base'
      WHEN 'tipo'          THEN 'DESCRICAO HTS'
      WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
      WHEN 'codigo_hts'    THEN 'Código HTS'
      ELSE NULL END;
    IF c IS NOT NULL AND coalesce(v,'') <> '' THEN
      IF lower(d) IN ('pais_origem', 'pais_base') THEN
        where_f := where_f || format(
          ' AND upper(_mg_country_name(%I::text)) LIKE %L',
          c,
          '%' || upper(_mg_country_name(v)) || '%'
        );
      ELSE
        where_f := where_f || format(' AND upper(%I::text) LIKE %L', c, '%' || upper(v) || '%');
      END IF;
    END IF;
  END LOOP;

  dim_col := CASE lower(coalesce(p_dimension,''))
    WHEN 'pais_origem'   THEN 'País de Origem'
    WHEN 'pais_base'     THEN 'país base'
    WHEN 'pais_destino'  THEN 'país base'
    WHEN 'importador'    THEN 'país base'
    WHEN 'tipo'          THEN 'DESCRICAO HTS'
    WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
    WHEN 'codigo_hts'    THEN 'Código HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN RETURN; END IF;

  entity_expr := CASE
    WHEN lower(coalesce(p_dimension,'')) IN ('pais_origem','pais_base','pais_destino','importador')
      THEN format('_mg_country_name(%I::text)', dim_col)
    ELSE format('%I::text', dim_col)
  END;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$s AS ent,
             _mg_num(("FOB US$")::text) AS fob,
             _mg_global_cx9l(("FOB US$")::text, ("CX9L")::text) AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) >= $1)
        AND ($2 IS NULL OR _mg_int(("ANO")::text) <= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) >= $3)
        AND ($4 IS NULL OR _mg_mes(("MÊS")::text) <= $4)
        AND ($5 IS NULL OR upper("IMP/EXP"::text) = upper($5))
        AND (%2$s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%3$s),0) AS total FROM agg
    )
    SELECT COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%3$s / tot.total * 100, 1),
           round(agg.cx, 1),
           round(agg.fob, 2)
    FROM agg, tot
    ORDER BY agg.%3$s DESC
    LIMIT $6
  $q$,
    entity_expr,
    where_f,
    CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'fob' END
  )
  USING p_ano, p_ano_fim, p_mes, p_mes_fim, p_direcao, COALESCE(p_top_n, 15);
END;
$fn$;

REVOKE ALL ON FUNCTION _mg_country_name(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION _mg_global_cx9l(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _mg_country_name(text) TO service_role;
GRANT EXECUTE ON FUNCTION _mg_global_cx9l(text, text) TO service_role;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE proname = 'market_global_filtered'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- Price-constrained Global rankings need the same row-level volume and country
-- normalization as the unbounded ranking above. Keep a Global-specific RPC so
-- the generic registry for other datasets remains unchanged.
CREATE OR REPLACE FUNCTION market_global_exact_trade_price_range(
  p_base text, p_dimension text,
  p_ano_inicio int DEFAULT NULL, p_ano_fim int DEFAULT NULL,
  p_mes_min int DEFAULT NULL, p_mes_max int DEFAULT NULL,
  p_top_n int DEFAULT 15, p_rank_by text DEFAULT 'value',
  p_filters jsonb DEFAULT '[]'::jsonb,
  p_preco_min_usd numeric DEFAULT NULL, p_preco_max_usd numeric DEFAULT NULL,
  p_direcao text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dim_col text;
  entity_expr text;
  where_filters text := 'TRUE';
  filter_item jsonb;
  filter_dim text;
  filter_col text;
  filter_val text;
  filter_count int := 0;
  rank_expr text;
BEGIN
  IF lower(coalesce(p_base, '')) <> 'market_global'
     OR p_preco_min_usd IS NULL OR p_preco_max_usd IS NULL
     OR p_preco_min_usd < 0 OR p_preco_max_usd < p_preco_min_usd THEN
    RETURN;
  END IF;

  dim_col := CASE lower(coalesce(p_dimension, ''))
    WHEN 'pais_origem'   THEN 'País de Origem'
    WHEN 'pais_base'     THEN 'país base'
    WHEN 'tipo'          THEN 'DESCRICAO HTS'
    WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
    WHEN 'codigo_hts'    THEN 'Código HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN RETURN; END IF;

  entity_expr := CASE
    WHEN lower(p_dimension) IN ('pais_origem', 'pais_base')
      THEN format('_mg_country_name(%I::text)', dim_col)
    ELSE format('%I::text', dim_col)
  END;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= 6;
      filter_dim := lower(coalesce(filter_item->>'dim', ''));
      filter_val := trim(coalesce(filter_item->>'val', ''));
      filter_col := CASE filter_dim
        WHEN 'pais_origem'   THEN 'País de Origem'
        WHEN 'pais_base'     THEN 'país base'
        WHEN 'tipo'          THEN 'DESCRICAO HTS'
        WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
        WHEN 'codigo_hts'    THEN 'Código HTS'
        ELSE NULL END;
      IF filter_col IS NOT NULL AND filter_val <> '' THEN
        IF filter_dim IN ('pais_origem', 'pais_base') THEN
          where_filters := where_filters || format(
            ' AND upper(_mg_country_name(%I::text)) LIKE %L',
            filter_col,
            '%' || upper(_mg_country_name(filter_val)) || '%'
          );
        ELSE
          where_filters := where_filters || format(
            ' AND upper(%I::text) LIKE %L',
            filter_col,
            '%' || upper(filter_val) || '%'
          );
        END IF;
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  rank_expr := CASE
    WHEN lower(coalesce(p_rank_by, 'value')) IN ('volume', 'cx9l', 'vol') THEN 'cx'
    ELSE 'amount'
  END;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$s AS ent,
             _mg_num(("FOB US$")::text) AS amount,
             _mg_global_cx9l(("FOB US$")::text, ("CX9L")::text) AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) >= $1)
        AND ($2 IS NULL OR _mg_int(("ANO")::text) <= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) >= $3)
        AND ($4 IS NULL OR _mg_mes(("MÊS")::text) <= $4)
        AND ($8 IS NULL OR upper("IMP/EXP"::text) = upper($8))
        AND (%2$s)
    ), scoped AS (
      SELECT * FROM base
      WHERE cx > 0
        AND amount / NULLIF(cx, 0) >= $5
        AND amount / NULLIF(cx, 0) <= $6
    ), aggregate AS (
      SELECT ent, SUM(amount) AS amount, SUM(cx) AS cx
      FROM scoped
      GROUP BY ent
    ), totals AS (
      SELECT NULLIF(SUM(%3$s), 0) AS total FROM aggregate
    )
    SELECT row_number() OVER (ORDER BY aggregate.%3$s DESC)::int,
           COALESCE(NULLIF(trim(aggregate.ent), ''), 'Outros (sem especificação)'),
           round(aggregate.%3$s / totals.total * 100, 1),
           CASE WHEN aggregate.cx > 0 THEN round(aggregate.amount / aggregate.cx, 2) ELSE NULL END,
           round(aggregate.cx, 1)
    FROM aggregate, totals
    ORDER BY aggregate.%3$s DESC
    LIMIT $7
  $q$, entity_expr, where_filters, rank_expr)
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max,
        p_preco_min_usd, p_preco_max_usd,
        LEAST(GREATEST(COALESCE(p_top_n, 15), 1), 20), p_direcao;
END;
$fn$;

-- Exact totals feed Global time-series value, volume and average-price output.
-- They must use the same corrected rows and canonical country filters.
CREATE OR REPLACE FUNCTION market_global_exact_trade_totals(
  p_base text,
  p_ano_inicio int DEFAULT NULL,
  p_ano_fim int DEFAULT NULL,
  p_mes_min int DEFAULT NULL,
  p_mes_max int DEFAULT NULL,
  p_filters jsonb DEFAULT '[]'::jsonb,
  p_produtos text[] DEFAULT NULL,
  p_preco_min_usd numeric DEFAULT NULL,
  p_preco_max_usd numeric DEFAULT NULL,
  p_direcao text DEFAULT NULL
) RETURNS TABLE(total_fob numeric, total_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  filter_item jsonb;
  filter_dim text;
  filter_col text;
  filter_val text;
  filter_count int := 0;
  product text;
  product_values text[] := ARRAY[]::text[];
  where_filters text := 'TRUE';
BEGIN
  IF lower(coalesce(p_base, '')) <> 'market_global' THEN RETURN; END IF;
  IF p_preco_min_usd IS NOT NULL AND p_preco_max_usd IS NOT NULL
     AND p_preco_max_usd < p_preco_min_usd THEN
    RAISE EXCEPTION 'Faixa de preço inválida';
  END IF;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= 6;
      filter_dim := lower(coalesce(filter_item->>'dim', ''));
      filter_val := trim(coalesce(filter_item->>'val', ''));
      filter_col := CASE filter_dim
        WHEN 'pais_origem'   THEN 'País de Origem'
        WHEN 'pais_base'     THEN 'país base'
        WHEN 'tipo'          THEN 'DESCRICAO HTS'
        WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
        WHEN 'codigo_hts'    THEN 'Código HTS'
        ELSE NULL END;
      IF filter_col IS NOT NULL AND filter_val <> '' THEN
        IF filter_dim IN ('pais_origem', 'pais_base') THEN
          where_filters := where_filters || format(
            ' AND upper(_mg_country_name(%I::text)) LIKE %L',
            filter_col,
            '%' || upper(_mg_country_name(filter_val)) || '%'
          );
        ELSE
          where_filters := where_filters || format(
            ' AND upper(%I::text) LIKE %L',
            filter_col,
            '%' || upper(filter_val) || '%'
          );
        END IF;
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  IF p_produtos IS NOT NULL AND cardinality(p_produtos) > 0 THEN
    FOREACH product IN ARRAY p_produtos LOOP
      CONTINUE WHEN trim(coalesce(product, '')) = '';
      product_values := array_append(product_values, format('%L', upper(trim(product))));
    END LOOP;
    IF cardinality(product_values) > 0 THEN
      where_filters := where_filters || format(
        ' AND upper("Código HTS"::text) = ANY (ARRAY[%s])',
        array_to_string(product_values, ',')
      );
    END IF;
  END IF;

  RETURN QUERY EXECUTE format($q$
    WITH source_rows AS (
      SELECT _mg_num(("FOB US$")::text) AS fob,
             _mg_global_cx9l(("FOB US$")::text, ("CX9L")::text) AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) >= $1)
        AND ($2 IS NULL OR _mg_int(("ANO")::text) <= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) >= $3)
        AND ($4 IS NULL OR _mg_mes(("MÊS")::text) <= $4)
        AND ($5 IS NULL OR upper("IMP/EXP"::text) = upper($5))
        AND (%1$s)
    ), scoped_rows AS (
      SELECT * FROM source_rows
      WHERE ($6 IS NULL OR fob / NULLIF(cx, 0) >= $6)
        AND ($7 IS NULL OR fob / NULLIF(cx, 0) <= $7)
    )
    SELECT COALESCE(SUM(fob), 0), COALESCE(SUM(cx), 0)
    FROM scoped_rows
  $q$, where_filters)
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max,
        p_direcao, p_preco_min_usd, p_preco_max_usd;
END;
$fn$;

REVOKE ALL ON FUNCTION market_global_exact_trade_price_range(text,text,int,int,int,int,int,text,jsonb,numeric,numeric,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION market_global_exact_trade_totals(text,int,int,int,int,jsonb,text[],numeric,numeric,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_global_exact_trade_price_range(text,text,int,int,int,int,int,text,jsonb,numeric,numeric,text) TO service_role;
GRANT EXECUTE ON FUNCTION market_global_exact_trade_totals(text,int,int,int,int,jsonb,text[],numeric,numeric,text) TO service_role;