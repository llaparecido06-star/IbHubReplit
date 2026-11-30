---
name: Periodicidade das bases Retail
description: Base mãe de 24 meses e novos levantamentos mensais de preço Retail.
---

O responsável informou que a base mãe de Retail cobre os últimos 24 meses e que haverá bases mensais de atualização de preço a partir de setembro. Confirmou que a base mãe contém somente valores consolidados dos 24 meses, sem registros separados por mês.

**Why:** são períodos de cobertura diferentes; combinar um consolidado de 24 meses com um levantamento mensal pode duplicar observações e distorcer comparações.

**How to apply:** não inferir 24 séries mensais a partir do consolidado nem recalcular uma janela móvel exata apenas adicionando novos meses. Uma janela móvel exige os dados mensais históricos ou um novo consolidado da fonte. O responsável aprovou manter o consolidado e os levantamentos mensais separados, sem substituir a base mãe.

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

O responsável aprovou incorporar os últimos preços mensais às análises e
consultas de SKUs, preservando as duas fontes separadas para futuras análises
mês a mês e ano a ano.

**Why:** a atualização de preços não transforma o consolidado de 24 meses em
uma série temporal mensal nem autoriza misturar seus volumes com os do mês.

**How to apply:** explicitar fonte e período das respostas; manter métricas
de uma mesma análise no mesmo recorte temporal e não fabricar comparações
quando ainda não houver meses suficientes.

Em 2026-10-22, o responsável inverteu a escolha anterior: o consolidado dos
últimos 24 meses é o padrão para preços, SKUs e demais consultas Retail.
A última base mensal de preços fica disponível por pedido explícito.

**Why:** a análise principal deve cobrir os 24 meses; consultar preços recentes
é uma escolha separada, sem apresentar preço histórico como atualização mensal.

**How to apply:** identificar a fonte e o período; não misturar métricas entre
eles. Complementar apenas dados cadastrais com identidade de produto comprovada,
nunca pelo EAN isolado. Indisponibilidade técnica ou conflito de identidade
não equivalem a ausência de registros e não autorizam fallback silencioso.

Quando há resultados no consolidado, oferecer uma pergunta clicável para o
mesmo recorte na última base mensal de preços disponível, sem abrir um segundo
bloco de dados automaticamente. Identificar mês/ano na resposta mensal.

**Why:** o usuário escolhe se quer outra pesquisa e outro consumo de crédito,
sem misturar períodos nem cobrar antecipadamente por uma sugestão.
O usuário confirmou como adequado esse formato em um ranking de espumantes
nacionais: fonte histórica explícita e oferta mensal
separada com aviso de cobrança condicionada à entrega de dados. Essa aprovação
é do formato e do recorte, não uma validação independente dos números da fonte.

O usuário pediu retirar o parágrafo técnico “Denominadores: ...” das respostas
Retail, preservando cálculos, filtros e rótulos de participação em valor e volume.

**Why:** simplificar a leitura sem alterar a metodologia da análise.

**How to apply:** não reintroduzir automaticamente essa explicação nos rankings;
manter as informações de fonte, período e avisos de cobertura relevantes.

**How to apply:** a sugestão aparece na resposta consolidada; o clique é
uma nova consulta que preserva filtros, dimensão e ordenação. A cobrança
continua condicionada a dados entregues; ausência e falha técnica não cobram.
No clique de atualização mensal, não retornar novamente o consolidado como
substituto se não houver dados mensais.

Comparações entre levantamentos mensais devem distinguir variação de preço do
mesmo produto/embalagem de entradas, ausências e exclusões por cobertura. Elas
não autorizam inferir evolução de vendas, nem separar estilos agrupados pela fonte.

**Why:** o responsável pediu explicitamente comparação de preços mensais com
identidade comercial, embalagem e proveniência validadas, mantendo a referência
consolidada fora da série.

**How to apply:** não transformar alterações na cesta observada em inflação de
preços ou crescimento de vendas. Exibir os produtos sem par comparável e a razão,
sem preencher lacunas por EAN ou por métricas do consolidado.

Uma edição curta como “Último preço” muda para a atualização mensal mais recente, preservando o produto, embalagem e demais filtros da pesquisa que estava em revisão.

Edições curtas de cor, quantidade, origem ou tamanho mantêm a competência já selecionada, inclusive antes da primeira pesquisa paga. Acrescentar “tipo branco” não autoriza trocar a fonte mensal pelo consolidado.

**Why:** o usuário aprovou corrigir a edição que permanecia no consolidado e deixava o modelo reinterpretar o produto e seus filtros. O consolidado continua sendo o padrão sem pedido de atualização.

**How to apply:** gere novo entendimento gratuito com nova identidade de confirmação antes de consultar ou cobrar. Exiba a competência disponível. Se o contrato daquela consulta autorizar fallback por ausência mensal, avise que o preço entregue é histórico; o clique de consulta mensal exclusiva continua sem substituição automática.

Em 2026-11-30, o responsável definiu Retail YTD (JAN–NOV) como a única fonte ativa em Brasil > Varejo, por enquanto. As bases mensal e consolidada ficam desativadas, inclusive para pedidos manuais.

**Why:** o responsável pediu que apenas a nova base apareça e seja consultada nessa área, sem sugestões que levem às fontes anteriores.

**How to apply:** mantenha consultas mensais e históricas bloqueadas sem consumir crédito até que o responsável peça explicitamente para reativá-las.
