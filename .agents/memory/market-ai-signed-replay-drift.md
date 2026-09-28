---
name: Corpus histórico assinado versus replay atual
description: Limite do adaptador de replay na validação de perguntas históricas da IA de Mercado.
---

Não interprete a comparação de um corpus assinado de perguntas históricas com um adaptador puro atual como taxa de acerto em produção. Preserve as expectativas assinadas; mantenha as divergências conhecidas visíveis e detecte alterações nelas, sem reescrever o ouro para acompanhar o código.

**Why:** O adaptador puro não reconstrói contexto, resultados das fontes, resposta real nem recibos. Uma divergência pode ser mudança de contrato ou perda de informação no replay, não defeito verificado da IA; fazer o teste passar trocando expectativas destruiria a evidência independente.

**How to apply:** Use um teste de proveniência e um inventário de deriva para o corpus antigo. Para afirmar regressão de comportamento, crie casos revisados do contrato atual com contexto e dependências controladas, mantendo testes de cobrança e idempotência separados.