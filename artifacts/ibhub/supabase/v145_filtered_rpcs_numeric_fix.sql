-- v145_filtered_rpcs_numeric_fix.sql
-- Corrige as funções market_ai_filtered_* que quebram com "invalid input syntax
-- for type numeric" porque as colunas de valor são TEXTO com separador de milhar
-- (ex.: "1.430.0", "1.003.00", "4.986.67").
-- Bases afetadas: EXP_URUGUAI, EXP_CHILE, IMP_EQUADOR, IMP_PERU.
-- Retorno idêntico ao da IMP_COLOMBIA (que funciona): rank, entity, share_pct,
-- avg_price_c9l, volume_cx9l. Idempotente: pode rodar mais de uma vez.

-- ── Cast numérico tolerante ───────────────────────────────────────────────────
-- "1.430.0" → 1430.0 ; "1.234,56" → 1234.56 ; lixo → 0
CREATE OR REPLACE FUNCTION _mkt_num(v text) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s text;
  parts text[];
BEGIN
  s := regexp_replace(coalesce(v, ''), '[^0-9,.\-]', '', 'g');
  s := replace(s, ',', '.');
  parts := string_to_array(s, '.');
  IF array_length(parts, 1) > 2 THEN
    -- vários pontos: os primeiros são milhar, o último é decimal
    s := array_to_string(parts[1:array_length(parts,1)-1], '') || '.' || parts[array_length(parts,1)];
  END IF;
  RETURN COALESCE(NULLIF(s, '')::numeric, 0);
EXCEPTION WHEN others THEN
  RETURN 0;
END $$;
REVOKE ALL ON FUNCTION _mkt_num(text) FROM PUBLIC;

-- ── Executor genérico ─────────────────────────────────────────────────────────
-- Agrupa/rankeia qualquer tabela de comércio exterior com colunas texto.
-- dim_map: jsonb { "nome_logico": "Coluna Física", ... }
CREATE OR REPLACE FUNCTION _mkt_filtered_generic(
  p_table    text,
  p_dim_map  jsonb,
  p_fob_col  text,
  p_vol_col  text,
  p_ano_col  text,
  p_mes_col  text,
  p_dimension text,
  p_ano int, p_mes int, p_mes_fim int,
  p_top_n int, p_rank_by text,
  p_filter_dim_1 text, p_filter_val_1 text,
  p_filter_dim_2 text, p_filter_val_2 text
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dim_col  text;
  f1_col   text;
  f2_col   text;
  rank_expr text;
BEGIN
  dim_col := p_dim_map ->> lower(coalesce(p_dimension, ''));
  IF dim_col IS NULL THEN
    RETURN;  -- dimensão não suportada → vazio (o servidor responde "sem dados")
  END IF;
  f1_col := CASE WHEN p_filter_dim_1 IS NOT NULL AND p_filter_val_1 IS NOT NULL
                 THEN p_dim_map ->> lower(p_filter_dim_1) END;
  f2_col := CASE WHEN p_filter_dim_2 IS NOT NULL AND p_filter_val_2 IS NOT NULL
                 THEN p_dim_map ->> lower(p_filter_dim_2) END;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol')
                    THEN 'cx' ELSE 'fob' END;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$I::text AS ent,
             _mkt_num(%2$I::text) AS fob,
             _mkt_num(%3$I::text) AS cx
      FROM %4$I
      WHERE ($1 IS NULL OR _mkt_num(%5$I::text)::int  = $1)
        AND ($2 IS NULL OR _mkt_num(%6$I::text)::int >= $2)
        AND ($3 IS NULL OR _mkt_num(%6$I::text)::int <= $3)
        AND (%7$s)
        AND (%8$s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%9$s), 0) AS t FROM agg
    )
    SELECT (row_number() OVER (ORDER BY agg.%9$s DESC))::int,
           COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%9$s / tot.t * 100, 1),
           CASE WHEN agg.cx > 0 THEN round(agg.fob / agg.cx, 1) ELSE NULL END,
           round(agg.cx, 1)
    FROM agg, tot
    ORDER BY agg.%9$s DESC
    LIMIT $4
  $q$,
    dim_col, p_fob_col, p_vol_col, p_table, p_ano_col, p_mes_col,
    CASE WHEN f1_col IS NULL THEN 'TRUE'
         ELSE format('upper(%I::text) LIKE %L', f1_col, '%' || upper(p_filter_val_1) || '%') END,
    CASE WHEN f2_col IS NULL THEN 'TRUE'
         ELSE format('upper(%I::text) LIKE %L', f2_col, '%' || upper(p_filter_val_2) || '%') END,
    rank_expr
  )
  USING p_ano, p_mes, p_mes_fim, COALESCE(p_top_n, 15);
