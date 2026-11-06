---
name: Escopo da calculadora tributária
description: Alcance nacional, plataformas e experiência resumida do simulador de importação.
---

A calculadora tributária de importação deve ficar no site e nos aplicativos iOS e Android, em Mercado > Visão Geral. O modelo escolhido é o custeio detalhado baseado na planilha, não o cálculo simplificado do briefing.

**Why:** o responsável confirmou o custeio detalhado e corrigiu explicitamente o alcance para site, iOS e Android em 06/11/2026, após conhecer as divergências entre a planilha e o briefing.

**How to apply:** manter equivalência dos cálculos e premissas nas três plataformas, com interfaces próprias para web e aplicativos nativos. Usar a planilha como referência de custeio, reconciliando as divergências em vez de reproduzi-las silenciosamente.

O custeio deve ser detalhado no motor, mas resumido na interface. A prioridade é comparar a operação atual com o cenário da reforma, mostrando impacto financeiro na importação e diferença no preço final.

**Why:** o responsável pediu explicitamente “detalhada, mas resumida”, enfatizando preço atual, mudanças, impacto financeiro e preço final, em vez de uma reprodução extensa da planilha.

**How to apply:** priorizar Hoje × Reforma, diferenças em reais e percentuais e distinção entre desembolso e custo após créditos. Manter despesas avançadas e memória técnica em áreas expansíveis; não confundir preço atual informado com preço simulado nem crédito recuperável com caixa imediato.

A entrada principal contém valor por unidade, quantidade da carga, frete, II, cotação do dólar no momento da negociação e ICMS informado pelo usuário. Frete e ICMS ficam visíveis no formulário principal, não apenas nos ajustes.

**Why:** o responsável exigiu frete no formulário inicial e definiu posteriormente ICMS manual porque a calculadora será nacional, não exclusiva de Santa Catarina.

**How to apply:** reservar os ajustes para seguro, despesas e outras premissas; benefícios como TTD são opcionais e nunca presumidos. Não substituir câmbio da negociação ou ICMS informado por valores automáticos nem confundir campo vazio com custo ou imposto zero.

ICMS ou tratamento fiscal necessário desconhecido deve deixar pendentes os resultados dependentes, sem assumir tributação cheia, isenção ou benefício. O preenchimento inicial não garante que todos os dados de uma projeção fiscal completa estejam presentes.

**Why:** o responsável solicitou prevenir ICMS cheio por engano e esclareceu que usuários de todo o Brasil preencherão seu próprio ICMS.

**How to apply:** manter pendências visíveis e distinguir alíquota nominal de carga efetiva e etapa da operação. Só exigir parâmetros de TTD de quem selecionar esse benefício, sem bloquear usuários nacionais por não possuírem TTD catarinense.

O cenário Hoje tem como referência metodológica a aba original “Custeio Santa Catarina”, com IPI, PIS, Cofins, ICMS e demais tributos/despesas aplicáveis, não as variantes da planilha que representam alterações de cenário. A calculadora tem alcance nacional.

**Why:** o responsável indicou essa aba como base da comparação, mas esclareceu que a ferramenta não será apenas para Santa Catarina.

**How to apply:** preservar a estrutura de custeio ao reconciliar fórmulas, sem transformar o nome da aba em UF presumida nem aplicar automaticamente alíquotas, créditos ou benefícios catarinenses a outras operações.

Na calculadora, pendências de preenchimento usam âmbar; vermelho fica reservado ao alerta de custo projetado acima do preço atual. O campo ICMS precisa de orientação visível coerente à modalidade e etapa do cálculo, não apenas de um percentual sem contexto.

**Why:** o responsável pediu distinção entre informações pendentes e alerta financeiro crítico, além de orientação para não confundir ICMS do desembaraço e da venda.

**How to apply:** manter os mesmos significados de cor no site e nos aplicativos, sempre com texto/ícone acessíveis. Não chamar uma alíquota nominal de carga efetiva nem sugerir a alíquota interestadual de venda como ICMS da importação.

Entradas numéricas devem aceitar os separadores suportados sem conversão ambígua ou parcial, preservando texto de edição e diferenciando vazio de zero.

**Why:** o responsável destacou a divergência entre teclados iOS/Android e o risco de NaN ou valores incorretos com vírgulas e pontos.

**How to apply:** compartilhar a política de parsing entre as plataformas, explicitar locale/milhar e levar somente valores válidos ao motor; não resolver agrupamentos com uma substituição cega de vírgulas nem alterar campos não relacionados.

Seguro e despesas devem iniciar com os exemplos da planilha, mantendo edição livre e identificação das premissas, em vez de todos zerados.

**Why:** o responsável pediu pré-preenchimento dessa seção para aproximar o custo simulado da operação de referência.

**How to apply:** preservar frete e ICMS manuais, não converter custos exemplificativos em tarifas universais nem duplicar despesas agrupadas. Separar estimativas vinculadas da opção de total contratado, sem apagar preços manuais ao alternar; taxas fixas não escalam por garrafa.

A comparação deve explicar o efeito dos créditos, sinalizar inconsistências e resumir caixa, custo após créditos e preço mantendo o mesmo critério comercial. Seguro e despesas podem acompanhar os componentes reais da operação, sem corrigir impostos por inferência.

**Why:** o responsável aprovou esses refinamentos após uma simulação em que créditos futuros recuperáveis e créditos atuais zerados faziam o preço aparentar redução. A aprovação não incluiu o cálculo de financiamento/juros ou uma validação tributária independente.

**How to apply:** não atribuir toda diferença aos impostos da reforma, não igualar recuperações automaticamente e não apresentar um cenário hipotético como economia garantida. Vincular seguro a FOB + frete, despesas em dólar ao câmbio e honorários às DIs declaradas, mantendo opção de valor contratado.

A revisão deve seguir o preenchimento, sem exigir voltar ao topo para dar o aceite e depois descer novamente aos resultados. Preserve o detalhamento e as salvaguardas, mas facilite confirmar e acessar o resumo.

**Why:** o responsável aprovou as melhorias de custos, créditos e alertas, mas relatou que o percurso de rolagem entre detalhes, aceite e resultado estava confuso.

**How to apply:** oferecer “Ajustar detalhes” antes do bloco de avisos e premissas, como solicitado pelo responsável; manter a confirmação ao final e acesso direto ao resumo, preservando valores e revisão fiscal.

Não reintroduzir o panorama educativo no topo da calculadora.

**Why:** após aprovar os cálculos e melhorar o fluxo, o responsável pediu retirar o bloco explicativo inteiro para simplificar a tela.

**How to apply:** ao expandir a calculadora, iniciar pelo formulário; manter hipóteses e ressalvas necessárias nos ajustes e detalhes do cálculo, sem voltar a criar um banner ou acordeões educativos acima dele.

O quadro de avisos deve mostrar somente as categorias ainda pendentes, sem repetir categorias preenchidas ou explicações de créditos e alíquotas.

**Why:** o responsável pediu remover também a explicação longa do quadro de premissas e deixar só o que precisa preencher.

**How to apply:** esconder o quadro quando não houver categorias pendentes; manter os campos e a validação fiscal, sem considerar ausências como zero.

A calculadora deve iniciar recolhida em um card chamativo, com abertura na própria página e preservação dos valores ao recolher e reabrir, no site e nos apps.

**Why:** o responsável aprovou esse formato para reduzir a poluição visual de Mercado sem esconder a existência da ferramenta.

**How to apply:** destacar “Simular minha importação” com a identidade do ibhub; não usar modal, apagar o formulário ao fechar ou reintroduzir o panorama educativo.
