---
name: Versionamento de RPCs pagas da IA de Mercado
description: Regra de compatibilidade para evoluir commits transacionais sem quebrar deploys com API e banco em versões diferentes.
---

Não altere o tipo de retorno de uma RPC publicada que pode estar em uso. Preserve a versão antiga e crie uma nova versão para respostas estruturadas, replay ou metadados adicionais.

**Why:** API e banco podem ser atualizados em momentos diferentes. Trocar o retorno da mesma assinatura quebra clientes durante o rollout e pode transformar uma proteção de idempotência em cobrança ou resposta duplicada.

**How to apply:** publique primeiro a nova migration, depois faça a API chamar a versão nova. O fallback pode ocorrer apenas quando o PostgreSQL/PostgREST indicar que a função nova não existe; outros erros devem falhar explicitamente. Valide as duas versões em PostgreSQL real e mantenha a versão antiga com seu contrato original.

Uma resposta de sucesso da RPC paga instalada pode trazer `replayed: false` e saldos sem trazer `charged: true`; `charged: false` explícito continua significando falta de crédito. Não use a presença de `charged: true` como única prova do débito.

**Why:** Um teste com contas temporárias no Supabase ativo debitou corretamente e registrou a auditoria, mas a resposta publicada omitiu `charged: true`, diferentemente da definição da migração local. O código-fonte da migração não garante sozinho o formato efetivo de uma função já publicada.

**How to apply:** Em smoke tests do débito, confira saldo antes/depois, replay e uma única linha de auditoria; não dependa exclusivamente do campo opcional. Para alterar o contrato publicado, confira a definição real antes de escrever um teste de resposta estrita.