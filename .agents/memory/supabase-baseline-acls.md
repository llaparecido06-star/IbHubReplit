---
name: Baseline Supabase e ACLs
description: Restrições para restaurar grants de produção de forma determinística em projetos Supabase vazios.
---

Ao gerar uma baseline, normalize primeiro os ACLs de `anon`, `authenticated` e
`service_role`, depois reaplique os grants extraídos. Não remova globalmente o
EXECUTE de `PUBLIC`: funções que mantêm o default legítimo não recebem um
`GRANT PUBLIC` explícito no dump.

Ignore os blocos de default privileges pertencentes ao papel interno
`supabase_admin`; a connection string do projeto não pode alterá-los.

**Why:** Um restore inicialmente herdou grants mais amplos do projeto vazio; a
normalização excessiva seguinte tornou algumas funções mais restritivas. A
comparação de ACLs efetivos identificou e validou a correção.

**How to apply:** Compare privilégios efetivos por objeto e papel entre origem e
destino, não apenas o texto do `pg_dump`.