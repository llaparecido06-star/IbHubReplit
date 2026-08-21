---
name: Totais absolutos da IA de Mercado
description: Regra de integridade para valores e volumes absolutos em séries e comparações de mercado.
---

Totais absolutos de valor e volume devem vir de soma direta dos campos financeiros e de volume dos registros-fonte, com o mesmo recorte do ranking. Nunca reconstruir um total por preço médio × volume, share ou ranking limitado.

**Why:** preços médios e linhas agregadas podem estar arredondados ou truncados; a reconstrução produz números aparentemente exatos, mas financeiramente incorretos.

**How to apply:** ao adicionar uma base financeira, inclua-a na agregação de totais com filtros de período, mês, produtos, direção e faixa de preço idênticos à consulta apresentada. Se a agregação não estiver disponível, responda que o total absoluto não está disponível em vez de estimá-lo.