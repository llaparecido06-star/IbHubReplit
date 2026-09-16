---
name: Commit atômico de pesquisa paga
description: Regra de consistência entre cobrança, auditoria por sessão e histórico da IA de Mercado.
---

Uma pesquisa paga da IA de Mercado só está concluída quando débito, registro de uso vinculado à sessão e mensagens do usuário/assistente são gravados na mesma transação.

**Why:** Gravar o log depois do débito, ou salvar a resposta em uma operação separada, permite saldo reduzido sem rastreamento, resposta paga ausente do histórico ou entrega concorrente sem crédito.

**How to apply:** Use uma função transacional do banco com validação de propriedade da sessão e débito condicional. Se não houver crédito ou qualquer gravação falhar, não entregue nem salve a resposta paga e reverta toda a operação.