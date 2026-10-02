---
name: E-mails manuais do CRM
description: Escopo aprovado, revisão de público, descadastro próprio e recuperação segura de envios pelo CRM.
---

O envio pelo CRM deve atender contatos individuais e grupos completos definidos pela busca e pelos filtros. Não limite o grupo aos registros exibidos na tela. Preparar ou revisar uma mensagem não pode dispará-la: o envio exige confirmação explícita do público e do conteúdo.

**Why:** o usuário escolheu “Individual e grupos por filtros”; a lista visual é limitada e não representa necessariamente o grupo completo.

**How to apply:** resolva o público no servidor, congele destinatários e conteúdo na prévia e vincule a autorização à pessoa que a criou. Filtros, contagem de confirmação e execução precisam representar o mesmo público.

O descadastro de mensagens do CRM é independente do cancelamento do resumo semanal. Respeite também bloqueios de recebimento no Brevo, inclusive quando forem alterados entre a revisão e o processamento.

**Why:** o cancelamento do resumo semanal tem finalidade específica; reutilizá-lo para comunicações manuais alteraria silenciosamente as preferências do destinatário.

**How to apply:** mantenha a finalidade de cada preferência explícita e revalide supressões imediatamente antes do envio.

Uma falha de comunicação após a confirmação não prova que o disparo falhou. Recupere a mesma solicitação, inclusive após recarregar a página, em vez de criar outra. Aceitação pelo provedor não significa entrega na caixa de entrada.

**Why:** repetir um disparo novo após um timeout pode duplicar mensagens para todo o grupo. O efeito externo do provedor e o ACK local não compartilham uma transação.

**How to apply:** faça o enqueue persistente e idempotente; só permita recomeçar após prova do servidor de que nenhuma campanha foi criada. Preserve a distinção entre fila, aceitação pelo provedor, falha e destinatário ignorado.