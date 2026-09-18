---
name: Versionamento de RPCs pagas da IA de Mercado
description: Regra de compatibilidade para evoluir commits transacionais sem quebrar deploys com API e banco em versões diferentes.
---

Não altere o tipo de retorno de uma RPC publicada que pode estar em uso. Preserve a versão antiga e crie uma nova versão para respostas estruturadas, replay ou metadados adicionais.

**Why:** API e banco podem ser atualizados em momentos diferentes. Trocar o retorno da mesma assinatura quebra clientes durante o rollout e pode transformar uma proteção de idempotência em cobrança ou resposta duplicada.

**How to apply:** publique primeiro a nova migration, depois faça a API chamar a versão nova. O fallback pode ocorrer apenas quando o PostgreSQL/PostgREST indicar que a função nova não existe; outros erros devem falhar explicitamente. Valide as duas versões em PostgreSQL real e mantenha a versão antiga com seu contrato original.