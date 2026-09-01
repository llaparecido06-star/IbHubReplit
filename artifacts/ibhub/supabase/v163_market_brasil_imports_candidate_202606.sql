-- Homologação da nova base Brasil Importação até junho/2026.
--
-- Este script NÃO altera market_brasil_imports.
-- Ele recria somente a candidata e deixa RLS ativo sem políticas públicas:
-- a candidata fica acessível apenas via service_role até a promoção final.
--
-- Compatibilidade temporária:
--   NCM                         -> DESCRICAO_NCM
--   TAMANHO DE GARRAFA         -> LITRO / GF
--   SEGMENTAÇÃO POR US$ / CX9L -> SEG PREÇO FOB / C9L
--   TIPO DE SEGMENTAÇÃO        -> SEG
--   ROTULO                     -> MARCA COMPLETA
--   EXPORTADOR                 -> MARCA RELATORIO
--   IMPORTADOR                  -> PROVÁVEL DISTRIBUIDOR
--   TIPO DE DISTRIBUIÇÃO       -> DISTRIBUIÇÃO
--
-- A comparação com a base atual confirmou que MARCA RELATORIO corresponde ao
-- EXPORTADOR da fonte nova, enquanto MARCA COMPLETA corresponde a ROTULO.

BEGIN;

DROP TABLE IF EXISTS public.market_brasil_imports_candidate_202606;

CREATE TABLE public.market_brasil_imports_candidate_202606 AS
SELECT
  row_number() OVER (
    ORDER BY
      "DATA",
      "NCM",
      "PAIS ORIGEM",
      "PAIS AQUISICAO",
      "IMPORTADOR",
      "ROTULO",
      "EXPORTADOR",
      "FOB US$",
      "GARRAFAS"
  )::bigint AS "ID",

  -- Fonte nova: manter todas as colunas recebidas.
  "DATA",
  "ANO",
  "MÊS",
  "NCM",
  "PAIS ORIGEM",
  "PAIS AQUISICAO",
  "CONTINENTE",
  "DESCRICAO DETALHADA DO PRODUTO",
  "FOB US$",
  "TAMANHO DE GARRAFA",
  "GARRAFAS",
  "LITRO TOTAL",
  "C9L",
  "US$/C9L",
  "SEGMENTAÇÃO POR US$ / CX9L",
  "TIPO DE SEGMENTAÇÃO",
  "UVA",
  "TIPO",
  "ROTULO",
  "EXPORTADOR",
  "IMPORTADOR",
  "TIPO DE DISTRIBUIÇÃO",
  "REGIAO",
  "DOC",
  "TIPO ESPUMANTES",
  "UNIDADE DESEMBARACO",

  -- Aliases usados pelo schema/RPCs atuais da IA.
  "NCM"                         AS "DESCRICAO_NCM",
  "TAMANHO DE GARRAFA"         AS "LITRO / GF",
  "SEGMENTAÇÃO POR US$ / CX9L" AS "SEG PREÇO FOB / C9L",
  "TIPO DE SEGMENTAÇÃO"        AS "SEG",
  "ROTULO"                     AS "MARCA COMPLETA",
  "EXPORTADOR"                 AS "MARCA RELATORIO",
  "IMPORTADOR"                 AS "PROVÁVEL DISTRIBUIDOR",
  "TIPO DE DISTRIBUIÇÃO"       AS "DISTRIBUIÇÃO"
FROM public.market_brasil_imports_staging_202606;

ALTER TABLE public.market_brasil_imports_candidate_202606
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX market_brasil_candidate_202606_period_idx
  ON public.market_brasil_imports_candidate_202606 ("ANO", "MÊS");

CREATE UNIQUE INDEX market_brasil_candidate_202606_id_idx
  ON public.market_brasil_imports_candidate_202606 ("ID");

CREATE INDEX market_brasil_candidate_202606_origin_idx
  ON public.market_brasil_imports_candidate_202606 ("PAIS ORIGEM");

CREATE INDEX market_brasil_candidate_202606_importer_idx
  ON public.market_brasil_imports_candidate_202606 ("IMPORTADOR");

CREATE INDEX market_brasil_candidate_202606_label_idx
  ON public.market_brasil_imports_candidate_202606 ("ROTULO");

COMMIT;

-- QA pós-criação: executar separadamente no SQL Editor.
-- Os resultados esperados são 191141 linhas, DATA mínima 202401 e máxima 202606.
SELECT
  COUNT(*) AS total_linhas,
  MIN("DATA") AS data_min,
  MAX("DATA") AS data_max,
  COUNT(*) FILTER (WHERE "FOB US$" IS NULL) AS fob_nulo,
  COUNT(*) FILTER (WHERE "C9L" IS NULL) AS c9l_nulo,
  COUNT(*) FILTER (WHERE "PAIS ORIGEM" IS NULL) AS pais_origem_nulo,
  COUNT(*) FILTER (WHERE "IMPORTADOR" IS NULL) AS importador_nulo,
  COUNT(*) FILTER (WHERE "ROTULO" IS NULL) AS rotulo_nulo
FROM public.market_brasil_imports_candidate_202606;

SELECT
  "ANO",
  "MÊS",
  COUNT(*) AS total_linhas
FROM public.market_brasil_imports_candidate_202606
GROUP BY "ANO", "MÊS"
ORDER BY "ANO", "MÊS";