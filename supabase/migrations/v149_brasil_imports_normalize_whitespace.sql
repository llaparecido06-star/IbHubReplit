-- v149: normaliza espaços em branco nas colunas de texto de market_brasil_imports_filtered
-- Problema: valores como "FAMILIA DEICAS PRELUDIO  BARREL SELECT" (espaço duplo)
-- e "FAMILIA DEICAS PRELUDIO BARREL SELECT" (espaço simples) resultam em duplicatas
-- no GROUP BY porque o banco trata as strings como diferentes.
-- Solução: REGEXP_REPLACE(TRIM(col), '\s+', ' ', 'g') antes de agrupar.

CREATE OR REPLACE FUNCTION market_brasil_imports_filtered(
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
  dmap jsonb := '{
    "marca":           "MARCA RELATORIO",
    "rotulo":          "MARCA COMPLETA",
    "pais_origem":     "PAIS ORIGEM",
    "tipo":            "TIPO",
    "segmento":        "SEG PREÇO FOB / C9L",
    "seg":             "SEG",
    "uva":             "UVA",
    "regiao":          "REGIAO",
    "subregiao":       "SUBREGIAO",
    "continente":      "CONTINENTE",
    "distribuidor":    "PROVÁVEL DISTRIBUIDOR",
    "distribuicao":    "DISTRIBUIÇÃO",
    "tipo_espumantes": "TIPO ESPUMANTES",
    "produto":         "DESCRICAO_NCM",
    "descricao_ncm":   "DESCRICAO_NCM",
    "formato_garrafa": "LITRO / GF"
  }'::jsonb;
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
      -- Normaliza espaços: trim + colapsa múltiplos espaços em um único
      SELECT regexp_replace(trim(%1$I::text), '\s+', ' ', 'g') AS ent,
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
