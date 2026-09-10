---
name: Locks de jobs agendados
description: Regra de exclusão distribuída para crons executados dentro de múltiplas instâncias da API.
---

Jobs agendados que rodam na API devem adquirir uma lease atômica no banco antes de produzir efeitos, renovar enquanto executam e liberar somente se ainda forem proprietários. Uma instância sem lease deve encerrar sem executar o job.

**Why:** Cada réplica registra os mesmos crons; sem coordenação, e-mails, notificações, sincronizações e auditorias podem rodar em duplicidade.

**How to apply:** Novos crons entram obrigatoriamente no wrapper distribuído. Escolha uma duração menor que o intervalo do cron, mantenha heartbeat para jobs longos e preserve idempotência no efeito final sempre que possível.