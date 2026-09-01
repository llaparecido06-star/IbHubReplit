---
name: IA de Mercado — períodos móveis
description: Regra para interpretar e preservar pedidos de qualquer quantidade de meses recentes.
---

Pedidos explícitos como “últimos 8 meses” devem ser executados como uma janela móvel ancorada no último mês realmente disponível na base, não no calendário atual. O prazo deve acompanhar follow-ups, e limites seguros devem impedir janelas excessivas.

**Why:** a base pode terminar antes do mês atual e a IA não pode inventar cobertura nem trocar silenciosamente o recorte solicitado.

**How to apply:** preserve a quantidade de meses in the validated intent and filter by a continuous year-month index, including windows that cross calendar years.