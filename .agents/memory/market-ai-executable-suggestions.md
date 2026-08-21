---
name: IA de Mercado — sugestões executáveis
description: Regras para garantir que chips de sugestão só levem a consultas cobertas pela base e pelo recorte atual.
---

## Regra

Sugestões mostradas como ações no chat são parte da funcionalidade de consulta, não texto decorativo: elas devem usar apenas dimensões e métricas disponíveis na base ativa e preservar o recorte validado da conversa quando forem follow-ups. Perguntas de conhecimento enológico sem coluna ou métrica correspondente — como safra, características, degustação, aroma, terroir, harmonização, recomendação ou qualidade — nunca devem ser exibidas como sugestão.

**Why:** Um modelo pode produzir perguntas naturais e plausíveis que a base não contém. Ao transformá-las em botões, a interface promete uma resposta que o servidor depois precisa negar, o que quebra a confiança na IA de Mercado.

**How to apply:** Gere ou filtre sugestões no servidor antes de devolvê-las à interface. Para Brasil Importação, complete sugestões removidas com rankings de dimensões suportadas ainda não ocupadas no recorte, como produtor, rótulo, distribuidor ou tipo. Remova o bloco de sugestões original do texto persistido para que só os chips aprovados apareçam.