END;
$fn$;
REVOKE ALL ON FUNCTION _mkt_filtered_generic(text,jsonb,text,text,text,text,text,int,int,int,int,text,text,text,text,text) FROM PUBLIC;

-- ── Recria as 4 funções quebradas ─────────────────────────────────────────────
-- Remove versões antigas (evita sobrecarga ambígua no PostgREST)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname IN ('market_ai_filtered_exp_uruguai','market_ai_filtered_exp_chile',
                             'market_ai_filtered_imp_equador','market_ai_filtered_imp_peru')
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE FUNCTION market_ai_filtered_exp_uruguai(
  p_dimension text, p_ano int DEFAULT NULL, p_mes int DEFAULT NULL, p_mes_fim int DEFAULT NULL,
  p_top_n int DEFAULT 15, p_rank_by text DEFAULT 'value',
  p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL,
  p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE sql STABLE AS $$
  SELECT * FROM _mkt_filtered_generic(
    'EXP_URUGUAI',
    jsonb_build_object(
      'exportador','Exportador', 'pais_destino','País de Destino',
      'tipo','TIPO', 'segmento','SEG. PREÇO', 'despachante','Despachante'),
    'U$S FOB', 'C9L', 'ANO', 'MÊS',
    p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by,
    p_filter_dim_1, p_filter_val_1, p_filter_dim_2, p_filter_val_2);
$$;

CREATE FUNCTION market_ai_filtered_exp_chile(
  p_dimension text, p_ano int DEFAULT NULL, p_mes int DEFAULT NULL, p_mes_fim int DEFAULT NULL,
  p_top_n int DEFAULT 15, p_rank_by text DEFAULT 'value',
  p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL,
  p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE sql STABLE AS $$
  SELECT * FROM _mkt_filtered_generic(
    'EXP_CHILE',
    jsonb_build_object(
      'exportador','EXPORTER', 'pais_destino','DESTINATION',
      'tipo','TYPE', 'segmento','VALUE SEGMENTATION',
      'uva','GRAPE', 'marca','MARCA', 'cor','COLOR'),
    'U$S FOB', 'C9L', 'YER', 'MONTH',
    p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by,
    p_filter_dim_1, p_filter_val_1, p_filter_dim_2, p_filter_val_2);
$$;

CREATE FUNCTION market_ai_filtered_imp_equador(
  p_dimension text, p_ano int DEFAULT NULL, p_mes int DEFAULT NULL, p_mes_fim int DEFAULT NULL,
  p_top_n int DEFAULT 15, p_rank_by text DEFAULT 'value',
  p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL,
  p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE sql STABLE AS $$
  SELECT * FROM _mkt_filtered_generic(
    'IMP_EQUADOR',
    jsonb_build_object(
      'importador','IMPORTADOR', 'pais_origem','ORIGEM',
      'tipo','TIPO', 'segmento','SEG PREÇO - VINA SAN PEDRO',
      'fornecedor','FORNECEDOR', 'marca','MARCA'),
    'FOB U$S', 'C9L', 'ANO', 'MES',
    p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by,
    p_filter_dim_1, p_filter_val_1, p_filter_dim_2, p_filter_val_2);
$$;

CREATE FUNCTION market_ai_filtered_imp_peru(
  p_dimension text, p_ano int DEFAULT NULL, p_mes int DEFAULT NULL, p_mes_fim int DEFAULT NULL,
  p_top_n int DEFAULT 15, p_rank_by text DEFAULT 'value',
  p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL,
  p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE sql STABLE AS $$
  SELECT * FROM _mkt_filtered_generic(
    'IMP_PERU',
    jsonb_build_object(
      'importador','IMPORTADOR', 'pais_origem','PAIS ORIGEM',
      'tipo','TIPO', 'segmento','SEG US$ / CX 9L',
      'fornecedor','FORNECEDOR', 'marca','MARCA'),
    'FOB U$S', 'CX - 9L', 'ANO', 'MÊS',
    p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by,
    p_filter_dim_1, p_filter_val_1, p_filter_dim_2, p_filter_val_2);
$$;

REVOKE ALL ON FUNCTION market_ai_filtered_exp_uruguai(text,int,int,int,int,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION market_ai_filtered_exp_chile(text,int,int,int,int,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION market_ai_filtered_imp_equador(text,int,int,int,int,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION market_ai_filtered_imp_peru(text,int,int,int,int,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_ai_filtered_exp_uruguai(text,int,int,int,int,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION market_ai_filtered_exp_chile(text,int,int,int,int,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION market_ai_filtered_imp_equador(text,int,int,int,int,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION market_ai_filtered_imp_peru(text,int,int,int,int,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION _mkt_filtered_generic(text,jsonb,text,text,text,text,text,int,int,int,int,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION _mkt_num(text) TO service_role;
