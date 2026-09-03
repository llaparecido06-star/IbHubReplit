---
name: Auditoria de créditos por sessão da IA de Mercado
description: Regra para calcular e exibir o consumo de créditos de uma pesquisa específica.
---

O total de créditos gastos em uma sessão só pode ser calculado somando eventos de consumo explicitamente vinculados àquela sessão. Históricos sem vínculo devem aparecer como não rastreados, nunca como zero presumido nem como uma estimativa pela quantidade de mensagens.

**Why:** Nem toda mensagem consome crédito: esclarecimentos, falhas e respostas sem dados podem ser gratuitas. Associar por horário também é ambíguo quando o usuário tem sessões simultâneas.

**How to apply:** Todo consumo futuro da IA de Mercado deve registrar o identificador da sessão no log de uso. Consultas administrativas somam apenas os eventos vinculados e mantêm saldo restante e plano como dados atuais do usuário.