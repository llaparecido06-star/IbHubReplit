-- v145_filtered_rpcs_numeric_fix.sql  (v2 — inclui 6 filtros combinados)
-- 1) Corrige "invalid input syntax for type numeric" (colunas texto "1.430.0")
--    nas bases: EXP_URUGUAI, EXP_CHILE, IMP_EQUADOR, IMP_PERU.
-- 2) Amplia TODAS as funções market_ai_filtered_* (10 países) e
--    market_brasil_imports_filtered para aceitar ATÉ 6 FILTROS combinados.
-- Retorno uniforme: rank, entity, share_pct, avg_price_c9l, volume_cx9l.
-- Idempotente: pode rodar mais de uma vez.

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
    s := array_to_string(parts[1:array_length(parts,1)-1], '') || '.' || parts[array_length(parts,1)];
  END IF;
  RETURN COALESCE(NULLIF(s, '')::numeric, 0);
EXCEPTION WHEN others THEN
  RETURN 0;
END $$;
REVOKE ALL ON FUNCTION _mkt_num(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _mkt_num(text) TO service_role;

-- ── Decodificador de mês ──────────────────────────────────────────────────────
-- As colunas de mês usam letra: "A - JAN".."L-DEZ" (A=1..L=12). Aceita também
-- valores numéricos ("5", "05"). Lixo → NULL (não filtra).
CREATE OR REPLACE FUNCTION _mkt_mes(v text) RETURNS int
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s text := upper(trim(coalesce(v, '')));
  c int;
BEGIN
  IF s = '' THEN RETURN NULL; END IF;
  c := ascii(s);
  IF c >= 65 AND c <= 76 THEN RETURN c - 64; END IF;  -- A..L → 1..12
  RETURN CASE WHEN s ~ '^[0-9]{1,2}$' AND s::int BETWEEN 1 AND 12 THEN s::int ELSE NULL END;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION _mkt_mes(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _mkt_mes(text) TO service_role;

-- ── Executor genérico (até 6 filtros) ─────────────────────────────────────────
-- p_filters: jsonb [ {"dim":"tipo","val":"TINTO"}, ... ]  (máx. 6 aplicados)
-- p_mes_col NULL → base sem coluna de mês (filtro de mês ignorado)
CREATE OR REPLACE FUNCTION _mkt_filtered_generic(
  p_table   text,
  p_dim_map jsonb,
  p_fob_col text,
  p_vol_col text,
  p_ano_col text,
  p_mes_col text,
  p_dimension text,
  p_ano int, p_mes int, p_mes_fim int,
  p_top_n int, p_rank_by text,
  p_filters jsonb
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dim_col   text;
  rank_expr text;
  where_f   text := 'TRUE';
  f         jsonb;
  f_col     text;
  i         int := 0;
  mes_where text;
BEGIN
  dim_col := p_dim_map ->> lower(coalesce(p_dimension, ''));
  IF dim_col IS NULL THEN
    RETURN;  -- dimensão não suportada → vazio (o servidor responde "sem dados")
  END IF;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol')
                    THEN 'cx' ELSE 'fob' END;

  -- Até 6 filtros combinados (AND)
  IF p_filters IS NOT NULL AND jsonb_typeof(p_filters) = 'array' THEN
    FOR f IN SELECT * FROM jsonb_array_elements(p_filters)
    LOOP
      EXIT WHEN i >= 6;
      f_col := p_dim_map ->> lower(coalesce(f->>'dim',''));
      IF f_col IS NOT NULL AND coalesce(f->>'val','') <> '' THEN
        where_f := where_f || format(' AND upper(%I::text) LIKE %L',
                                     f_col, '%' || upper(f->>'val') || '%');
        i := i + 1;
      END IF;
    END LOOP;
  END IF;

  mes_where := CASE WHEN p_mes_col IS NULL THEN 'TRUE'
    ELSE format('($2 IS NULL OR _mkt_mes(%1$I::text) >= $2) AND ($3 IS NULL OR _mkt_mes(%1$I::text) <= $3)', p_mes_col) END;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$I::text AS ent,
             _mkt_num(%2$I::text) AS fob,
             _mkt_num(%3$I::text) AS cx
      FROM %4$I
      WHERE ($1 IS NULL OR _mkt_num(%5$I::text)::int = $1)
        AND (%6$s)
        AND (%7$s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%8$s), 0) AS t FROM agg
    )
    SELECT (row_number() OVER (ORDER BY agg.%8$s DESC))::int,
           COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%8$s / tot.t * 100, 1),
           CASE WHEN agg.cx > 0 THEN round(agg.fob / agg.cx, 1) ELSE NULL END,
           round(agg.cx, 1)
    FROM agg, tot
    ORDER BY agg.%8$s DESC
    LIMIT $4
  $q$, dim_col, p_fob_col, p_vol_col, p_table, p_ano_col, mes_where, where_f, rank_expr)
  USING p_ano, p_mes, p_mes_fim, COALESCE(p_top_n, 15);
