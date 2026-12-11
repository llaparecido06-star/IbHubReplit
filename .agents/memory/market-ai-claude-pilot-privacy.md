---
name: Privacidade do piloto Claude
description: Limite de compartilhamento de dados com a Anthropic durante o piloto de linguagem da IA de Mercado.
---

Para o piloto de linguagem da IA de Mercado, use somente casos sintéticos. Não envie perguntas reais de usuários nem respostas que contenham dados de consultas ao vivo para a API direta da Anthropic sem uma autorização explícita separada.

O usuário aprovou o estilo das respostas do piloto: manter a resposta determinística intacta e acrescentar uma análise curta, derivada somente dela.

**Why:** O usuário aprovou ampliar o piloto, mas recusou expressamente o uso de consultas reais; a avaliação deve permanecer sintética e não alterar respostas de produção.

**How to apply:** Mantenha o conjunto sintético como padrão. Antes de qualquer experimento com usuários ou dados reais, explique quais campos serão enviados à Anthropic, os custos e os limites de uso, e peça autorização novamente.
