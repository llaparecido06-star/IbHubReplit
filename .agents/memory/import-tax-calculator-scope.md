---
name: Escopo da calculadora tributária
description: Plataformas e profundidade do simulador de importação e TTD do ibhub.
---

A calculadora tributária de importação deve ficar no site e nos aplicativos iOS e Android, em Mercado > Visão Geral. O modelo escolhido é o custeio detalhado baseado na planilha, não o cálculo simplificado do briefing.

**Why:** o responsável confirmou o custeio detalhado e corrigiu explicitamente o alcance para site, iOS e Android em 06/11/2026, após conhecer as divergências entre a planilha e o briefing.

**How to apply:** manter equivalência dos cálculos e premissas nas três plataformas, com interfaces próprias para web e aplicativos nativos. Usar a planilha como referência de custeio, reconciliando as divergências em vez de reproduzi-las silenciosamente.

O custeio deve ser detalhado no motor, mas resumido na interface. A prioridade é comparar a operação atual com o cenário da reforma, mostrando impacto financeiro na importação e diferença no preço final.

**Why:** o responsável pediu explicitamente “detalhada, mas resumida”, enfatizando preço atual, mudanças, impacto financeiro e preço final, em vez de uma reprodução extensa da planilha.

**How to apply:** priorizar Hoje × Reforma, diferenças em reais e percentuais e distinção entre desembolso e custo após créditos. Manter despesas avançadas e memória técnica em áreas expansíveis; não confundir preço atual informado com preço simulado nem crédito recuperável com caixa imediato.

A entrada inicial deve conter cinco campos: valor por unidade, quantidade da carga, frete, II e cotação do dólar no momento da negociação. Frete é preenchido pelo usuário e fica no formulário principal, não nos ajustes.

**Why:** o responsável corrigiu explicitamente a proposta de recolher frete com as despesas e definiu esses cinco dados como início do cálculo.

**How to apply:** reservar os ajustes para seguro, despesas, parâmetros do TTD e outras premissas; não substituir a cotação da negociação automaticamente por outra cotação nem confundir campo vazio com custo ou imposto zero.

Tratamento de ICMS/TTD desconhecido deve deixar pendentes os resultados que dele dependem, sem assumir tributação cheia nem benefício. Os cinco campos iniciais continuam sendo a entrada simples, não garantia de projeção fiscal completa.

**Why:** o responsável solicitou avaliar a prevenção de ICMS cheio por engano quando o usuário não conhece o TTD; essa proteção deve coexistir com a experiência inicial de cinco campos.

**How to apply:** distinguir desconhecimento de declaração expressa de ausência de TTD e exigir os parâmetros fiscais necessários para concluir o cenário. Manter a pendência visível mesmo quando os ajustes estiverem recolhidos.

O cenário Hoje tem como referência a aba original “Custeio Santa Catarina”, com IPI, PIS, Cofins, ICMS e demais tributos/despesas aplicáveis, não as variantes da planilha que representam alterações de cenário.

**Why:** o responsável indicou explicitamente essa aba e os tributos do regime atual como base da comparação.

**How to apply:** preservar a estrutura de custeio e créditos dessa referência ao reconciliar as fórmulas, sem universalizar alíquotas ou benefícios do exemplo para outras operações.
