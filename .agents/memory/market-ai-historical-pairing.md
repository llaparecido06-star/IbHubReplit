---
name: Pareamento de históricos da IA de Mercado
description: Como evitar perda silenciosa de pares na análise de mensagens históricas.
---

Em auditorias do histórico, não ordene mensagens empatadas no tempo por UUID para reconstruir turnos: isso pode inverter pergunta e resposta. Confirme o pareamento por sessão e horário compartilhado e verifique as contagens de usuários e assistentes antes de calcular taxas.

**Why:** Uma ordenação por horário e UUID em um recorte histórico gerou órfãos falsos de ambos os papéis e perdeu pares existentes; o identificador não é uma chave de ordenação cronológica.

**How to apply:** Ao reauditar períodos diferentes, valide se a invariante de um usuário e um assistente por horário ainda vale. Não a pressuponha para mensagens futuras sem essa checagem; use um identificador explícito de turno quando estiver disponível.