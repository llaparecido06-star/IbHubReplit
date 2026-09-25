---
name: Preço médio não é volume
description: Distinção entre o denominador C9L de preço médio e uma solicitação de volume na IA de Mercado.
---

A expressão “preço médio US$/C9L” especifica uma unidade de preço; não solicita por si só o volume importado. Em segmentação de preço, a dimensão de saída é a faixa/segmento, enquanto a categoria de vinho é um filtro. Quando o pedido é “por valor importado”, ordene e calcule os percentuais por FOB; o preço médio é informação adicional do mesmo recorte.

**Why:** Um pedido de segmentação de VINHOS nos últimos 12 meses foi interpretado como total de volume porque a unidade US$/C9L continha a palavra C9L; a confirmação já exibiu o plano errado e a execução cobrou por uma resposta fora da pergunta.

**How to apply:** Nos detectores de métricas e nas confirmações, trate C9L como volume apenas quando aparecer fora de uma unidade de preço, ou quando o usuário pedir volume explicitamente. Para perguntas compostas, preserve dimensão, filtro, período e métrica antes de cobrar.