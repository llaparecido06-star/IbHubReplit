-- ============================================================================
-- v147 — IA de Mercado
-- 1) Corrige o check constraint de ai_credit_usage_log para aceitar 'market_ia'
--    (o log de consumo estava falhando em silêncio).
-- 2) Cria a RPC market_retail_stats: preço médio retail agregado no BANCO
--    (a base inteira, ~31 mil linhas), substituindo a amostra de 1000 linhas
--    feita em memória no servidor.
-- Aplicar no SQL Editor do Supabase. Idempotente (pode rodar mais de uma vez).
-- ============================================================================

-- ── 1. credit_type check constraint ─────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ai_credit_usage_log'
      AND constraint_name = 'ai_credit_usage_log_credit_type_check'
  ) THEN
    ALTER TABLE ai_credit_usage_log DROP CONSTRAINT ai_credit_usage_log_credit_type_check;
  END IF;
  ALTER TABLE ai_credit_usage_log ADD CONSTRAINT ai_credit_usage_log_credit_type_check
    CHECK (credit_type IN ('ai_search', 'bi_reveal', 'market_ia'));
END $$;

-- ── 2. Número tolerante para a base retail ("9690,3" → 9690.3) ──────────────
CREATE OR REPLACE FUNCTION _retail_num(v text)
RETURNS numeric
LANGUAGE plpgsql IMMUTABLE
AS $$
BEGIN
  IF v IS NULL OR btrim(v) = '' OR btrim(v) = '-' THEN RETURN NULL; END IF;
  RETURN replace(replace(btrim(v), '.', ''), ',', '.')::numeric;
EXCEPTION WHEN OTHERS THEN
  -- fallback: tenta só trocar vírgula por ponto (valores sem separador de milhar)
  BEGIN
    RETURN replace(btrim(v), ',', '.')::numeric;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
END $$;
REVOKE ALL ON FUNCTION _retail_num(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION _retail_num(text) TO service_role;

-- ── 3. RPC de estatísticas retail (preço médio por dimensão) ────────────────
-- Única métrica desta base: preço médio retail R$ (sem market share).
DROP FUNCTION IF EXISTS market_retail_stats(text, text, text, text, text, int);
CREATE FUNCTION market_retail_stats(
  p_group_by    text,
  p_categoria   text DEFAULT NULL,
  p_pais_origem text DEFAULT NULL,
  p_nac_imp     text DEFAULT NULL,
  p_tipo        text DEFAULT NULL,
  p_top_n       int  DEFAULT 15
)
RETURNS TABLE (entity text, preco_medio numeric, itens numeric)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  col text;
BEGIN
  col := CASE p_group_by
    WHEN 'categoria'   THEN 'CATEGORIA'
    WHEN 'tipo'        THEN 'TIPO'
    WHEN 'pais_origem' THEN 'PAIS DE ORIGEM'
    WHEN 'marca'       THEN 'MARCA'
    WHEN 'fabricante'  THEN 'FABRICANTE'
    WHEN 'segmento'    THEN 'SEG PRECO RETAIL'
    WHEN 'nac_imp'     THEN 'NAC / IMP'
    ELSE NULL
  END;
  IF col IS NULL THEN
    RAISE EXCEPTION 'group_by inválido: %', p_group_by;
  END IF;

  RETURN QUERY EXECUTE format($q$
    SELECT COALESCE(NULLIF(btrim(t.%1$I), ''), 'Outros')          AS entity,
           round(avg(_retail_num(t."PRECO RETAIL")), 2)           AS preco_medio,
           round(sum(COALESCE(_retail_num(t."GARRAFAS"), 1)), 0)  AS itens
    FROM market_brasil_retail t
    WHERE _retail_num(t."PRECO RETAIL") > 0
      AND ($1 IS NULL OR t."CATEGORIA"      ILIKE $1)
      AND ($2 IS NULL OR t."PAIS DE ORIGEM" ILIKE '%%' || $2 || '%%')
      AND ($3 IS NULL OR t."NAC / IMP"      =  $3)
      AND ($4 IS NULL OR t."TIPO"           ILIKE $4)
    GROUP BY 1
    ORDER BY itens DESC
    LIMIT $5
  $q$, col)
  USING p_categoria, p_pais_origem, p_nac_imp, p_tipo, p_top_n;
END $$;

REVOKE ALL ON FUNCTION market_retail_stats(text, text, text, text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_retail_stats(text, text, text, text, text, int) TO service_role;

-- ── Verificação rápida ───────────────────────────────────────────────────────
-- SELECT * FROM market_retail_stats('segmento');
-- SELECT * FROM market_retail_stats('segmento', NULL, 'CHILE');
-- INSERT em ai_credit_usage_log com credit_type='market_ia' deve passar no check.
