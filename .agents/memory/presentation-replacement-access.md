---
name: Substituição de apresentações
description: Regra de consistência para trocar slides sem perder o progresso já liberado aos usuários.
---

Ao substituir o documento de uma apresentação, preserve as liberações existentes pela posição sequencial do slide e troque slides, vínculos de liberação e metadados em uma única transação.

**Why:** os vínculos de acesso apontam para IDs de slides. Excluir o manifesto antigo antes de criar o novo apaga o progresso gradual por cascade e uma falha intermediária pode deixar a apresentação vazia.

**How to apply:** prepare os novos objetos antes do commit, faça a troca atômica no banco, remapeie cada posição liberada para o novo ID correspondente e só então remova os objetos antigos. Em falha, remova apenas os novos objetos.