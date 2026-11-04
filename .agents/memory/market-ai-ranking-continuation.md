---
name: Continuação dos rankings da IA de Mercado
description: O significado de pedir mais opções e as restrições para preservar a pesquisa original.
---

“Ver mais” na IA de Mercado deve entregar opções ainda não apresentadas do mesmo ranking, preservando filtros, período, dimensão e métrica. Não significa executar novamente o Top N inicial. O Retail já possui continuação própria e não deve ser substituído pela implementação das bases comerciais.

**Why:** O usuário relatou repetição da mesma lista nas bases não Retail e confirmou que a continuação Retail já funcionava.

**How to apply:** Vincule cada continuação à pesquisa efetivamente executada no servidor e aos itens realmente entregues, não apenas ao tamanho solicitado. Falha, ausência de dados e confirmação pendente não autorizam avançar a posição. Análises com múltiplos blocos não podem ser reduzidas silenciosamente a uma única lista para permitir paginação.
