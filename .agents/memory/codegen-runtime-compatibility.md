---
name: Compatibilidade do gerador com runtimes
description: Como atualizar Orval sem migrar implicitamente React Query e Zod.
---

Ao atualizar Orval, mantenha explícitas as versões principais dos runtimes de destino e revise a configuração do formatador antes de regenerar os clientes.

**Why:** A inferência do gerador em um monorepo pode não localizar os pacotes instalados nos consumidores. Uma atualização gerou hooks React Query v4 e validadores Zod v4 apesar de o projeto usar React Query v5 e Zod v3; estes validadores falham também em runtime, não apenas no TypeScript.

**How to apply:** Preserve as versões escolhidas pelo produto em vez de migrar frameworks para acompanhar defaults do gerador. Regenere, compile os pacotes compartilhados e consumidores e execute fixtures HTTP dos contratos afetados. Nunca edite arquivos gerados manualmente para mascarar incompatibilidades.
