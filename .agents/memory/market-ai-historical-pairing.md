---
name: Pareamento de históricos da IA de Mercado
description: Como evitar perda silenciosa de pares na análise de mensagens históricas.
---

Em auditorias do histórico, não ordene mensagens empatadas no tempo por UUID para reconstruir turnos: isso pode inverter pergunta e resposta. Confirme o pareamento por sessão e horário compartilhado e verifique as contagens de usuários e assistentes antes de calcular taxas.

**Why:** Uma ordenação por horário e UUID em um recorte histórico gerou órfãos falsos de ambos os papéis e perdeu pares existentes; o identificador não é uma chave de ordenação cronológica.

**How to apply:** Ao reauditar períodos diferentes, valide se a invariante de um usuário e um assistente por horário ainda vale. Não a pressuponha para mensagens futuras sem essa checagem; use um identificador explícito de turno quando estiver disponível.

Compare horários de pareamento dentro do PostgreSQL, sem convertê-los para `Date` em JavaScript e reenviá-los como filtro de igualdade.

**Why:** `TIMESTAMPTZ` preserva microssegundos, enquanto o parser padrão do `pg` converte para `Date`, com precisão de milissegundos. Uma pergunta e uma resposta com horário idêntico no banco podem parecer não pareadas após essa conversão.

**How to apply:** Use um JOIN ou subconsulta que compare os timestamps originais no banco. Se precisar transportar o horário, preserve-o como texto sem perda de precisão; para cobrar um histórico, valide também os IDs, a sessão e o conteúdo esperado.

Na triagem assistida por modelo, conferir o conjunto de identificadores devolvidos antes de declarar cobertura completa ou calcular uma taxa de qualidade.

**Why:** Um lote integral, enviado sem truncamento, pode retornar classificações para apenas parte das interações sem indicar erro. Além disso, uma classificação pode confundir falha de validação com cobrança indevida ou ignorar a prioridade de uma faixa numérica explícita sobre a letra de segmento.

**How to apply:** Separar cobertura estrutural de revisão semântica, conferir exemplos no histórico e no plano, e não calcular taxa geral de acerto com saídas parciais ou alertas ainda não adjudicados.

Separe o motivo de um alerta automático da falha real encontrada ao revisar a
conversa. Ausência literal de país na resposta não prova perda do filtro; por
outro lado, preservar o país não comprova que a dimensão ou o contexto estejam
corretos.

**Why:** A revisão encontrou rankings com país preservado no plano mas omitido
no título, enquanto um acompanhamento mantinha o país e perdia o recorte do
produto. Classificar ambos apenas pela presença da palavra do país confundiria
falsos alertas com erros reais.

**How to apply:** Vincule pergunta, resposta, plano e débito pelos identificadores
do turno, quando disponíveis. Avalie separadamente escopo executado,
apresentação, continuidade e cobrança; compare cada turno ao seu próprio plano,
nunca todos os turnos à última intenção da sessão. Confirmações e cancelamentos
não são respostas de pesquisa incompletas.