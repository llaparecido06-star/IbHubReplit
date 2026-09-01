-- Promoção controlada da base Brasil Importação até junho/2026.
--
-- PRÉ-REQUISITOS:
--   1. market_brasil_imports_candidate_202606 existe.
--   2. v164_fix_brasil_imports_candidate_mapping.sql retornou 0.
--   3. Se market_brasil_imports_backup_202606 já existir, ele precisa ser o
--      backup original com 181227 linhas e DATA nula.
--
-- O script mantém o nome da tabela principal para que os RPCs e o servidor
-- continuem funcionando sem alteração de rota. Toda a substituição acontece
-- dentro de uma transação; se qualquer etapa falhar, o PostgreSQL desfaz tudo.

BEGIN;

DO $$
DECLARE
  backup_rows bigint;
  backup_rows_with_new_data bigint;
BEGIN
  IF to_regclass('public.market_brasil_imports_backup_202606') IS NOT NULL THEN
    SELECT COUNT(*)
      INTO backup_rows
      FROM public.market_brasil_imports_backup_202606;

    SELECT COUNT(*)
      INTO backup_rows_with_new_data
      FROM public.market_brasil_imports_backup_202606
      WHERE "DATA" IS NOT NULL;

    IF backup_rows <> 181227 OR backup_rows_with_new_data <> 0 THEN
      RAISE EXCEPTION
        'Backup existente não corresponde à base original: linhas=%, linhas_com_data=%',
        backup_rows,
        backup_rows_with_new_data;
    END IF;
  END IF;
END
$$;

-- Acrescenta à tabela principal as colunas que só existem na fonte nova.
ALTER TABLE public.market_brasil_imports
  ADD COLUMN IF NOT EXISTS "DATA" integer,
  ADD COLUMN IF NOT EXISTS "NCM" text,
  ADD COLUMN IF NOT EXISTS "TAMANHO DE GARRAFA" numeric,
  ADD COLUMN IF NOT EXISTS "SEGMENTAÇÃO POR US$ / CX9L" text,
  ADD COLUMN IF NOT EXISTS "TIPO DE SEGMENTAÇÃO" text,
  ADD COLUMN IF NOT EXISTS "ROTULO" text,
  ADD COLUMN IF NOT EXISTS "EXPORTADOR" text,
  ADD COLUMN IF NOT EXISTS "IMPORTADOR" text,
  ADD COLUMN IF NOT EXISTS "TIPO DE DISTRIBUIÇÃO" text,
  ADD COLUMN IF NOT EXISTS "UNIDADE DESEMBARACO" text;

-- Backup inclui o schema atual e todos os dados anteriores à promoção.
-- IF NOT EXISTS permite repetir a promoção depois de um rollback sem
-- sobrescrever o backup original.
CREATE TABLE IF NOT EXISTS public.market_brasil_imports_backup_202606
AS TABLE public.market_brasil_imports;

ALTER TABLE public.market_brasil_imports_backup_202606
  ENABLE ROW LEVEL SECURITY;

-- Preserva o objeto/tabela que os RPCs já conhecem; somente os dados mudam.
DELETE FROM public.market_brasil_imports;

INSERT INTO public.market_brasil_imports (
  "ID",
  "DATA",
  "ANO",
  "MÊS",
  "NCM",
  "DESCRICAO_NCM",
  "PAIS ORIGEM",
  "PAIS AQUISICAO",
  "CONTINENTE",
  "DESCRICAO DETALHADA DO PRODUTO",
  "FOB US$",
  "TAMANHO DE GARRAFA",
  "LITRO / GF",
  "GARRAFAS",
  "LITRO TOTAL",
  "C9L",
  "US$/C9L",
  "SEGMENTAÇÃO POR US$ / CX9L",
  "SEG PREÇO FOB / C9L",
  "TIPO DE SEGMENTAÇÃO",
  "SEG",
  "UVA",
  "TIPO",
  "ROTULO",
  "MARCA COMPLETA",
  "EXPORTADOR",
  "MARCA RELATORIO",
  "IMPORTADOR",
  "PROVÁVEL DISTRIBUIDOR",
  "TIPO DE DISTRIBUIÇÃO",
  "DISTRIBUIÇÃO",
  "REGIAO",
  "DOC",
  "TIPO ESPUMANTES",
  "UNIDADE DESEMBARACO"
)
SELECT
  "ID",
  "DATA",
  "ANO",
  "MÊS",
  "NCM",
  "DESCRICAO_NCM",
  "PAIS ORIGEM",
  "PAIS AQUISICAO",
  "CONTINENTE",
  "DESCRICAO DETALHADA DO PRODUTO",
  "FOB US$",
  "TAMANHO DE GARRAFA",
  "LITRO / GF",
  "GARRAFAS",
  "LITRO TOTAL",
  "C9L",
  "US$/C9L",
  "SEGMENTAÇÃO POR US$ / CX9L",
  "SEG PREÇO FOB / C9L",
  "TIPO DE SEGMENTAÇÃO",
  "SEG",
  "UVA",
  "TIPO",
  "ROTULO",
  "MARCA COMPLETA",
  "EXPORTADOR",
  "MARCA RELATORIO",
  "IMPORTADOR",
  "PROVÁVEL DISTRIBUIDOR",
  "TIPO DE DISTRIBUIÇÃO",
  "DISTRIBUIÇÃO",
  "REGIAO",
  "DOC",
  "TIPO ESPUMANTES",
  "UNIDADE DESEMBARACO"
FROM public.market_brasil_imports_candidate_202606;

-- Evita conflito futuro caso o ID use sequence/identity.
DO $$
DECLARE
  sequence_name text;
  maximum_id bigint;
BEGIN
  SELECT pg_get_serial_sequence('public.market_brasil_imports', 'ID')
    INTO sequence_name;
  SELECT MAX("ID") INTO maximum_id
    FROM public.market_brasil_imports;

  IF sequence_name IS NOT NULL AND maximum_id IS NOT NULL THEN
    PERFORM setval(sequence_name::regclass, maximum_id, true);
  END IF;
END
$$;

COMMIT;

-- QA pós-promoção: total esperado 191141, DATA 202401..202606.
SELECT
  COUNT(*) AS total_linhas,
  MIN("DATA") AS data_min,
  MAX("DATA") AS data_max,
  COUNT(*) FILTER (WHERE "MARCA COMPLETA" IS DISTINCT FROM "ROTULO") AS divergencias_rotulo,
  COUNT(*) FILTER (WHERE "MARCA RELATORIO" IS DISTINCT FROM "EXPORTADOR") AS divergencias_exportador,
  COUNT(*) FILTER (WHERE "PROVÁVEL DISTRIBUIDOR" IS DISTINCT FROM "IMPORTADOR") AS divergencias_importador
FROM public.market_brasil_imports;
