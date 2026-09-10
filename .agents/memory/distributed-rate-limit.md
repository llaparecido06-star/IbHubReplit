---
name: Rate limit distribuído
description: Política de contadores compartilhados e proteção degradada quando o PostgreSQL está indisponível.
---

Os limites globais, sensíveis, de upload e de push usam contadores atômicos compartilhados no PostgreSQL. Cada categoria deve ter namespace próprio.

**Why:** Contadores somente em memória multiplicam a cota pelo número de instâncias. Porém, fazer o banco participar do hot path também pode amplificar uma indisponibilidade.

**How to apply:** Todo store distribuído mantém fallback restritivo em memória. Ao falhar, abre o circuito por 10 segundos; depois, somente uma requisição testa a recuperação enquanto as demais continuam no fallback. A limpeza de buckets é persistente, diária e limitada por execução. Testes de carga devem medir o custo adicional das RPCs.