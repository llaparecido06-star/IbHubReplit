-- v146_mg_num_multidot_fix.sql
-- Correções na base GLOBAL encontradas no teste pós-v144/v145:
--   1. _mg_num quebrava com "2.463.67200" (múltiplos pontos) e "-" →
--      agora usa a mesma lógica tolerante do _mkt_num (lixo → 0).
--   2. As três RPCs globais faziam ("ANO")::int direto — células com "-"
--      derrubavam a consulta → novo _mg_int (cast de ano tolerante, lixo → NULL).
-- Idempotente: pode rodar mais de uma vez. Rodar DEPOIS de v144/v145.

-- ── 1) Cast numérico tolerante ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION _mg_num(v text) RETURNS numeric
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
REVOKE ALL ON FUNCTION _mg_num(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _mg_num(text) TO service_role;

-- ── 2) Cast de ano tolerante (lixo → NULL, some do filtro/agrupamento) ───────
CREATE OR REPLACE FUNCTION _mg_int(v text) RETURNS int
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  RETURN NULLIF(regexp_replace(coalesce(v, ''), '[^0-9]', '', 'g'), '')::int;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION _mg_int(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _mg_int(text) TO service_role;

-- ── 3) market_global_pareto (ANO tolerante) ───────────────────────────────────
CREATE OR REPLACE FUNCTION market_global_pareto(
  p_direcao   text DEFAULT NULL,
  p_ano       int  DEFAULT NULL,
  p_pais_base text DEFAULT NULL,
  p_top_n     int  DEFAULT 20
) RETURNS TABLE(entity text, share_pct numeric, volume_cx9l numeric, fob_usd numeric)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  WITH base AS (
    SELECT "País de Origem" AS origem,
           _mg_num(("FOB US$")::text) AS fob,
           _mg_num(("CX9L")::text)    AS cx
    FROM market_global
    WHERE (p_direcao   IS NULL OR upper("IMP/EXP") = upper(p_direcao))
      AND (p_ano       IS NULL OR _mg_int(("ANO")::text) = p_ano)
      AND (p_pais_base IS NULL OR upper("país base") = upper(p_pais_base))
  ), agg AS (
    SELECT origem, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY origem
  ), tot AS (
    SELECT NULLIF(SUM(fob),0) AS t FROM agg
  )
  SELECT COALESCE(NULLIF(trim(agg.origem), ''), 'Outros (sem especificação)') AS entity,
         round(agg.fob / tot.t * 100, 1) AS share_pct,
         round(agg.cx, 1)  AS volume_cx9l,
         round(agg.fob, 2) AS fob_usd
  FROM agg, tot
  ORDER BY agg.fob DESC
  LIMIT COALESCE(p_top_n, 20);
$$;
REVOKE ALL ON FUNCTION market_global_pareto(text,int,text,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_global_pareto(text,int,text,int) TO service_role;

-- ── 4) market_global_filtered (ANO tolerante) ─────────────────────────────────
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
  p_filter_dim_6 text DEFAULT NULL, p_filter_val_6 text DEFAULT NULL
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
      WHEN 'pais_origem' THEN 'País de Origem'
      WHEN 'pais_base'   THEN 'país base'
      WHEN 'tipo'        THEN 'DESCRICAO HTS'
      ELSE NULL END;
    IF c IS NOT NULL AND coalesce(v,'') <> '' THEN
      where_f := where_f || format(' AND upper(%I::text) LIKE %L', c, '%' || upper(v) || '%');
    END IF;
  END LOOP;
  dim_col := CASE lower(coalesce(p_dimension,''))
    WHEN 'pais_origem' THEN 'País de Origem'
    WHEN 'pais_base'   THEN 'país base'
    WHEN 'pais_destino'THEN 'país base'
    WHEN 'importador'  THEN 'país base'
    WHEN 'tipo'        THEN 'DESCRICAO HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %I AS ent,
             _mg_num(("FOB US$")::text) AS fob,
             _mg_num(("CX9L")::text)    AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) = $1)
        AND ($2 IS NULL OR _mg_mes(("MÊS")::text) >= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) <= $3)
        AND (%s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%s),0) AS t FROM agg
    )
    SELECT COALESCE(NULLIF(trim(agg.ent::text), ''), 'Outros (sem especificação)'),
           round(%s / tot.t * 100, 1),
           round(agg.cx, 1),
           round(agg.fob, 2)
    FROM agg, tot
    ORDER BY %s DESC
    LIMIT $4
  $q$,
    dim_col,
    where_f,
    CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l') THEN 'cx' ELSE 'fob' END,
    CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l') THEN 'agg.cx' ELSE 'agg.fob' END,
    CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l') THEN 'agg.cx' ELSE 'agg.fob' END
  )
  USING p_ano, p_mes, p_mes_fim, COALESCE(p_top_n, 15);
