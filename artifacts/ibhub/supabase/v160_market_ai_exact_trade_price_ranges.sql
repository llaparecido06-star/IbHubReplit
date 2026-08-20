-- v160_market_ai_exact_trade_price_ranges.sql
-- Exact row-level USD/C9L price filtering for every financial trade dataset.
-- The registry below is deliberately closed: callers cannot choose a table,
-- column, formula, or ranking dimension outside the supported definitions.

-- v159 added the two price arguments as an overload with defaults. PostgREST
-- cannot select between that and the legacy 20-argument signature when callers
-- omit the optional bounds, so retain only the default-capable signature.
DROP FUNCTION IF EXISTS market_brasil_imports_filtered(
  text, int, int, int, int, int, text, text[],
  text, text, text, text, text, text, text, text, text, text, text, text
);

CREATE OR REPLACE FUNCTION market_ai_exact_trade_price_range(
  p_base text,
  p_dimension text,
  p_ano_inicio int DEFAULT NULL,
  p_ano_fim int DEFAULT NULL,
  p_mes_min int DEFAULT NULL,
  p_mes_max int DEFAULT NULL,
  p_top_n int DEFAULT 15,
  p_rank_by text DEFAULT 'value',
  p_filters jsonb DEFAULT '[]'::jsonb,
  p_preco_min_usd numeric DEFAULT NULL,
  p_preco_max_usd numeric DEFAULT NULL
) RETURNS TABLE(
  rank int,
  entity text,
  share_pct numeric,
  avg_price_c9l numeric,
  volume_cx9l numeric
)
LANGUAGE plpgsql
STABLE
SET statement_timeout = '120s'
AS $fn$
DECLARE
  spec record;
  dim_col text;
  filter_col text;
  where_filters text := 'TRUE';
  price_expr text;
  value_expr text;
  volume_expr text;
  year_expr text;
  month_where text;
  rank_expr text;
  filter_item jsonb;
  filter_count int := 0;
