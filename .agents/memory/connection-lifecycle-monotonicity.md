---
name: Ciclo de vida de conexões
description: Regra de transição segura para solicitações e aceitações de conexão.
---

Uma conexão aceita é terminal para novas tentativas de envio do mesmo par: uma
solicitação repetida deve responder como já aceita, nunca voltar seu estado para
pendente.

**Why:** telas móveis podem estar desatualizadas e repetir uma ação após o outro
usuário ter aceitado. Regravar `pending` nesse caso faz o convite e seus botões
voltarem a aparecer.

**How to apply:** toda mutação de solicitação deve consultar o estado atual antes
de alterar a conexão e tratar `accepted` como uma transição proibida para
`pending`. Leituras de notificações também devem preferir o estado aceito quando
existirem registros históricos duplicados.