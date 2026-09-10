-- ATENÇÃO: operação destrutiva e irreversível sem backup.
--
-- Use SOMENTE no projeto Supabase antigo do Ideal.BI que será convertido
-- em ambiente isolado para teste de restauração do ibhub.
--
-- Este script:
--   1. verifica a presença de tabelas características do banco antigo;
--   2. exige a assinatura exata dos 81 objetos encontrados no banco de teste;
--   3. apaga todo o schema public;
--   4. recria o schema public vazio e seus grants padrão;
--   5. preserva auth, storage, realtime e demais schemas do Supabase.

begin;

do $reset_guard$
declare
  schema_fingerprint text;
begin
  if to_regclass('public.catalogo_atividade') is null
     or to_regclass('public.usuario') is null
     or to_regclass('public.usuario_empresa') is null then
    raise exception
      'RESET RECUSADO: este banco não corresponde ao legado Ideal.BI esperado';
  end if;

  select md5(
    string_agg(
      n.nspname || '.' || c.relname || ':' || c.relkind::text,
      ',' order by n.nspname, c.relname, c.relkind::text
    )
  )
  into schema_fingerprint
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm', 'S');

  if schema_fingerprint is distinct from 'd087e5e26a2bdcd0c22345ccf5ac5e57' then
    raise exception
      'RESET RECUSADO: a assinatura do schema não corresponde ao banco de teste aprovado';
  end if;
end
$reset_guard$;

drop schema public cascade;
create schema public;

comment on schema public is 'standard public schema';

grant usage on schema public to postgres;
grant usage on schema public to anon;
grant usage on schema public to authenticated;
grant usage on schema public to service_role;

grant all on schema public to postgres;
grant all on schema public to supabase_admin;

alter default privileges for role postgres in schema public
  grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to postgres, anon, authenticated, service_role;

commit;

-- Deve retornar zero antes da aplicação da baseline.
select count(*) as public_objects_after_reset
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p', 'v', 'm', 'S');