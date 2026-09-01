-- Rollback da promoção Brasil Importação 202606.
--
-- Execute somente se o QA pós-promoção ou os testes da IA indicarem problema.
-- O backup não é apagado, para permitir auditoria e uma nova tentativa.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.market_brasil_imports_backup_202606') IS NULL THEN
    RAISE EXCEPTION
      'Backup public.market_brasil_imports_backup_202606 não encontrado; rollback cancelado';
  END IF;
END
$$;

DELETE FROM public.market_brasil_imports;

INSERT INTO public.market_brasil_imports
SELECT *
FROM public.market_brasil_imports_backup_202606;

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

SELECT
  COUNT(*) AS total_linhas_restauradas,
  COUNT(*) FILTER (WHERE "DATA" IS NOT NULL) AS linhas_com_data_nova
FROM public.market_brasil_imports;