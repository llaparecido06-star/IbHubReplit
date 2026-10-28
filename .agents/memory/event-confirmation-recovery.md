---
name: Recuperação de confirmações de evento
description: Como evitar duplicação ao recuperar confirmações bloqueadas pela sincronização de contatos no Brevo.
---

Ao recuperar confirmação cujo job original morreu antes do envio por falha na
sincronização de contato, confira no provedor a ausência de evento para aquela
mensagem e assegure que o job não possa voltar a ser executado. Se o e-mail
transacional for aceito manualmente, registre a confirmação e **não reative
o job original**. Recupere a associação do contato à lista do evento e marque
a sincronização somente após verificá-la no provedor.

**Why:** o fluxo normal tenta sincronizar o contato antes de enviar; uma falha
externa pode esgotar a fila. Reativar o mesmo job depois de um envio manual
aceito repetiria a mensagem quando a sincronização voltar a funcionar.

**How to apply:** limite o trabalho às inscrições autorizadas; confirme o
estado atual da inscrição, do job e dos eventos do provedor antes de cada
ação. Diferencie aceitação transacional de entrega comprovada e mantenha
o registro original da falha para auditoria.

Confirmação transacional não deve depender da associação à lista de marketing.
Registre a aceitação da confirmação antes de tentar a sincronização do contato;
uma repetição de sincronização deve consultar esse registro e pular o envio.

**Why:** falhas recorrentes de criação de contatos no Brevo bloquearam novas
confirmações mesmo com o serviço transacional aceitando os e-mails.

**How to apply:** mantenha os dois estados separados. Durante a transição, não
reative jobs recuperados manualmente enquanto o servidor publicado ainda usar
o fluxo antigo. Chaves de idempotência do provedor não substituem o checkpoint
persistente e não garantem deduplicação ilimitada.

A associação de contatos a uma lista Brevo pode demorar a aparecer na leitura
imediatamente posterior. Confirme a associação antes de gravar o checkpoint;
uma leitura inicial negativa não autoriza repetir o e-mail.

**Why:** associações aceitas pelo provedor não apareceram no primeiro GET,
mas já estavam visíveis na conferência seguinte, sem outro pedido de inclusão.

**How to apply:** mantenha o envio de confirmação separado da associação à
lista. Faça uma nova leitura limitada antes de repetir uma mutação, preserve
os bloqueios do contato e nunca reabra o job de envio só por atraso de leitura.
