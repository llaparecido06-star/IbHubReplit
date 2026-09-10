# Trilha canônica do banco

Esta é a única trilha para reconstrução do schema e para migrations futuras.

## Ordem em banco Supabase novo

1. `00_prerequisites.sql`
2. `01_baseline.sql`
3. `02_platform_config.sql`
4. migrations futuras em `migrations/`, por timestamp UTC

Não execute `01_baseline.sql` em produção. Ela recusa bancos que já tenham tabelas em `public`.

Os SQLs antigos fora desta pasta são histórico e não devem ser reaplicados por ordem de nome.
`schema.sql` também é histórico e não é fonte de verdade.

## Atualizar a baseline

Configure `SUPABASE_DB_URL` em Secrets e execute:

```bash
./scripts/refresh-supabase-baseline.sh
```

O script usa `pg_dump --schema-only`, não lê dados e não altera o banco de origem.

## Dados

A baseline contém schema, functions/RPCs, triggers, grants, RLS e policies. Ela não contém
usuários, conteúdo, arquivos ou dados de negócio. Esses itens pertencem ao processo de backup.

## Validação

Uma validação completa exige um projeto Supabase vazio e isolado. Após aplicar os três arquivos,
compare o inventário com `baseline-manifest.txt` e execute o checklist de restauração em
`docs/checklist-teste-restauracao.md`.