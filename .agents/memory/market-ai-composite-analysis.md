---
name: Análises compostas da IA de Mercado
description: Regras de escopo, período e cobrança para respostas formadas por vários blocos independentes.
---

Uma análise composta deve congelar a intenção explícita antes da confirmação e executar cada bloco com filtros próprios. Filtros da entidade analisada não podem contaminar rankings competitivos; escopos geográficos distintos precisam de denominadores distintos; métricas diferentes exigem consultas e posições próprias. Pedidos genéricos de “análise completa” de um país não podem herdar apenas a última dimensão: devem materializar um conjunto multidimensional explícito, limitado e confirmado.

**Why:** Validar apenas o texto final ou a presença de algum dado permite respostas aparentemente completas com entidade fora do top, métrica ausente, ano parcial incompatível ou filtro vazado. Isso pode produzir análise incorreta e cobrar crédito indevidamente.

**How to apply:** Modele a completude por bloco e exija todos os anos, métricas e entidades obrigatórios antes da cobrança. Em comparação com ano corrente parcial, aplique o mesmo último mês fechado a todos os anos e rotule a janela. Limites explícitos de ranking também fazem parte da intenção protegida. Nacionalidade de importador/distribuidor descreve o ator brasileiro e nunca substitui o país de origem do vinho. Em follow-up temporal com duas ou mais dimensões explícitas, substitua a dimensão anterior, preserve os filtros geográficos validados, execute uma série anual limitada para cada dimensão e só cobre se todos os blocos estiverem presentes. Uma análise completa de país usa resumo Top 5 por produtor, rótulo, região, DOC, tipo e distribuidor, em valor e volume; a confirmação e a execução devem conter exatamente essas métricas. Preserve as métricas anteriores em acompanhamentos curtos que trocam apenas a dimensão.

“Maiores importadores de vinho do Brasil, com quantas vinícolas portuguesas cada um importa e quais são” pede ranking do mercado brasileiro entre todas as origens, seguido de produtores portugueses por importador. Brasil é destino; Portugal restringe apenas o detalhamento.

**Why:** Filtrar o ranking principal por origem portuguesa muda os importadores escolhidos; limitar os produtores ao Top N transforma a quantidade de nomes exibidos em uma falsa contagem total.

**How to apply:** Confirme os dois escopos separadamente, conte nomes distintos identificados no período inteiro e trate zero produtores identificados como resultado válido, não como prova de ausência de vínculos comerciais. Uma busca por opções semelhantes preserva esse contrato e o último período validado; para históricos sem plano válido, recupere a pergunta da pessoa, nunca o recibo errado do assistente. Não alcance pedidos antigos depois de uma mudança de assunto. Consulta incompleta ou falha de detalhamento não pode cobrar pelo ranking sozinho, e correções não geram débitos retroativos.