-- v144_market_ai_global_rpcs.sql
-- Correções encontradas na verificação das bases da IA de Mercado:
--
-- 1) market_brasil_imports_filtered com dimensão 'marca'/'rotulo' estoura o
--    statement_timeout padrão → a IA fica sem dados e (antes do fix no código)
--    inventava números. → aumenta o timeout das funções + índices de apoio.
--
-- 2) As RPCs da base GLOBAL (market_global_pareto, market_global_filtered,
--    market_global_time_series) NÃO EXISTEM no banco — só last_period/anos.
--    → cria as três, compatíveis com os parâmetros que o api-server envia.
--
-- Idempotente: pode rodar mais de uma vez.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) Timeout maior para as funções pesadas do Brasil (e demais paretos)
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT oid::regprocedure AS sig
    FROM pg_proc
    WHERE proname IN (
      'market_brasil_imports_filtered',
      'market_brasil_imports_pareto',
      'market_brasil_imports_aggregates',
      'market_brasil_imports_distinct_tipos'
    )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET statement_timeout = ''120s''', r.sig);
  END LOOP;
END $$;

-- Índices de apoio (aceleram agregações por ano/marca/região)
CREATE INDEX IF NOT EXISTS idx_mbi_ano   ON market_brasil_imports ("ANO");
CREATE INDEX IF NOT EXISTS idx_mbi_marca ON market_brasil_imports ("MARCA RELATORIO");
CREATE INDEX IF NOT EXISTS idx_mbi_regiao ON market_brasil_imports ("REGIAO");

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) RPCs da base GLOBAL (market_global: 846k linhas)
--    Colunas reais: "país base" | "IMP/EXP" | "ANO" | "MÊS" | "País de Origem"
--                   | "FOB US$" | "CX9L" | "Código HTS" | "DESCRICAO HTS"
-- ═══════════════════════════════════════════════════════════════════════════

-- Helper de cast seguro (colunas podem ser texto)
CREATE OR REPLACE FUNCTION _mg_num(v text) RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(NULLIF(regexp_replace(COALESCE(v,''), '[^0-9.\-]', '', 'g'), '')::numeric, 0)
$$;
REVOKE ALL ON FUNCTION _mg_num(text) FROM PUBLIC;

-- Decodificador de mês: "A - JAN".."L-DEZ" (A=1..L=12) ou numérico. Lixo → NULL.
CREATE OR REPLACE FUNCTION _mg_mes(v text) RETURNS int
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s text := upper(trim(coalesce(v, '')));
  c int;
BEGIN
  IF s = '' THEN RETURN NULL; END IF;
  c := ascii(s);
  IF c >= 65 AND c <= 76 THEN RETURN c - 64; END IF;
  RETURN CASE WHEN s ~ '^[0-9]{1,2}$' AND s::int BETWEEN 1 AND 12 THEN s::int ELSE NULL END;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION _mg_mes(text) FROM PUBLIC;

-- ── market_global_pareto ─────────────────────────────────────────────────────
-- Ranking de países de origem (share do FOB) para um país base / direção.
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
      AND (p_ano       IS NULL OR ("ANO")::int = p_ano)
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

-- ── market_global_filtered ───────────────────────────────────────────────────
-- Ranking de UMA dimensão com até 6 filtros. Dimensões: pais_origem | pais_base | tipo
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
  p_filter_dim_6 text DEFAULT NULL, p_filter_val_6 text DEFAULT NULL
) RETURNS TABLE(entity text, share_pct numeric, volume_cx9l numeric, fob_usd numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dim_col text;
  where_f text := 'TRUE';
  d text; v text; c text;
BEGIN
  -- Até 6 filtros combinados (AND)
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
    WHEN 'importador'  THEN 'país base'   -- global não tem empresas; melhor proxy
    WHEN 'tipo'        THEN 'DESCRICAO HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN
    RETURN;  -- dimensão não suportada na base global → sem linhas (o código trata como vazio)
  END IF;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %I AS ent,
             _mg_num(("FOB US$")::text) AS fob,
             _mg_num(("CX9L")::text)    AS cx
      FROM market_global
      WHERE ($1 IS NULL OR ("ANO")::int = $1)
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

-- ── market_global_time_series ────────────────────────────────────────────────
-- Evolução anual de share por país de origem (top N entidades ou lista dada).
CREATE OR REPLACE FUNCTION market_global_time_series(
  p_direcao  text   DEFAULT NULL,
  p_entities text[] DEFAULT NULL,
  p_top_n    int    DEFAULT 5
) RETURNS TABLE(pais_origem text, ano int, share_pct numeric, volume_cx9l numeric)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  WITH base AS (
    SELECT "País de Origem" AS origem,
           ("ANO")::int AS ano,
           _mg_num(("FOB US$")::text) AS fob,
           _mg_num(("CX9L")::text)    AS cx
    FROM market_global
    WHERE (p_direcao IS NULL OR upper("IMP/EXP") = upper(p_direcao))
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

-- Índices de apoio da base global
CREATE INDEX IF NOT EXISTS idx_mg_pais_base ON market_global ("país base");
CREATE INDEX IF NOT EXISTS idx_mg_impexp    ON market_global ("IMP/EXP");
CREATE INDEX IF NOT EXISTS idx_mg_ano       ON market_global ("ANO");

-- ── Grants (service_role é quem o servidor usa; REVOKE acima tira o PUBLIC) ──
GRANT EXECUTE ON FUNCTION _mg_num(text) TO service_role;
GRANT EXECUTE ON FUNCTION market_global_pareto(text,int,text,int) TO service_role;
GRANT EXECUTE ON FUNCTION market_global_filtered(text,int,int,int,int,text,text,text,text,text,text,text,text,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION market_global_time_series(text,text[],int) TO service_role;