END;
$fn$;
REVOKE ALL ON FUNCTION _mkt_filtered_generic(text,jsonb,text,text,text,text,text,int,int,int,int,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _mkt_filtered_generic(text,jsonb,text,text,text,text,text,int,int,int,int,text,jsonb) TO service_role;

-- ── Remove TODAS as versões antigas das funções por país + brasil ─────────────
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname IN (
             'market_ai_filtered_exp_uruguai','market_ai_filtered_exp_chile',
             'market_ai_filtered_imp_equador','market_ai_filtered_imp_peru',
             'market_ai_filtered_exp_argentina','market_ai_filtered_exp_brasil',
             'market_ai_filtered_imp_colombia','market_ai_filtered_imp_mexico',
             'market_ai_filtered_imp_panama','market_ai_filtered_imp_repdominicana',
             'market_brasil_imports_filtered')
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

-- ── Gerador dos wrappers por país (assinatura uniforme, 6 slots) ──────────────
-- O servidor chama p_filter_dim_1..6 / p_filter_val_1..6.
DO $$
DECLARE
  spec record;
  args text := 'p_dimension text, p_ano int DEFAULT NULL, p_mes int DEFAULT NULL, p_mes_fim int DEFAULT NULL, '
            || 'p_top_n int DEFAULT 15, p_rank_by text DEFAULT ''value'', '
            || 'p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL, '
            || 'p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL, '
            || 'p_filter_dim_3 text DEFAULT NULL, p_filter_val_3 text DEFAULT NULL, '
            || 'p_filter_dim_4 text DEFAULT NULL, p_filter_val_4 text DEFAULT NULL, '
            || 'p_filter_dim_5 text DEFAULT NULL, p_filter_val_5 text DEFAULT NULL, '
            || 'p_filter_dim_6 text DEFAULT NULL, p_filter_val_6 text DEFAULT NULL';
  fjson text := $j$jsonb_build_array(
      jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
      jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
      jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
      jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
      jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6))$j$;
