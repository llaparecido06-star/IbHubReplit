---
name: Fila persistente da API
description: Regras de confiabilidade para jobs, notificações e e-mails processados pelo outbox PostgreSQL.
---

Trabalho assíncrono usa fila persistente com claim atômico, lease renovável, limite de tentativas, backoff e dead-letter. Quando uma gravação de domínio precisa obrigatoriamente gerar uma tarefa, ambas devem ocorrer na mesma transação SQL; fazer a gravação e depois enfileirar na aplicação deixa uma janela de perda.

**Why:** Reinícios e falhas entre a alteração principal e o enqueue perdiam e-mails e notificações. Chaves idempotentes evitam duplicar linhas, mas não tornam o efeito de um provedor externo exatamente único.

**How to apply:** Novos produtores definem uma chave estável derivada do evento, validam o payload no worker e propagam falhas transitórias. Brevo, Expo e Web Push operam em semântica at-least-once; uma queda após aceitação externa e antes do ACK local ainda pode repetir uma entrega.

O estado apresentado ao usuário precisa refletir falhas definitivas também na preparação do job, não apenas na chamada ao provedor.

**Why:** uma falha na consulta de preferências ou bloqueios pode esgotar as tentativas antes de chegar ao envio. Se apenas o envio atualiza o estado, a fila encerra o job, mas a interface continua mostrando “pendente”.

**How to apply:** inclua validação, consultas preparatórias e envio no tratamento de falhas; ao esgotar tentativas, atualize o estado de domínio sem rebaixar registros já aceitos ou ignorados.