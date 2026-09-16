---
name: IA de Mercado — períodos móveis
description: Regra para interpretar e preservar pedidos de qualquer quantidade de meses recentes.
---

Pedidos explícitos como “últimos 8 meses” devem ser executados como uma janela móvel ancorada no último mês realmente disponível na base, não no calendário atual. O prazo deve acompanhar follow-ups, e limites seguros devem impedir janelas excessivas.

**Why:** a base pode terminar antes do mês atual e a IA não pode inventar cobertura nem trocar silenciosamente o recorte solicitado.

**How to apply:** preserve a quantidade de meses in the validated intent and filter by a continuous year-month index, including windows that cross calendar years.

Mensagens curtas de período são continuações do último recorte validado. “Apenas
2026” substitui todo o período anterior pelo ano completo; “e 2026” troca apenas
o ano e mantém um mês ou intervalo mensal já ativo. Um mês isolado, como “apenas
maio”, mantém o ano anterior quando houver e restringe início e fim ao mesmo mês.

**Why:** Tratar toda menção curta de ano da mesma forma pode manter um mês que o
usuário quis remover ou apagar um intervalo mensal que ele quis comparar em
outro ano.

**How to apply:** interprete essas continuações no servidor antes do modelo,
preserve dimensões e filtros de negócio e limpe somente os campos temporais que
a nova frase realmente substitui.

Pedidos de “últimos N anos” são períodos anuais, não janelas móveis mensais. Eles precisam ser convertidos em ano inicial/final e persistidos antes de qualquer confirmação; caso contrário, o clique de confirmar perde o sinal temporal e pode executar o fluxo errado.