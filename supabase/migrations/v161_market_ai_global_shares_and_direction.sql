-- v161_market_ai_global_shares_and_direction.sql
-- Global shares must use the selected IMP/EXP scope for all dimensions and
-- exact FOB/CX9L price ranges. Recreate canonical RPC signatures to avoid
-- PostgREST ambiguity from default-capable overloads.

-- ── Global ranking RPC: country base/origin, HTS category and HTS code ───────
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE proname = 'market_global_filtered'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE FUNCTION market_global_filtered(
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
  where_f text := 'TRUE';
  d text; v text; c text;
BEGIN
  FOR d, v IN SELECT * FROM (VALUES
      (p_filter_dim_1,p_filter_val_1),(p_filter_dim_2,p_filter_val_2),(p_filter_dim_3,p_filter_val_3),
      (p_filter_dim_4,p_filter_val_4),(p_filter_dim_5,p_filter_val_5),(p_filter_dim_6,p_filter_val_6)) AS f(d,v)
  LOOP
    c := CASE lower(coalesce(d,''))
      WHEN 'pais_origem'  THEN 'País de Origem'
      WHEN 'pais_base'    THEN 'país base'
      WHEN 'tipo'         THEN 'DESCRICAO HTS' -- legacy alias
      WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
      WHEN 'codigo_hts'   THEN 'Código HTS'
      ELSE NULL END;
    IF c IS NOT NULL AND coalesce(v,'') <> '' THEN
      where_f := where_f || format(' AND upper(%I::text) LIKE %L', c, '%' || upper(v) || '%');
    END IF;
  END LOOP;

  dim_col := CASE lower(coalesce(p_dimension,''))
    WHEN 'pais_origem'   THEN 'País de Origem'
    WHEN 'pais_base'     THEN 'país base'
    WHEN 'pais_destino'  THEN 'país base' -- legacy compatibility
    WHEN 'importador'    THEN 'país base' -- legacy compatibility
    WHEN 'tipo'          THEN 'DESCRICAO HTS'
    WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
    WHEN 'codigo_hts'    THEN 'Código HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN RETURN; END IF;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$I::text AS ent,
             _mg_num(("FOB US$")::text) AS fob,
             _mg_num(("CX9L")::text) AS cx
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
    dim_col,
    where_f,
    CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'fob' END
  )
  USING p_ano, p_ano_fim, p_mes, p_mes_fim, p_direcao, COALESCE(p_top_n, 15);
