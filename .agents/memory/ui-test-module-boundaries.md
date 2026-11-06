---
name: Limites de módulos nos testes DOM
description: Por que o runner de componentes deve compartilhar o runtime React do aplicativo.
---

Testes DOM devem usar uma única identidade do runtime React e preservar seu
ambiente Node real, em vez de empacotar o próprio React dentro do runner.

**Why:** wrappers de módulos de um bundle podem ocultar recursos de CommonJS que
o agendador de testes do React usa para reconhecer Node. O fallback passa a usar
canais de mensagens com handles abertos e o processo não termina, mesmo quando
as interações passaram. Isso parece um travamento da interface, mas é isolamento
incorreto do runner. Além disso, a resolução ESM não respeita o mecanismo de
busca adicional de módulos de CommonJS.

**How to apply:** ao montar um novo harness, compartilhar React/ReactDOM com o
pacote consumidor e resolver os módulos opcionais no contexto desse pacote.
Investigar identidade, resolução e handles antes de atribuir um timeout do runner
ao componente ou forçar sua saída, o que poderia esconder falhas.
