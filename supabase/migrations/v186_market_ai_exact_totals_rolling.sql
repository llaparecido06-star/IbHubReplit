-- v186_market_ai_exact_totals_rolling.sql
-- Recreate exact totals with a month-accurate rolling window. This migration
-- intentionally drops every overload left by earlier deployments.

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
    WHERE proname = 'market_ai_exact_trade_totals'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE FUNCTION market_ai_exact_trade_totals(
  p_base text,
  p_ano_inicio int DEFAULT NULL,
  p_ano_fim int DEFAULT NULL,
  p_mes_min int DEFAULT NULL,
  p_mes_max int DEFAULT NULL,
  p_filters jsonb DEFAULT '[]'::jsonb,
  p_produtos text[] DEFAULT NULL,
  p_preco_min_usd numeric DEFAULT NULL,
  p_preco_max_usd numeric DEFAULT NULL,
  p_direcao text DEFAULT NULL,
  p_rolling_months int DEFAULT NULL
) RETURNS TABLE(total_fob numeric, total_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  spec record;
  filter_item jsonb;
  filter_col text;
  filter_count int := 0;
  product text;
  product_values text[] := ARRAY[]::text[];
  where_filters text := 'TRUE';
  year_expr text;
  month_where text;
  direction_where text;
  fob_expr text;
  volume_expr text;
BEGIN
  SELECT * INTO spec FROM (VALUES
    ('market_global', 'market_global', '_mg_num', '_mg_int', '_mg_mes', 'FOB US$', 'CX9L', 'ANO', 'MÊS', 'IMP/EXP', 'Código HTS', '{"pais_origem":"País de Origem","pais_base":"país base","tipo":"DESCRICAO HTS","categoria_hts":"DESCRICAO HTS","codigo_hts":"Código HTS"}'::jsonb),
    ('market_brasil_imports', 'market_brasil_imports', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB US$', 'C9L', 'ANO', 'MÊS', NULL, 'DESCRICAO_NCM', '{"marca":"MARCA RELATORIO","rotulo":"MARCA COMPLETA","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO FOB / C9L","seg":"SEG","uva":"UVA","regiao":"REGIAO","subregiao":"SUBREGIAO","continente":"CONTINENTE","distribuidor":"PROVÁVEL DISTRIBUIDOR","importador":"PROVÁVEL DISTRIBUIDOR","distribuicao":"DISTRIBUIÇÃO","tipo_espumantes":"TIPO ESPUMANTES","produto":"DESCRICAO_NCM","descricao_ncm":"DESCRICAO_NCM","formato_garrafa":"LITRO / GF"}'::jsonb),
    ('EXP_URUGUAI', 'EXP_URUGUAI', '_mkt_num', '_mkt_num', '_mkt_mes', 'U$S FOB', 'C9L', 'ANO', 'MÊS', NULL, 'TIPO', '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG. PREÇO","despachante":"Despachante"}'::jsonb),
    ('EXP_CHILE', 'EXP_CHILE', '_mkt_num', '_mkt_num', '_mkt_mes', 'U$S FOB', 'C9L', 'YER', 'MONTH', NULL, 'TYPE', '{"exportador":"EXPORTER","pais_destino":"DESTINATION","tipo":"TYPE","segmento":"VALUE SEGMENTATION","uva":"GRAPE","marca":"MARCA","cor":"COLOR"}'::jsonb),
    ('EXP_ARGENTINA', 'EXP_ARGENTINA', '_mkt_num', '_mkt_num', '_mkt_mes', 'U$S FOB', 'C9L', 'ANO', 'Data', NULL, 'TIPO', '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG PRECO","marca":"Marca ou Descricao"}'::jsonb),
    ('EXP_BRASIL', 'EXP_BRASIL', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB U$S', 'CX-9L', 'ANO', 'MES', NULL, 'TIPO', '{"pais_destino":"DESTINO","tipo":"TIPO","segmento":"SEG PRECO","estado":"ESTADO"}'::jsonb),
    ('IMP_COLOMBIA', 'IMP_COLOMBIA', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB U$S', 'CXS - 9L', 'ANO', 'MES', NULL, 'TIPO', '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_EQUADOR', 'IMP_EQUADOR', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB U$S', 'C9L', 'ANO', 'MES', NULL, 'TIPO', '{"importador":"IMPORTADOR","pais_origem":"ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO - VINA SAN PEDRO","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_MEXICO', 'IMP_MEXICO', '_mkt_num', '_mkt_num', '_mkt_mes', 'U$S CIF', 'CXS-9L', 'Ano', 'Mês', NULL, 'Tipo', '{"importador":"Importador","pais_origem":"País de Orígen","tipo":"Tipo","segmento":"SEG VSP","fornecedor":"Fornecedor"}'::jsonb),
    ('IMP_PANAMA', 'IMP_PANAMA', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS', NULL, 'TIPO', '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_PERU', 'IMP_PERU', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB U$S', 'CX - 9L', 'ANO', 'MES', NULL, 'TIPO', '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG US$ / CX 9L","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_REPDOMINICANA', 'IMP_REPDOMINICANA', '_mkt_num', '_mkt_num', '_mkt_mes', 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS', NULL, 'TIPO', '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR","cor":"Cor"}'::jsonb)
  ) AS registry(base_key, physical_table, number_fn, year_fn, month_fn, fob_col, volume_col, year_col, month_col, direction_col, product_col, dim_map)
  WHERE lower(registry.base_key) = lower(coalesce(p_base, ''));

  IF spec.base_key IS NULL THEN RAISE EXCEPTION 'Base sem totais financeiros: %', coalesce(p_base, ''); END IF;
  IF p_preco_min_usd IS NOT NULL AND p_preco_max_usd IS NOT NULL AND p_preco_max_usd < p_preco_min_usd THEN RAISE EXCEPTION 'Faixa de preço inválida'; END IF;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= CASE WHEN spec.base_key = 'market_brasil_imports' THEN 10 ELSE 6 END;
      filter_col := spec.dim_map ->> lower(coalesce(filter_item->>'dim', ''));
      IF filter_col IS NOT NULL AND trim(coalesce(filter_item->>'val', '')) <> '' THEN
        where_filters := where_filters || format(' AND upper(%I::text) LIKE %L', filter_col, '%' || upper(trim(filter_item->>'val')) || '%');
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
      where_filters := where_filters || format(' AND upper(%I::text) = ANY (ARRAY[%s])', spec.product_col, array_to_string(product_values, ','));
    END IF;
  END IF;

  year_expr := format('%I(%I::text)::int', spec.year_fn, spec.year_col);
  month_where := CASE WHEN spec.month_col IS NULL THEN 'TRUE'
    ELSE format(
      '($8 IS NULL AND ($3 IS NULL OR %1$I(%2$I::text) >= $3) AND ($4 IS NULL OR %1$I(%2$I::text) <= $4)) OR ($8 IS NOT NULL AND $4 IS NOT NULL AND (%3$s * 12 + %1$I(%2$I::text)) BETWEEN ($2 * 12 + $4 - $8 + 1) AND ($2 * 12 + $4))',
      spec.month_fn, spec.month_col, year_expr
    )
  END;
  direction_where := CASE WHEN spec.direction_col IS NULL THEN 'TRUE' ELSE format('($5 IS NULL OR upper(%I::text) = upper($5))', spec.direction_col) END;
  fob_expr := format('%I(%I::text)', spec.number_fn, spec.fob_col);
  volume_expr := format('%I(%I::text)', spec.number_fn, spec.volume_col);

  RETURN QUERY EXECUTE format($q$
    WITH source_rows AS (
      SELECT %1$s AS fob, %2$s AS cx FROM %3$I
      WHERE ($1 IS NULL OR %4$s >= $1) AND ($2 IS NULL OR %4$s <= $2)
        AND (%5$s) AND (%6$s) AND (%7$s)
    ), scoped_rows AS (
      SELECT * FROM source_rows
      WHERE ($6 IS NULL OR fob / NULLIF(cx, 0) >= $6)
        AND ($7 IS NULL OR fob / NULLIF(cx, 0) <= $7)
    )
    SELECT COALESCE(SUM(fob), 0), COALESCE(SUM(cx), 0) FROM scoped_rows
  $q$, fob_expr, volume_expr, spec.physical_table, year_expr, month_where, direction_where, where_filters)
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max, p_direcao, p_preco_min_usd, p_preco_max_usd, p_rolling_months;
END;
$fn$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE proname = 'market_ai_exact_trade_totals'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', r.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;