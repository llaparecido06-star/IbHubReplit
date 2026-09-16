---
name: Análises compostas da IA de Mercado
description: Regras de escopo, período e cobrança para respostas formadas por vários blocos independentes.
---

Uma análise composta deve congelar a intenção explícita antes da confirmação e executar cada bloco com filtros próprios. Filtros da entidade analisada não podem contaminar rankings competitivos; escopos geográficos distintos precisam de denominadores distintos; métricas diferentes exigem consultas e posições próprias.

**Why:** Validar apenas o texto final ou a presença de algum dado permite respostas aparentemente completas com entidade fora do top, métrica ausente, ano parcial incompatível ou filtro vazado. Isso pode produzir análise incorreta e cobrar crédito indevidamente.

**How to apply:** Modele a completude por bloco e exija todos os anos, métricas e entidades obrigatórios antes da cobrança. Em comparação com ano corrente parcial, aplique o mesmo último mês fechado a todos os anos e rotule a janela. Limites explícitos de ranking também fazem parte da intenção protegida. Nacionalidade de importador/distribuidor descreve o ator brasileiro e nunca substitui o país de origem do vinho. Em follow-up temporal com duas ou mais dimensões explícitas, substitua a dimensão anterior, preserve os filtros geográficos validados, execute uma série anual limitada para cada dimensão e só cobre se todos os blocos estiverem presentes.