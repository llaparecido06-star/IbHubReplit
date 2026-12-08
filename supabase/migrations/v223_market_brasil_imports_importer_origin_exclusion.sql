-- Support complete-cohort exclusions for importer rankings in Brasil Importação.
-- A Chile-origin match excludes the importer, not only the Chile rows.
BEGIN;

DO $migration$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'market_brasil_imports_filtered'
  LOOP
    EXECUTE format('DROP FUNCTION %s', fn.signature);
  END LOOP;
END;
$migration$;

CREATE FUNCTION public.market_brasil_imports_filtered(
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
  p_filter6_dim text DEFAULT NULL, p_filter6_val text DEFAULT NULL,
  p_filter7_dim text DEFAULT NULL, p_filter7_val text DEFAULT NULL,
  p_filter8_dim text DEFAULT NULL, p_filter8_val text DEFAULT NULL,
  p_filter9_dim text DEFAULT NULL, p_filter9_val text DEFAULT NULL,
  p_filter10_dim text DEFAULT NULL, p_filter10_val text DEFAULT NULL,
  p_preco_min_usd numeric DEFAULT NULL, p_preco_max_usd numeric DEFAULT NULL,
  p_exclude_origin text DEFAULT NULL
) RETURNS TABLE(rank int, entity text, share_pct numeric, avg_price_c9l numeric, volume_cx9l numeric)
LANGUAGE plpgsql STABLE SET statement_timeout = '120s' AS $fn$
DECLARE
  dmap jsonb := '{
    "marca":"MARCA RELATORIO", "rotulo":"MARCA COMPLETA",
    "pais_origem":"PAIS ORIGEM", "tipo":"TIPO",
    "segmento":"SEG PREÇO FOB / C9L", "seg":"SEG", "uva":"UVA",
    "regiao":"REGIAO", "doc":"DOC", "continente":"CONTINENTE",
    "distribuidor":"PROVÁVEL DISTRIBUIDOR", "importador":"PROVÁVEL DISTRIBUIDOR",
    "distribuicao":"DISTRIBUIÇÃO", "tipo_espumantes":"TIPO ESPUMANTES",
    "produto":"DESCRICAO_NCM", "descricao_ncm":"DESCRICAO_NCM",
    "formato_garrafa":"LITRO / GF"
  }'::jsonb;
  dim_col text;
  rank_expr text;
  where_f text := 'TRUE';
  d text;
  v text;
  c text;
