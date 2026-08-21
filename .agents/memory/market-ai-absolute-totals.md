---
name: Totais absolutos da IA de Mercado
description: Regra de integridade para valores e volumes absolutos em séries e comparações de mercado.
---

Totais absolutos de valor e volume devem vir de soma direta dos campos financeiros e de volume dos registros-fonte, com o mesmo recorte do ranking. Nunca reconstruir um total por preço médio × volume, share ou ranking limitado.

**Why:** preços médios e linhas agregadas podem estar arredondados ou truncados; a reconstrução produz números aparentemente exatos, mas financeiramente incorretos.

**How to apply:** ao adicionar uma base financeira, inclua-a na agregação de totais com filtros de período, mês, produtos, direção e faixa de preço idênticos à consulta apresentada. Se a agregação não estiver disponível, responda que o total absoluto não está disponível em vez de estimá-lo.

Totais e crescimento calculados a partir deles só podem ser consultados para dimensões de mercado autorizadas; empresa, marca, rótulo, produtor e distribuidor permanecem confidenciais e precisam ser bloqueados antes da consulta.

**Why:** filtrar o texto final não é suficiente: dados confidenciais enviados como resultado de ferramenta já ficam disponíveis para o modelo.

**How to apply:** aplique a autorização da dimensão no servidor antes de chamar qualquer agregação, inclusive atalhos que somam linhas diretamente, e preserve o mesmo recorte de período, meses e preço.