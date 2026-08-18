-- v153: corrige market_retail_stats
-- Bug anterior: AVG("PRECO RETAIL") por linha, onde linhas de alto/baixo volume
-- tinham peso igual → média distorcida (ex: R$ 99 para Reservado CYT).
-- "PRECO RETAIL" = preço por garrafa (unit price). Fórmula correta:
--   preco_medio = SUM("PRECO RETAIL" * "GARRAFAS") / SUM("GARRAFAS")
-- Média ponderada pelo volume — lojas que vendem mais têm mais peso.
-- Também adiciona filtros p_fabricante e p_tam_garrafa ausentes.

CREATE OR REPLACE FUNCTION market_retail_stats(
  p_group_by    text,
  p_categoria   text    DEFAULT NULL,
  p_pais_origem text    DEFAULT NULL,
  p_nac_imp     text    DEFAULT NULL,
  p_tipo        text    DEFAULT NULL,
  p_fabricante  text    DEFAULT NULL,
  p_tam_garrafa numeric DEFAULT NULL,
  p_top_n       int     DEFAULT 15
) RETURNS TABLE(entity text, preco_medio numeric, share_receita numeric, share_volume numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '60s' AS $fn$
DECLARE
  col_map jsonb := '{
    "categoria":   "CATEGORIA",
    "tipo":        "TIPO",
    "pais_origem": "PAIS DE ORIGEM",
    "marca":       "MARCA",
    "fabricante":  "FABRICANTE",
    "segmento":    "SEG PRECO RETAIL",
    "nac_imp":     "NAC / IMP",
    "tam_garrafa": "TAM. EMBALAGEM"
  }'::jsonb;
  dim_col     text;
  where_parts text[] := ARRAY['TRUE'];
BEGIN
  dim_col := col_map ->> lower(coalesce(p_group_by, ''));
  IF dim_col IS NULL THEN RETURN; END IF;

  IF p_categoria IS NOT NULL THEN
    where_parts := array_append(where_parts,
      format('upper("CATEGORIA"::text) = upper(%L)', p_categoria));
  END IF;
  IF p_pais_origem IS NOT NULL THEN
    where_parts := array_append(where_parts,
      format('upper("PAIS DE ORIGEM"::text) LIKE upper(%L)', '%' || p_pais_origem || '%'));
  END IF;
  IF p_nac_imp IS NOT NULL THEN
    where_parts := array_append(where_parts,
      format('"NAC / IMP"::text = %L', p_nac_imp));
  END IF;
  IF p_tipo IS NOT NULL THEN
    where_parts := array_append(where_parts,
      format('upper("TIPO"::text) = upper(%L)', p_tipo));
  END IF;
  IF p_fabricante IS NOT NULL THEN
    where_parts := array_append(where_parts,
      format('upper("FABRICANTE"::text) LIKE upper(%L)', '%' || p_fabricante || '%'));
  END IF;
  IF p_tam_garrafa IS NOT NULL THEN
    where_parts := array_append(where_parts,
      format('_mkt_num("TAM. EMBALAGEM"::text) = %L::numeric', p_tam_garrafa));
  END IF;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT
        COALESCE(NULLIF(trim(%1$I::text), ''), 'Outros') AS ent,
        _mkt_num("PRECO RETAIL"::text)                   AS preco,
        _mkt_num("GARRAFAS"::text)                       AS garrafas
      FROM market_brasil_retail
      WHERE %2$s
        AND _mkt_num("GARRAFAS"::text) > 0
        AND _mkt_num("PRECO RETAIL"::text) > 0
    ), agg AS (
      SELECT ent,
             SUM(preco * garrafas) AS revenue,   -- receita ponderada
             SUM(garrafas)         AS total_garrafas
      FROM base
      GROUP BY ent
    ), tots AS (
      SELECT
        NULLIF(SUM(revenue),         0) AS grand_revenue,
        NULLIF(SUM(total_garrafas),  0) AS grand_garrafas
      FROM agg
    )
    SELECT
      agg.ent::text,
      -- preço médio ponderado por volume
      round(agg.revenue / NULLIF(agg.total_garrafas, 0), 2)          AS preco_medio,
      round(agg.revenue         / tots.grand_revenue   * 100, 1)     AS share_receita,
      round(agg.total_garrafas  / tots.grand_garrafas  * 100, 1)     AS share_volume
    FROM agg, tots
    ORDER BY agg.revenue DESC
    LIMIT $1
  $q$, dim_col, array_to_string(where_parts, ' AND '))
  USING COALESCE(p_top_n, 15);
END;
$fn$;

REVOKE ALL ON FUNCTION market_retail_stats(text,text,text,text,text,text,numeric,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_retail_stats(text,text,text,text,text,text,numeric,int) TO service_role;
