-- Keep the published RPC signature and grants. Argentina's source uses
-- both dot-decimal and Brazilian thousands/decimal separators.
BEGIN;

CREATE OR REPLACE FUNCTION public.market_ai_aggregates_exp_argentina(
  p_dir_value text DEFAULT NULL,
  p_produtos text[] DEFAULT NULL,
  p_ano_corte integer DEFAULT NULL,
  p_ano_fim integer DEFAULT NULL,
  p_mes_max integer DEFAULT NULL,
  p_mes_min integer DEFAULT NULL,
  p_country_val text DEFAULT NULL
)
RETURNS TABLE (
  dimension text,
  total_entities bigint,
  market_avg_price numeric,
  total_fob numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
WITH base AS (
  SELECT
    public._mkt_num("U$S FOB"::text) AS fob,
    public._mkt_num("C9L"::text) AS cx9l,
    COALESCE(NULLIF(TRIM("Exportador"::text), ''), 'N/D') AS exportador,
    COALESCE(NULLIF(TRIM("País de Destino"::text), ''), 'N/D') AS pais_destino,
    COALESCE(NULLIF(TRIM("TIPO"::text), ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG PREÇO"::text), ''), 'N/D') AS segmento,
    COALESCE(NULLIF(TRIM("GARRAFA"::text), ''), 'N/D') AS garrafa
  FROM public."EXP_ARGENTINA"
  WHERE public._mkt_num("U$S FOB"::text) > 0
    AND (p_produtos IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR public._mg_int("ANO"::text) >= p_ano_corte)
    AND (p_ano_fim IS NULL OR public._mg_int("ANO"::text) <= p_ano_fim)
    AND (p_mes_min IS NULL OR public._mkt_mes("Data"::text) >= p_mes_min)
    AND (p_mes_max IS NULL OR public._mkt_mes("Data"::text) <= p_mes_max)
),
mkt AS (
  SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base
)
SELECT 'exportador'::text, COUNT(DISTINCT exportador),
  ROUND((SELECT tf / NULLIF(tv, 0) FROM mkt)::numeric, 2),
  ROUND((SELECT tf FROM mkt)::numeric, 2)
FROM base WHERE exportador IS NOT NULL
UNION ALL
SELECT 'pais_destino', COUNT(DISTINCT pais_destino),
  ROUND((SELECT tf / NULLIF(tv, 0) FROM mkt)::numeric, 2),
  ROUND((SELECT tf FROM mkt)::numeric, 2)
FROM base WHERE pais_destino IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf / NULLIF(tv, 0) FROM mkt)::numeric, 2),
  ROUND((SELECT tf FROM mkt)::numeric, 2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf / NULLIF(tv, 0) FROM mkt)::numeric, 2),
  ROUND((SELECT tf FROM mkt)::numeric, 2)
FROM base WHERE segmento IS NOT NULL
UNION ALL
SELECT 'garrafa', COUNT(DISTINCT garrafa),
  ROUND((SELECT tf / NULLIF(tv, 0) FROM mkt)::numeric, 2),
  ROUND((SELECT tf FROM mkt)::numeric, 2)
FROM base WHERE garrafa IS NOT NULL;
$function$;

REVOKE ALL ON FUNCTION public.market_ai_aggregates_exp_argentina(
  text, text[], integer, integer, integer, integer, text
) FROM PUBLIC;
-- Preserve the roles already authorized by the published function.
GRANT EXECUTE ON FUNCTION public.market_ai_aggregates_exp_argentina(
  text, text[], integer, integer, integer, integer, text
) TO anon, authenticated, service_role;

DO $validation$
BEGIN
  IF public._mkt_num('3.100,00') <> 3100
     OR public._mkt_num('0,750') <> 0.75
     OR public._mkt_mes('F - JUN') <> 6 THEN
    RAISE EXCEPTION 'Argentina aggregate parser prerequisite failed';
  END IF;
END;
$validation$;

COMMIT;