BEGIN
  -- Do not return a broader ranking when a bound is malformed or absent.
  IF p_preco_min_usd IS NULL OR p_preco_max_usd IS NULL
     OR p_preco_min_usd < 0 OR p_preco_max_usd < p_preco_min_usd THEN
    RETURN;
  END IF;

  /*
   * b: physical table; value_col/volume_col: numerator and C9L denominator.
   * Mexico is deliberately the sole CIF entry. Every other trade dataset is
   * FOB/C9L. dim_map is also the server-side allow-list for dimensions.
   */
  SELECT * INTO spec
  FROM (VALUES
    ('market_global', 'market_global', 'FOB', '_mg_num', 'FOB US$', 'CX9L', 'ANO', 'MÊS',
      '{"pais_origem":"País de Origem","pais_base":"país base","tipo":"DESCRICAO HTS"}'::jsonb),
    ('market_brasil_imports', 'market_brasil_imports', 'FOB', '_mkt_num', 'FOB US$', 'C9L', 'ANO', 'MÊS',
      '{"marca":"MARCA RELATORIO","rotulo":"MARCA COMPLETA","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG","uva":"UVA","regiao":"REGIAO","subregiao":"SUBREGIAO","continente":"CONTINENTE","distribuidor":"PROVÁVEL DISTRIBUIDOR","distribuicao":"DISTRIBUIÇÃO","tipo_espumantes":"TIPO ESPUMANTES","produto":"DESCRICAO_NCM"}'::jsonb),
    ('EXP_URUGUAI', 'EXP_URUGUAI', 'FOB', '_mkt_num', 'U$S FOB', 'C9L', 'ANO', 'MÊS',
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG. PREÇO","despachante":"Despachante"}'::jsonb),
    ('EXP_CHILE', 'EXP_CHILE', 'FOB', '_mkt_num', 'U$S FOB', 'C9L', 'YER', 'MONTH',
      '{"exportador":"EXPORTER","pais_destino":"DESTINATION","tipo":"TYPE","segmento":"VALUE SEGMENTATION","uva":"GRAPE","marca":"MARCA","cor":"COLOR"}'::jsonb),
    ('EXP_ARGENTINA', 'EXP_ARGENTINA', 'FOB', '_mkt_num', 'U$S FOB', 'C9L', 'ANO', NULL,
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG PRECO","marca":"Marca ou Descricao"}'::jsonb),
    ('EXP_BRASIL', 'EXP_BRASIL', 'FOB', '_mkt_num', 'FOB U$S', 'CX-9L', 'ANO', 'MES',
      '{"pais_destino":"DESTINO","tipo":"TIPO","segmento":"SEG PRECO","estado":"ESTADO"}'::jsonb),
    ('IMP_COLOMBIA', 'IMP_COLOMBIA', 'FOB', '_mkt_num', 'FOB U$S', 'CXS - 9L', 'ANO', 'MES',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_EQUADOR', 'IMP_EQUADOR', 'FOB', '_mkt_num', 'FOB U$S', 'C9L', 'ANO', 'MES',
      '{"importador":"IMPORTADOR","pais_origem":"ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO - VINA SAN PEDRO","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_MEXICO', 'IMP_MEXICO', 'CIF', '_mkt_num', 'U$S CIF', 'CXS-9L', 'Ano', 'Mês',
      '{"importador":"Importador","pais_origem":"País de Orígen","tipo":"Tipo","segmento":"SEG VSP","fornecedor":"Fornecedor"}'::jsonb),
    ('IMP_PANAMA', 'IMP_PANAMA', 'FOB', '_mkt_num', 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_PERU', 'IMP_PERU', 'FOB', '_mkt_num', 'FOB U$S', 'CX - 9L', 'ANO', 'MÊS',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG US$ / CX 9L","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_REPDOMINICANA', 'IMP_REPDOMINICANA', 'FOB', '_mkt_num', 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR","cor":"Cor"}'::jsonb)
  ) AS registry(base_key, physical_table, price_metric, num_fn, value_col, volume_col, year_col, month_col, dim_map)
  WHERE lower(registry.base_key) = lower(coalesce(p_base, ''));

  IF spec.base_key IS NULL THEN
    RETURN;
  END IF;

  dim_col := spec.dim_map ->> lower(coalesce(p_dimension, ''));
  IF dim_col IS NULL THEN
    RETURN;
  END IF;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters)
    LOOP
      EXIT WHEN filter_count >= 6;
      filter_col := spec.dim_map ->> lower(coalesce(filter_item ->> 'dim', ''));
      IF filter_col IS NOT NULL AND trim(coalesce(filter_item ->> 'val', '')) <> '' THEN
        where_filters := where_filters || format(
          ' AND upper(%I::text) LIKE %L',
          filter_col,
          '%' || upper(trim(filter_item ->> 'val')) || '%'
        );
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  value_expr := format('%I(%I::text)', spec.num_fn, spec.value_col);
  volume_expr := format('%I(%I::text)', spec.num_fn, spec.volume_col);
  year_expr := CASE WHEN spec.base_key = 'market_global'
    THEN format('_mg_int(%I::text)', spec.year_col)
    ELSE format('_mkt_num(%I::text)::int', spec.year_col)
  END;
  month_where := CASE WHEN spec.month_col IS NULL THEN 'TRUE'
    WHEN spec.base_key = 'market_global' THEN format(
      '($3 IS NULL OR _mg_mes(%1$I::text) >= $3) AND ($4 IS NULL OR _mg_mes(%1$I::text) <= $4)',
      spec.month_col
    )
    ELSE format(
      '($3 IS NULL OR _mkt_mes(%1$I::text) >= $3) AND ($4 IS NULL OR _mkt_mes(%1$I::text) <= $4)',
      spec.month_col
    )
  END;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by, 'value')) IN ('volume', 'cx9l', 'vol') THEN 'cx' ELSE 'amount' END;
  price_expr := format('(%s / NULLIF(%s, 0))', value_expr, volume_expr);

  RETURN QUERY EXECUTE format($sql$
    WITH base AS (
      SELECT %1$I::text AS ent,
             %2$s AS amount,
             %3$s AS cx
      FROM %4$I
      WHERE ($1 IS NULL OR %5$s >= $1)
        AND ($2 IS NULL OR %5$s <= $2)
        AND (%6$s)
        AND %7$s > 0
        AND %8$s >= $5
        AND %8$s <= $6
        AND (%9$s)
    ), aggregate AS (
      SELECT ent, SUM(amount) AS amount, SUM(cx) AS cx
      FROM base
      GROUP BY ent
    ), totals AS (
      SELECT NULLIF(SUM(%10$s), 0) AS total FROM aggregate
    )
    SELECT row_number() OVER (ORDER BY aggregate.%10$s DESC)::int,
           COALESCE(NULLIF(trim(aggregate.ent), ''), 'Outros (sem especificação)'),
           round(aggregate.%10$s / totals.total * 100, 1),
           CASE WHEN aggregate.cx > 0 THEN round(aggregate.amount / aggregate.cx, 2) ELSE NULL END,
           round(aggregate.cx, 1)
    FROM aggregate, totals
    ORDER BY aggregate.%10$s DESC
    LIMIT $7
  $sql$,
    dim_col, value_expr, volume_expr, spec.physical_table, year_expr, month_where,
    volume_expr, price_expr, where_filters, rank_expr
  )
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max, p_preco_min_usd, p_preco_max_usd,
        LEAST(GREATEST(COALESCE(p_top_n, 15), 1), 20);
END;
$fn$;

REVOKE ALL ON FUNCTION market_ai_exact_trade_price_range(text,text,int,int,int,int,int,text,jsonb,numeric,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_ai_exact_trade_price_range(text,text,int,int,int,int,int,text,jsonb,numeric,numeric) TO service_role;