-- verify_whitespace_normalization.sql
-- Verifica que as funções market_brasil_imports_filtered e
-- market_brasil_imports_aggregates não retornam entidades que diferem
-- apenas por espaços em branco (duplicatas por espaço duplo, trim, etc.)
--
-- Executar via: psql $DATABASE_URL -f supabase/verify_whitespace_normalization.sql
-- Ou no SQL Editor do Supabase (conectado como service_role).
--
-- Resultado esperado: todas as linhas de CHECK mostram ok = true.
-- Se alguma mostrar ok = false, significa que a normalização falhou e
-- ainda existem duplicatas de espaço na dimensão indicada.

-- ── market_brasil_imports_filtered — dimensão rotulo ─────────────────────────
WITH rotulo_rows AS (
  SELECT entity
  FROM market_brasil_imports_filtered('rotulo')
),
rotulo_check AS (
  SELECT
    COUNT(*) AS total,
    COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS distinct_normalized,
    COUNT(*) = COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS ok
  FROM rotulo_rows
)
SELECT
  'market_brasil_imports_filtered(rotulo)' AS check_name,
  total,
  distinct_normalized,
  ok,
  CASE WHEN ok THEN 'PASSOU — sem duplicatas por espaço'
       ELSE 'FALHOU — ' || (total - distinct_normalized)::text || ' entidade(s) duplicada(s) por espaço'
  END AS resultado
FROM rotulo_check;

-- ── market_brasil_imports_filtered — dimensão marca ──────────────────────────
WITH marca_rows AS (
  SELECT entity
  FROM market_brasil_imports_filtered('marca')
),
marca_check AS (
  SELECT
    COUNT(*) AS total,
    COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS distinct_normalized,
    COUNT(*) = COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS ok
  FROM marca_rows
)
SELECT
  'market_brasil_imports_filtered(marca)' AS check_name,
  total,
  distinct_normalized,
  ok,
  CASE WHEN ok THEN 'PASSOU — sem duplicatas por espaço'
       ELSE 'FALHOU — ' || (total - distinct_normalized)::text || ' entidade(s) duplicada(s) por espaço'
  END AS resultado
FROM marca_check;

-- ── market_brasil_imports_filtered — dimensão distribuidor ───────────────────
WITH dist_rows AS (
  SELECT entity
  FROM market_brasil_imports_filtered('distribuidor')
),
dist_check AS (
  SELECT
    COUNT(*) AS total,
    COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS distinct_normalized,
    COUNT(*) = COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS ok
  FROM dist_rows
)
SELECT
  'market_brasil_imports_filtered(distribuidor)' AS check_name,
  total,
  distinct_normalized,
  ok,
  CASE WHEN ok THEN 'PASSOU — sem duplicatas por espaço'
       ELSE 'FALHOU — ' || (total - distinct_normalized)::text || ' entidade(s) duplicada(s) por espaço'
  END AS resultado
FROM dist_check;

-- ── market_brasil_imports_aggregates — dimensão tipo ─────────────────────────
WITH agg_rows AS (
  SELECT tipo AS entity
  FROM market_brasil_imports_aggregates()
),
agg_check AS (
  SELECT
    COUNT(*) AS total,
    COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS distinct_normalized,
    COUNT(*) = COUNT(DISTINCT regexp_replace(trim(entity), '\s+', ' ', 'g')) AS ok
  FROM agg_rows
)
SELECT
  'market_brasil_imports_aggregates(tipo)' AS check_name,
  total,
  distinct_normalized,
  ok,
  CASE WHEN ok THEN 'PASSOU — sem duplicatas por espaço'
       ELSE 'FALHOU — ' || (total - distinct_normalized)::text || ' tipo(s) duplicado(s) por espaço'
  END AS resultado
FROM agg_check;

-- ── Resumo final ─────────────────────────────────────────────────────────────
-- A consulta abaixo lista apenas as falhas, se houver.
-- Nenhuma linha = tudo ok.
WITH rotulo_rows AS (SELECT entity FROM market_brasil_imports_filtered('rotulo')),
     marca_rows  AS (SELECT entity FROM market_brasil_imports_filtered('marca')),
     agg_rows    AS (SELECT tipo AS entity FROM market_brasil_imports_aggregates()),
     all_checks AS (
       SELECT 'rotulo' AS dim, entity FROM rotulo_rows
       UNION ALL
       SELECT 'marca'  AS dim, entity FROM marca_rows
       UNION ALL
       SELECT 'tipo'   AS dim, entity FROM agg_rows
     )
SELECT
  dim,
  entity AS entidade_com_espacos_extras
FROM all_checks
WHERE entity IS DISTINCT FROM regexp_replace(trim(entity), '\s+', ' ', 'g')
ORDER BY dim, entity;