END;
$fn$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE proname = 'market_global_filtered'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- ── Exact row-level price filter: Global must retain the same IMP/EXP scope ──
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE proname = 'market_ai_exact_trade_price_range'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE FUNCTION market_ai_exact_trade_price_range(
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
  spec record; dim_col text; filter_col text; where_filters text := 'TRUE';
  price_expr text; value_expr text; volume_expr text; year_expr text; month_where text;
  direction_where text; rank_expr text; filter_item jsonb; filter_count int := 0;
BEGIN
  IF p_preco_min_usd IS NULL OR p_preco_max_usd IS NULL
     OR p_preco_min_usd < 0 OR p_preco_max_usd < p_preco_min_usd THEN RETURN; END IF;

  SELECT * INTO spec FROM (VALUES
    ('market_global','market_global','FOB','_mg_num','FOB US$','CX9L','ANO','MÊS','IMP/EXP',
      '{"pais_origem":"País de Origem","pais_base":"país base","tipo":"DESCRICAO HTS","categoria_hts":"DESCRICAO HTS","codigo_hts":"Código HTS"}'::jsonb),
    ('market_brasil_imports','market_brasil_imports','FOB','_mkt_num','FOB US$','C9L','ANO','MÊS',NULL,
      '{"marca":"MARCA RELATORIO","rotulo":"MARCA COMPLETA","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO FOB / C9L","seg":"SEG","uva":"UVA","regiao":"REGIAO","subregiao":"SUBREGIAO","continente":"CONTINENTE","distribuidor":"PROVÁVEL DISTRIBUIDOR","importador":"PROVÁVEL DISTRIBUIDOR","distribuicao":"DISTRIBUIÇÃO","tipo_espumantes":"TIPO ESPUMANTES","produto":"DESCRICAO_NCM","descricao_ncm":"DESCRICAO_NCM","formato_garrafa":"LITRO / GF"}'::jsonb),
    ('EXP_URUGUAI','EXP_URUGUAI','FOB','_mkt_num','U$S FOB','C9L','ANO','MÊS',NULL,
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG. PREÇO","despachante":"Despachante"}'::jsonb),
    ('EXP_CHILE','EXP_CHILE','FOB','_mkt_num','U$S FOB','C9L','YER','MONTH',NULL,
      '{"exportador":"EXPORTER","pais_destino":"DESTINATION","tipo":"TYPE","segmento":"VALUE SEGMENTATION","uva":"GRAPE","marca":"MARCA","cor":"COLOR"}'::jsonb),
    ('EXP_ARGENTINA','EXP_ARGENTINA','FOB','_mkt_num','U$S FOB','C9L','ANO',NULL,NULL,
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG PRECO","marca":"Marca ou Descricao"}'::jsonb),
    ('EXP_BRASIL','EXP_BRASIL','FOB','_mkt_num','FOB U$S','CX-9L','ANO','MES',NULL,
      '{"pais_destino":"DESTINO","tipo":"TIPO","segmento":"SEG PRECO","estado":"ESTADO"}'::jsonb),
    ('IMP_COLOMBIA','IMP_COLOMBIA','FOB','_mkt_num','FOB U$S','CXS - 9L','ANO','MES',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_EQUADOR','IMP_EQUADOR','FOB','_mkt_num','FOB U$S','C9L','ANO','MES',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO - VINA SAN PEDRO","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_MEXICO','IMP_MEXICO','CIF','_mkt_num','U$S CIF','CXS-9L','Ano','Mês',NULL,
      '{"importador":"Importador","pais_origem":"País de Orígen","tipo":"Tipo","segmento":"SEG VSP","fornecedor":"Fornecedor"}'::jsonb),
    ('IMP_PANAMA','IMP_PANAMA','FOB','_mkt_num','FOB U$S','CXS - 9L','ANO','MÊS',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_PERU','IMP_PERU','FOB','_mkt_num','FOB U$S','CX - 9L','ANO','MES',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG US$ / CX 9L","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_REPDOMINICANA','IMP_REPDOMINICANA','FOB','_mkt_num','FOB U$S','CXS - 9L','ANO','MÊS',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR","cor":"Cor"}'::jsonb)
  ) AS registry(base_key,physical_table,price_metric,num_fn,value_col,volume_col,year_col,month_col,direction_col,dim_map)
  WHERE lower(registry.base_key) = lower(coalesce(p_base,''));
  IF spec.base_key IS NULL THEN RETURN; END IF;
  dim_col := spec.dim_map ->> lower(coalesce(p_dimension,''));
  IF dim_col IS NULL THEN RETURN; END IF;

  IF jsonb_typeof(coalesce(p_filters,'[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= 6;
      filter_col := spec.dim_map ->> lower(coalesce(filter_item->>'dim',''));
      IF filter_col IS NOT NULL AND trim(coalesce(filter_item->>'val','')) <> '' THEN
        where_filters := where_filters || format(' AND upper(%I::text) LIKE %L',
          filter_col, '%' || upper(trim(filter_item->>'val')) || '%');
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  value_expr := format('%I(%I::text)',spec.num_fn,spec.value_col);
  volume_expr := format('%I(%I::text)',spec.num_fn,spec.volume_col);
  year_expr := CASE WHEN spec.base_key='market_global' THEN format('_mg_int(%I::text)',spec.year_col)
                    ELSE format('_mkt_num(%I::text)::int',spec.year_col) END;
  month_where := CASE WHEN spec.month_col IS NULL THEN 'TRUE'
    WHEN spec.base_key='market_global' THEN format('($3 IS NULL OR _mg_mes(%1$I::text) >= $3) AND ($4 IS NULL OR _mg_mes(%1$I::text) <= $4)',spec.month_col)
    ELSE format('($3 IS NULL OR _mkt_mes(%1$I::text) >= $3) AND ($4 IS NULL OR _mkt_mes(%1$I::text) <= $4)',spec.month_col) END;
  direction_where := CASE WHEN spec.direction_col IS NULL THEN 'TRUE'
    ELSE format('($8 IS NULL OR upper(%I::text) = upper($8))', spec.direction_col) END;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'amount' END;
  price_expr := format('(%s / NULLIF(%s,0))',value_expr,volume_expr);

  RETURN QUERY EXECUTE format($sql$
    WITH base AS (
      SELECT %1$I::text AS ent, %2$s AS amount, %3$s AS cx FROM %4$I
      WHERE ($1 IS NULL OR %5$s >= $1) AND ($2 IS NULL OR %5$s <= $2) AND (%6$s)
        AND %7$s > 0 AND %8$s >= $5 AND %8$s <= $6 AND (%9$s) AND (%10$s)
    ), aggregate AS (
      SELECT ent,SUM(amount) AS amount,SUM(cx) AS cx FROM base GROUP BY ent
    ), totals AS (
      SELECT NULLIF(SUM(%11$s),0) AS total FROM aggregate
    )
    SELECT row_number() OVER (ORDER BY aggregate.%11$s DESC)::int,
           COALESCE(NULLIF(trim(aggregate.ent),''),'Outros (sem especificação)'),
           round(aggregate.%11$s/totals.total*100,1),
           CASE WHEN aggregate.cx>0 THEN round(aggregate.amount/aggregate.cx,2) ELSE NULL END,
           round(aggregate.cx,1)
    FROM aggregate,totals ORDER BY aggregate.%11$s DESC LIMIT $7
  $sql$,dim_col,value_expr,volume_expr,spec.physical_table,year_expr,month_where,
    volume_expr,price_expr,where_filters,direction_where,rank_expr)
  USING p_ano_inicio,p_ano_fim,p_mes_min,p_mes_max,p_preco_min_usd,p_preco_max_usd,
    LEAST(GREATEST(COALESCE(p_top_n,15),1),20),p_direcao;
END;
$fn$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE proname = 'market_ai_exact_trade_price_range'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;