BEGIN
  FOR spec IN SELECT * FROM (VALUES
    ('market_ai_filtered_exp_uruguai', 'EXP_URUGUAI', 'U$S FOB', 'C9L', 'ANO', 'MÊS',
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG. PREÇO","despachante":"Despachante"}'::jsonb),
    ('market_ai_filtered_exp_chile', 'EXP_CHILE', 'U$S FOB', 'C9L', 'YER', 'MONTH',
      '{"exportador":"EXPORTER","pais_destino":"DESTINATION","tipo":"TYPE","segmento":"VALUE SEGMENTATION","uva":"GRAPE","marca":"MARCA","cor":"COLOR"}'::jsonb),
    ('market_ai_filtered_exp_argentina', 'EXP_ARGENTINA', 'U$S FOB', 'C9L', 'ANO', NULL,
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG PRECO","marca":"Marca ou Descricao"}'::jsonb),
    ('market_ai_filtered_exp_brasil', 'EXP_BRASIL', 'FOB U$S', 'CX-9L', 'ANO', 'MES',
      '{"pais_destino":"DESTINO","tipo":"TIPO","segmento":"SEG PRECO","estado":"ESTADO"}'::jsonb),
    ('market_ai_filtered_imp_colombia', 'IMP_COLOMBIA', 'FOB U$S', 'CXS - 9L', 'ANO', 'MES',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('market_ai_filtered_imp_equador', 'IMP_EQUADOR', 'FOB U$S', 'C9L', 'ANO', 'MES',
      '{"importador":"IMPORTADOR","pais_origem":"ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO - VINA SAN PEDRO","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('market_ai_filtered_imp_mexico', 'IMP_MEXICO', 'U$S CIF', 'CXS-9L', 'Ano', 'Mês',
      '{"importador":"Importador","pais_origem":"País de Orígen","tipo":"Tipo","segmento":"SEG VSP","fornecedor":"Fornecedor"}'::jsonb),
    ('market_ai_filtered_imp_panama', 'IMP_PANAMA', 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('market_ai_filtered_imp_peru', 'IMP_PERU', 'FOB U$S', 'CX - 9L', 'ANO', 'MÊS',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG US$ / CX 9L","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('market_ai_filtered_imp_repdominicana', 'IMP_REPDOMINICANA', 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR","cor":"Cor"}'::jsonb)
  ) AS t(fname, tbl, fob, vol, ano, mes, dmap)
  LOOP
    EXECUTE format($c$
      CREATE FUNCTION %s(%s)
      RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
      LANGUAGE sql STABLE AS $w$
        SELECT * FROM _mkt_filtered_generic(%L, %L::jsonb, %L, %L, %L, %L,
          p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, %s);
      $w$
    $c$, spec.fname, args, spec.tbl, spec.dmap::text, spec.fob, spec.vol, spec.ano, spec.mes, fjson);
    EXECUTE format('REVOKE ALL ON FUNCTION %s(text,int,int,int,int,text,text,text,text,text,text,text,text,text,text,text,text,text) FROM PUBLIC', spec.fname);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s(text,int,int,int,int,text,text,text,text,text,text,text,text,text,text,text,text,text) TO service_role', spec.fname);
  END LOOP;
END $$;

-- ── Brasil importação (schema de parâmetros próprio + 6 filtros) ──────────────
-- O servidor chama: p_dimension, p_ano_corte, p_ano_fim, p_mes_min, p_mes_max,
-- p_top_n, p_rank_by ('fob'|'volume'), p_produtos text[], p_filter1_dim/val..p_filter6.
CREATE FUNCTION market_brasil_imports_filtered(
  p_dimension text,
  p_ano_corte int DEFAULT NULL, p_ano_fim int DEFAULT NULL,
  p_mes_min int DEFAULT NULL, p_mes_max int DEFAULT NULL,
  p_top_n int DEFAULT 15, p_rank_by text DEFAULT 'fob',
  p_produtos text[] DEFAULT NULL,
  p_filter1_dim text DEFAULT NULL, p_filter1_val text DEFAULT NULL,
  p_filter2_dim text DEFAULT NULL, p_filter2_val text DEFAULT NULL,
  p_filter3_dim text DEFAULT NULL, p_filter3_val text DEFAULT NULL,
  p_filter4_dim text DEFAULT NULL, p_filter4_val text DEFAULT NULL,
  p_filter5_dim text DEFAULT NULL, p_filter5_val text DEFAULT NULL,
  p_filter6_dim text DEFAULT NULL, p_filter6_val text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dmap jsonb := '{"marca":"MARCA RELATORIO","rotulo":"MARCA COMPLETA","pais_origem":"PAIS ORIGEM",
                  "tipo":"TIPO","segmento":"SEG","uva":"UVA","regiao":"REGIAO","subregiao":"SUBREGIAO",
                  "continente":"CONTINENTE","distribuidor":"PROVÁVEL DISTRIBUIDOR",
                  "distribuicao":"DISTRIBUIÇÃO","tipo_espumantes":"TIPO ESPUMANTES","produto":"DESCRICAO_NCM"}'::jsonb;
  dim_col   text;
  rank_expr text;
  where_f   text := 'TRUE';
  d text; v text; c text;
BEGIN
  dim_col := dmap ->> lower(coalesce(p_dimension, ''));
  IF dim_col IS NULL THEN RETURN; END IF;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'fob')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'fob' END;

  FOR d, v IN SELECT * FROM (VALUES
      (p_filter1_dim,p_filter1_val),(p_filter2_dim,p_filter2_val),(p_filter3_dim,p_filter3_val),
      (p_filter4_dim,p_filter4_val),(p_filter5_dim,p_filter5_val),(p_filter6_dim,p_filter6_val)) AS f(d,v)
  LOOP
    c := dmap ->> lower(coalesce(d,''));
    IF c IS NOT NULL AND coalesce(v,'') <> '' THEN
      where_f := where_f || format(' AND upper(%I::text) LIKE %L', c, '%' || upper(v) || '%');
    END IF;
  END LOOP;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$I::text AS ent,
             _mkt_num("FOB US$"::text) AS fob,
             _mkt_num("C9L"::text)     AS cx
      FROM market_brasil_imports
      WHERE ($1 IS NULL OR _mkt_num("ANO"::text)::int >= $1)
        AND ($2 IS NULL OR _mkt_num("ANO"::text)::int <= $2)
        AND ($3 IS NULL OR _mkt_mes("MÊS"::text) >= $3)
        AND ($4 IS NULL OR _mkt_mes("MÊS"::text) <= $4)
        AND ($5 IS NULL OR upper("DESCRICAO_NCM"::text) = ANY (SELECT upper(unnest($5))))
        AND (%2$s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%3$s), 0) AS t FROM agg
    )
    SELECT (row_number() OVER (ORDER BY agg.%3$s DESC))::int,
           COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%3$s / tot.t * 100, 1),
           CASE WHEN agg.cx > 0 THEN round(agg.fob / agg.cx, 1) ELSE NULL END,
           round(agg.cx, 1)
    FROM agg, tot
    ORDER BY agg.%3$s DESC
    LIMIT $6
  $q$, dim_col, where_f, rank_expr)
  USING p_ano_corte, p_ano_fim, p_mes_min, p_mes_max, p_produtos, COALESCE(p_top_n, 15);
END;
$fn$;
REVOKE ALL ON FUNCTION market_brasil_imports_filtered(text,int,int,int,int,int,text,text[],text,text,text,text,text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_brasil_imports_filtered(text,int,int,int,int,int,text,text[],text,text,text,text,text,text,text,text,text,text,text,text) TO service_role;
