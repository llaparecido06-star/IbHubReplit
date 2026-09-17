---
name: Commit atômico de pesquisa paga
description: Regra de consistência entre cobrança, auditoria por sessão e histórico da IA de Mercado.
---

Uma pesquisa paga da IA de Mercado só está concluída quando débito, registro de uso vinculado à sessão e mensagens do usuário/assistente são gravados na mesma transação.

**Why:** Gravar o log depois do débito, ou salvar a resposta em uma operação separada, permite saldo reduzido sem rastreamento, resposta paga ausente do histórico ou entrega concorrente sem crédito.

**How to apply:** Use uma função transacional do banco com validação de propriedade da sessão e débito condicional. Se não houver crédito ou qualquer gravação falhar, não entregue nem salve a resposta paga e reverta toda a operação.

Cada tentativa paga precisa de um identificador aleatório único e durável, separado do hash determinístico do plano. Repetições só são idempotentes quando plano, resposta e evidências também coincidem.

**Why:** Usar o hash do plano como ID confundia uma repetição de rede com uma nova consulta legítima idêntica; guardar idempotência apenas no histórico limitado permitia cobrança duplicada após a retenção.

**How to apply:** Persista o ID em uma tabela sem expiração dentro do mesmo commit. Em confirmação, grave o ID junto do plano pendente e valide ambos atomicamente; reutilização conflitante deve falhar, nunca retornar sucesso.