BEGIN
  dim_col := dmap ->> lower(coalesce(p_dimension, ''));
  IF dim_col IS NULL THEN RETURN; END IF;
  IF p_exclude_origin IS NOT NULL
     AND lower(coalesce(p_dimension, '')) NOT IN ('distribuidor', 'importador') THEN
    RAISE EXCEPTION 'origin exclusion is only supported for importer rankings';
  END IF;
  rank_expr := CASE
    WHEN lower(coalesce(p_rank_by, 'fob')) IN ('volume', 'cx9l', 'vol') THEN 'cx'
    ELSE 'fob'
  END;

  FOR d, v IN SELECT * FROM (VALUES
    (p_filter1_dim,p_filter1_val),(p_filter2_dim,p_filter2_val),
    (p_filter3_dim,p_filter3_val),(p_filter4_dim,p_filter4_val),
    (p_filter5_dim,p_filter5_val),(p_filter6_dim,p_filter6_val),
    (p_filter7_dim,p_filter7_val),(p_filter8_dim,p_filter8_val),
    (p_filter9_dim,p_filter9_val),(p_filter10_dim,p_filter10_val)
  ) AS f(d,v)
  LOOP
    c := dmap ->> lower(coalesce(d, ''));
    IF p_exclude_origin IS NOT NULL AND lower(coalesce(d, '')) = 'pais_origem' THEN
      RAISE EXCEPTION 'positive origin filter conflicts with importer origin exclusion';
    END IF;
    IF c IS NOT NULL AND coalesce(v, '') <> '' THEN
      where_f := where_f || format(
        ' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)',
        c,
        '%' || v || '%'
      );
    END IF;
  END LOOP;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT regexp_replace(trim(source.%1$I::text), '\s+', ' ', 'g') AS ent,
             _mkt_num(source."FOB US$"::text) AS fob,
             _mkt_num(source."C9L"::text) AS cx
      FROM public.market_brasil_imports AS source
      WHERE ($1 IS NULL OR _mkt_num(source."ANO"::text)::int >= $1)
        AND ($2 IS NULL OR _mkt_num(source."ANO"::text)::int <= $2)
        AND ($3 IS NULL OR _mkt_mes(source."MÊS"::text) >= $3)
        AND ($4 IS NULL OR _mkt_mes(source."MÊS"::text) <= $4)
        AND ($5 IS NULL OR upper(source."DESCRICAO_NCM"::text) = ANY (SELECT upper(unnest($5))))
        AND ($6 IS NULL OR _mkt_num(source."FOB US$"::text) / NULLIF(_mkt_num(source."C9L"::text), 0) >= $6)
        AND ($7 IS NULL OR _mkt_num(source."FOB US$"::text) / NULLIF(_mkt_num(source."C9L"::text), 0) <= $7)
        AND (%2$s)
        AND (
          $8 IS NULL
          OR NULLIF(trim(source."PROVÁVEL DISTRIBUIDOR"::text), '') IS NULL
          OR NOT EXISTS (
            SELECT 1
            FROM public.market_brasil_imports AS excluded
            WHERE ($1 IS NULL OR _mkt_num(excluded."ANO"::text)::int >= $1)
              AND ($2 IS NULL OR _mkt_num(excluded."ANO"::text)::int <= $2)
              AND ($3 IS NULL OR _mkt_mes(excluded."MÊS"::text) >= $3)
              AND ($4 IS NULL OR _mkt_mes(excluded."MÊS"::text) <= $4)
              AND ($5 IS NULL OR upper(excluded."DESCRICAO_NCM"::text) = ANY (SELECT upper(unnest($5))))
              AND ($6 IS NULL OR _mkt_num(excluded."FOB US$"::text) / NULLIF(_mkt_num(excluded."C9L"::text), 0) >= $6)
              AND ($7 IS NULL OR _mkt_num(excluded."FOB US$"::text) / NULLIF(_mkt_num(excluded."C9L"::text), 0) <= $7)
              AND (%2$s)
              AND _market_ai_fold_text(trim(excluded."PAIS ORIGEM"::text))
                = _market_ai_fold_text(trim($8))
              AND NULLIF(trim(excluded."PROVÁVEL DISTRIBUIDOR"::text), '') IS NOT NULL
              AND regexp_replace(trim(excluded."PROVÁVEL DISTRIBUIDOR"::text), '\s+', ' ', 'g')
                = regexp_replace(trim(source."PROVÁVEL DISTRIBUIDOR"::text), '\s+', ' ', 'g')
          )
        )
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%3$s), 0) AS t FROM agg
    )
    SELECT row_number() OVER (ORDER BY agg.%3$s DESC)::int,
           COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%3$s / tot.t * 100, 1),
           CASE WHEN agg.cx > 0 THEN round(agg.fob / agg.cx, 1) ELSE NULL END,
           round(agg.cx, 1)
    FROM agg, tot ORDER BY agg.%3$s DESC LIMIT $9
  $q$, dim_col, where_f, rank_expr)
  USING p_ano_corte, p_ano_fim, p_mes_min, p_mes_max, p_produtos,
    p_preco_min_usd, p_preco_max_usd, p_exclude_origin, COALESCE(p_top_n, 15);
END;
$fn$;

REVOKE ALL ON FUNCTION public.market_brasil_imports_filtered(
  text, int, int, int, int, int, text, text[],
  text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text, text,
  numeric, numeric, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.market_brasil_imports_filtered(
  text, int, int, int, int, int, text, text[],
  text, text, text, text, text, text, text, text, text, text,
  text, text, text, text, text, text, text, text, text, text,
  numeric, numeric, text
) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
