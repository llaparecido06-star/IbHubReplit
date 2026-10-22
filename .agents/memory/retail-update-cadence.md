---
name: Periodicidade das bases Retail
description: Base mãe de 24 meses e novos levantamentos mensais de preço Retail.
---

O responsável informou que a base mãe de Retail cobre os últimos 24 meses e que haverá bases mensais de atualização de preço a partir de setembro. Confirmou que a base mãe contém somente valores consolidados dos 24 meses, sem registros separados por mês.

**Why:** são períodos de cobertura diferentes; combinar um consolidado de 24 meses com um levantamento mensal pode duplicar observações e distorcer comparações.

**How to apply:** não inferir 24 séries mensais a partir do consolidado nem recalcular uma janela móvel exata apenas adicionando novos meses. Uma janela móvel exige os dados mensais históricos ou um novo consolidado da fonte. A periodicidade informada não autoriza substituir a base mãe; a organização em referência histórica e levantamentos mensais foi recomendada, mas ainda não aprovada para implementação.

O responsável confirmou que o levantamento mensal analisado fornece tamanho de embalagem, quantidade de garrafas e preço. O volume em litros foi calculado durante a montagem da planilha; não é um volume original independente da fonte.

**Why:** interpretar os litros calculados como dado original pode levar à alteração incorreta da quantidade de garrafas fornecida pela fonte. O levantamento não deve ser tratado como contendo somente preços.

**How to apply:** preserve a quantidade original de garrafas. Com tamanho por garrafa em litros, volume é quantidade × tamanho e C9L é volume ÷ 9; confirme a unidade da embalagem antes de converter. Quantidade × preço por garrafa é um valor calculado, não faturamento informado diretamente pela fonte.

O responsável informou em 2026-10-22 que os próximos levantamentos mensais
serão enviados no mesmo modelo da nova lista de varejo, e pediu verificação
antes de qualquer alteração na integração.

**Why:** a recorrência mensal é um compromisso de fornecimento, não autorização
para substituir o consolidado histórico ou conectar automaticamente uma tabela nova.

**How to apply:** validar período, identidade dos produtos, unidades e cálculos
a cada carga; apresentar as divergências antes de propor alterações na fonte
ou na leitura da IA.
