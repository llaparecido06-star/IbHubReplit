# Teste de restauração do schema — 10 de setembro de 2026

## Escopo

Reconstrução do schema atual do ibhub em projeto Supabase isolado e vazio, sem
restaurar usuários, dados de negócio ou objetos armazenados.

## Fonte

- PostgreSQL de produção: 17.6
- Extração: `pg_dump --schema-only --schema=public --no-owner`
- Baseline: `artifacts/ibhub/supabase/canonical/01_baseline.sql`
- Configuração: `artifacts/ibhub/supabase/canonical/02_platform_config.sql`

## Resultado

| Item | Produção | Projeto restaurado | Resultado |
|---|---:|---:|---|
| Tabelas | 108 | 108 | igual |
| Functions/RPCs do dump | 156 | 156 | igual |
| Policies RLS | 271 | 271 | igual |
| Triggers | 28 | 28 | igual |
| Índices do dump | 168 | 168 | igual |
| Constraints do dump | 140 | 140 | igual |
| Buckets configurados | 9 | 9 | igual |
| Tabelas no Realtime | 13 | 13 | igual |
| ACLs efetivos | — | — | idênticos |

O dump normalizado apresentou somente três diferenças de linhas em branco.
Não houve diferença de definição de objeto ou de privilégio efetivo.

## Problemas encontrados e corrigidos

1. O cliente `pg_dump` 16 não podia extrair PostgreSQL 17; a ferramenta foi
   atualizada para PostgreSQL 17.
2. O papel interno `supabase_admin` não permite que a connection string do
   projeto altere seus default privileges. Esses blocos são removidos pela
   geração da baseline porque o Supabase os gerencia.
3. Defaults de um projeto vazio podiam conceder acesso adicional a functions.
   A baseline agora normaliza ACLs dos papéis da aplicação antes de reaplicar
   os grants reais de produção.

## Segurança do teste

- A identidade física do banco isolado foi comparada com produção antes das
  operações destrutivas.
- A aplicação da baseline ocorreu em transação.
- Nenhuma escrita foi feita no banco de produção.
- Nenhuma connection string foi gravada em arquivos ou logs versionados.

## Conclusão

A baseline canônica recompõe o schema da aplicação em um projeto Supabase novo.
Dados, usuários e arquivos continuam dependendo da estratégia separada de
backup e recuperação.