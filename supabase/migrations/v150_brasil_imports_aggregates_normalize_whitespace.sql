-- v150: aplica normalização de espaços em branco à market_brasil_imports_aggregates
-- Problema: a v149 normalizou market_brasil_imports_filtered mas deixou
-- market_brasil_imports_aggregates sem o mesmo tratamento. Valores como
-- "FAMILIA DEICAS PRELUDIO  BARREL SELECT" (espaço duplo) e
-- "FAMILIA DEICAS PRELUDIO BARREL SELECT" (espaço simples) aparecem como
-- entradas separadas no contexto de Pareto do chat, distorcendo contagens e shares.
-- Solução: aplicar regexp_replace(trim(col), '\s+', ' ', 'g') na coluna agrupada,
-- idêntico ao padrão do v149.

-- Remove todas as versões existentes (assinatura pode variar entre ambientes)
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT oid::regprocedure AS sig
    FROM pg_proc
    WHERE proname = 'market_brasil_imports_aggregates'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE FUNCTION market_brasil_imports_aggregates(
  p_ano_corte int  DEFAULT NULL,
  p_ano_fim   int  DEFAULT NULL,
  p_produtos  text[] DEFAULT NULL
) RETURNS TABLE(tipo text, preco_medio_usd numeric, volume_c9l numeric)
LANGUAGE sql STABLE SET statement_timeout = '120s' AS $$
  WITH base AS (
    -- Normaliza espaços: trim + colapsa múltiplos espaços em um único
    SELECT regexp_replace(trim("TIPO"::text), '\s+', ' ', 'g') AS tipo,
           _mkt_num("FOB US$"::text) AS fob,
           _mkt_num("C9L"::text)     AS cx
    FROM market_brasil_imports
    WHERE (p_ano_corte IS NULL OR _mkt_num("ANO"::text)::int >= p_ano_corte)
      AND (p_ano_fim   IS NULL OR _mkt_num("ANO"::text)::int <= p_ano_fim)
      AND (p_produtos  IS NULL OR upper("DESCRICAO_NCM"::text) = ANY (
            SELECT upper(unnest(p_produtos))
          ))
  ), agg AS (
    SELECT tipo, SUM(fob) AS fob, SUM(cx) AS cx
    FROM base
    GROUP BY tipo
  )
  SELECT COALESCE(NULLIF(trim(tipo), ''), 'Outros (sem especificação)'),
         CASE WHEN cx > 0 THEN round(fob / cx, 2) ELSE NULL END AS preco_medio_usd,
         round(cx, 1) AS volume_c9l
  FROM agg
  WHERE cx > 0
  ORDER BY fob DESC
  LIMIT 15;
$$;

REVOKE ALL ON FUNCTION market_brasil_imports_aggregates(int, int, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_brasil_imports_aggregates(int, int, text[]) TO service_role;
