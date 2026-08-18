-- v151: aplica normalização de espaços em branco à market_brasil_imports_pareto
-- Problema: v149 normalizou market_brasil_imports_filtered e v150 normalizou
-- market_brasil_imports_aggregates, mas market_brasil_imports_pareto ainda
-- agrupa "MARCA RELATORIO" sem normalização. Valores como
-- "FAMILIA DEICAS PRELUDIO  BARREL SELECT" (espaço duplo) e
-- "FAMILIA DEICAS PRELUDIO BARREL SELECT" (espaço simples) aparecem como
-- entradas separadas no ranking de marcas, inflando o número de players e
-- distorcendo os percentuais de share enviados ao modelo de IA.
-- Solução: aplicar regexp_replace(trim(col), '\s+', ' ', 'g') na coluna agrupada,
-- idêntico ao padrão do v149/v150.

-- Remove todas as versões existentes (assinatura pode variar entre ambientes)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT oid::regprocedure AS sig
    FROM pg_proc
    WHERE proname = 'market_brasil_imports_pareto'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE FUNCTION market_brasil_imports_pareto(
  p_ano_corte int    DEFAULT NULL,
  p_ano_fim   int    DEFAULT NULL,
  p_produtos  text[] DEFAULT NULL,
  p_top_n     int    DEFAULT 20
) RETURNS TABLE("MARCA RELATORIO" text, share_pct numeric, preco_medio_usd numeric, volume_cx9l numeric)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  WITH base AS (
    -- Normaliza espaços: trim + colapsa múltiplos espaços em um único
    SELECT regexp_replace(trim("MARCA RELATORIO"::text), '\s+', ' ', 'g') AS ent,
           _mkt_num("FOB US$"::text) AS fob,
           _mkt_num("C9L"::text)     AS cx
    FROM market_brasil_imports
    WHERE (p_ano_corte IS NULL OR _mkt_num("ANO"::text)::int >= p_ano_corte)
      AND (p_ano_fim   IS NULL OR _mkt_num("ANO"::text)::int <= p_ano_fim)
      AND (p_produtos  IS NULL OR upper("DESCRICAO_NCM"::text) = ANY (
            SELECT upper(unnest(p_produtos))
          ))
  ), agg AS (
    SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx
    FROM base
    GROUP BY ent
  ), tot AS (
    SELECT NULLIF(SUM(fob), 0) AS t FROM agg
  )
  SELECT COALESCE(NULLIF(trim(ent), ''), 'Outros (sem especificação)'),
         round(fob / tot.t * 100, 1)                                   AS share_pct,
         CASE WHEN cx > 0 THEN round(fob / cx, 2) ELSE NULL END        AS preco_medio_usd,
         round(cx, 1)                                                   AS volume_cx9l
  FROM agg, tot
  WHERE fob > 0
  ORDER BY fob DESC
  LIMIT COALESCE(p_top_n, 20);
$$;

REVOKE ALL ON FUNCTION market_brasil_imports_pareto(int, int, text[], int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_brasil_imports_pareto(int, int, text[], int) TO service_role;
