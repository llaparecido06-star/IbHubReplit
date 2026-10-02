-- Apply in the app's Supabase project before publishing the API changes.
-- Preserve the published RPC signature and return columns. Only Argentina is
-- affected; other country datasets continue using _mkt_filtered_generic.
BEGIN;

CREATE OR REPLACE FUNCTION public.market_ai_filtered_exp_argentina(
  p_dimension text,
  p_ano integer DEFAULT NULL,
  p_mes integer DEFAULT NULL,
  p_mes_fim integer DEFAULT NULL,
  p_top_n integer DEFAULT 15,
  p_rank_by text DEFAULT 'value',
  p_filter_dim_1 text DEFAULT NULL, p_filter_val_1 text DEFAULT NULL,
  p_filter_dim_2 text DEFAULT NULL, p_filter_val_2 text DEFAULT NULL,
  p_filter_dim_3 text DEFAULT NULL, p_filter_val_3 text DEFAULT NULL,
  p_filter_dim_4 text DEFAULT NULL, p_filter_val_4 text DEFAULT NULL,
  p_filter_dim_5 text DEFAULT NULL, p_filter_val_5 text DEFAULT NULL,
  p_filter_dim_6 text DEFAULT NULL, p_filter_val_6 text DEFAULT NULL
)
RETURNS TABLE (
  rank integer, entity text, share_pct numeric,
  avg_price_c9l numeric, volume_cx9l numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
SET statement_timeout = '120s'
AS $function$
WITH filters AS (
  SELECT lower(dim) AS dim, val
  FROM (VALUES
    (p_filter_dim_1, p_filter_val_1), (p_filter_dim_2, p_filter_val_2),
    (p_filter_dim_3, p_filter_val_3), (p_filter_dim_4, p_filter_val_4),
    (p_filter_dim_5, p_filter_val_5), (p_filter_dim_6, p_filter_val_6)
  ) AS requested(dim, val)
  WHERE lower(dim) IN ('exportador', 'pais_destino', 'tipo', 'segmento', 'marca')
    AND coalesce(val, '') <> ''
),
source_rows AS (
  SELECT jsonb_build_object(
    'exportador', "Exportador"::text,
    -- Canonicalize BEFORE grouping, denominator calculation and Top N.
    -- Never combine rounded shares or average prices in application code.
    'pais_destino', upper(btrim(regexp_replace("País de Destino"::text, '[[:space:]]+', ' ', 'g'))),
    'tipo', "TIPO"::text,
    'segmento', "SEG PRECO"::text,
    'marca', "Marca ou Descricao"::text
  ) AS dimensions,
    public._mkt_num("U$S FOB"::text) AS fob,
    public._mkt_num("C9L"::text) AS cx
  FROM public."EXP_ARGENTINA"
  WHERE (p_ano IS NULL OR public._mkt_num("ANO"::text)::integer = p_ano)
  -- The published RPC does not support monthly filtering. Keep its period
  -- contract; do not add an unannounced interpretation of p_mes/p_mes_fim.
),
base AS (
  SELECT dimensions ->> lower(p_dimension) AS ent, fob, cx
  FROM source_rows
  WHERE lower(p_dimension) IN ('exportador', 'pais_destino', 'tipo', 'segmento', 'marca')
    AND NOT EXISTS (
      SELECT 1 FROM filters AS f
      WHERE NOT (
        public._market_ai_fold_text(source_rows.dimensions ->> f.dim)
          LIKE public._market_ai_fold_text('%' || f.val || '%')
      ) OR source_rows.dimensions ->> f.dim IS NULL
    )
),
agg AS (
  SELECT ent, sum(fob) AS fob, sum(cx) AS cx FROM base GROUP BY ent
),
scored AS (
  SELECT *, CASE WHEN lower(coalesce(p_rank_by, 'value')) IN ('volume', 'cx9l', 'vol')
    THEN cx ELSE fob END AS metric FROM agg
),
tot AS (
  SELECT nullif(sum(metric), 0) AS denominator FROM scored
)
SELECT (row_number() OVER (ORDER BY scored.metric DESC, scored.ent))::integer,
  coalesce(nullif(btrim(scored.ent), ''), 'Outros (sem especificação)'),
  round(scored.metric / tot.denominator * 100, 1),
  CASE WHEN scored.cx > 0 THEN round(scored.fob / scored.cx, 1) ELSE NULL END,
  round(scored.cx, 1)
FROM scored CROSS JOIN tot
ORDER BY scored.metric DESC, scored.ent
LIMIT coalesce(p_top_n, 15);
$function$;

REVOKE ALL ON FUNCTION public.market_ai_filtered_exp_argentina(
  text, integer, integer, integer, integer, text,
  text, text, text, text, text, text, text, text, text, text, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.market_ai_filtered_exp_argentina(
  text, integer, integer, integer, integer, text,
  text, text, text, text, text, text, text, text, text, text, text, text
) TO anon, authenticated, service_role;

COMMIT;