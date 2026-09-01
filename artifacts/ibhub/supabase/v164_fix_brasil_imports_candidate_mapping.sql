-- Corrige a candidata já criada sem alterar market_brasil_imports.
--
-- A comparação entre as bases confirmou:
--   EXPORTADOR -> MARCA RELATORIO
--   ROTULO     -> MARCA COMPLETA

BEGIN;

UPDATE public.market_brasil_imports_candidate_202606
SET "MARCA RELATORIO" = "EXPORTADOR"
WHERE "MARCA RELATORIO" IS DISTINCT FROM "EXPORTADOR";

CREATE UNIQUE INDEX IF NOT EXISTS market_brasil_candidate_202606_id_idx
  ON public.market_brasil_imports_candidate_202606 ("ID");

COMMIT;

-- QA esperado:
-- divergencias_marca_relatorio = 0
SELECT COUNT(*) AS divergencias_marca_relatorio
FROM public.market_brasil_imports_candidate_202606
WHERE "MARCA RELATORIO" IS DISTINCT FROM "EXPORTADOR";