END;
$fn$;
REVOKE ALL ON FUNCTION market_global_filtered(text,int,int,int,int,text,text,text,text,text,text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_global_filtered(text,int,int,int,int,text,text,text,text,text,text,text,text,text,text,text,text,text) TO service_role;

-- ── 5) market_global_time_series (ANO tolerante; linhas sem ano são ignoradas) ─
CREATE OR REPLACE FUNCTION market_global_time_series(
  p_direcao  text   DEFAULT NULL,
  p_entities text[] DEFAULT NULL,
  p_top_n    int    DEFAULT 5
) RETURNS TABLE(pais_origem text, ano int, share_pct numeric, volume_cx9l numeric)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  WITH base AS (
    SELECT "País de Origem" AS origem,
           _mg_int(("ANO")::text) AS ano,
           _mg_num(("FOB US$")::text) AS fob,
           _mg_num(("CX9L")::text)    AS cx
    FROM market_global
    WHERE (p_direcao IS NULL OR upper("IMP/EXP") = upper(p_direcao))
      AND _mg_int(("ANO")::text) IS NOT NULL
  ), tot AS (
    SELECT ano, NULLIF(SUM(fob),0) AS t FROM base GROUP BY ano
  ), top_ent AS (
    SELECT origem FROM base GROUP BY origem ORDER BY SUM(fob) DESC LIMIT COALESCE(p_top_n, 5)
  ), agg AS (
    SELECT b.origem, b.ano, SUM(b.fob) AS fob, SUM(b.cx) AS cx
    FROM base b
    WHERE (p_entities IS NOT NULL AND upper(b.origem) = ANY(SELECT upper(e) FROM unnest(p_entities) e))
       OR (p_entities IS NULL AND b.origem IN (SELECT origem FROM top_ent))
    GROUP BY b.origem, b.ano
  )
  SELECT COALESCE(NULLIF(trim(a.origem), ''), 'Outros') AS pais_origem,
         a.ano,
         round(a.fob / t.t * 100, 1) AS share_pct,
         round(a.cx, 1) AS volume_cx9l
  FROM agg a JOIN tot t USING (ano)
  ORDER BY a.origem, a.ano;
$$;
REVOKE ALL ON FUNCTION market_global_time_series(text,text[],int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_global_time_series(text,text[],int) TO service_role;

-- ── 6) market_global_anos (chamada pelo servidor mas inexistente no banco) ────
DROP FUNCTION IF EXISTS market_global_anos(text,text);
CREATE OR REPLACE FUNCTION market_global_anos(
  p_pais_base text DEFAULT NULL,
  p_direcao   text DEFAULT NULL
) RETURNS TABLE(ano int)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  SELECT DISTINCT _mg_int(("ANO")::text) AS ano
  FROM market_global
  WHERE _mg_int(("ANO")::text) IS NOT NULL
    AND (p_pais_base IS NULL OR upper("país base") = upper(p_pais_base))
    AND (p_direcao   IS NULL OR upper("IMP/EXP")   = upper(p_direcao))
  ORDER BY 1 DESC;
$$;
REVOKE ALL ON FUNCTION market_global_anos(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_global_anos(text,text) TO service_role;

-- ── 7) market_global_last_period (a versão atual estoura timeout) ─────────────
-- A versão antiga tem outro tipo de retorno → precisa DROP antes de recriar
DROP FUNCTION IF EXISTS market_global_last_period();
CREATE OR REPLACE FUNCTION market_global_last_period()
RETURNS TABLE(ano_min int, ano_max int)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  SELECT MIN(_mg_int(("ANO")::text)), MAX(_mg_int(("ANO")::text))
  FROM market_global
  WHERE _mg_int(("ANO")::text) IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION market_global_last_period() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_global_last_period() TO service_role;
