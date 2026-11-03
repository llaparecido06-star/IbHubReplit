---
name: Contrato SQL real do chat
description: Por que o envio de mensagens precisa de validação transacional no Supabase externo, além de mocks.
---

Valide o contrato de persistência do chat no banco externo antes de disponibilizar a API que o exige. A presença de uma migração no repositório não comprova sua instalação.

**Why:** O envio pode abrir a conversa normalmente e falhar apenas na gravação quando a função transacional está ausente. Mesmo após instalá-la, tabelas legadas de silenciamento podem usar identificadores textuais incompatíveis com UUID. O PostgreSQL valida os operadores de todos os ramos da consulta: uma comparação inválida no trecho de grupos também impede mensagens diretas.

**How to apply:** Confira a função e seus grants efetivos, inspecione os tipos físicos de suas dependências e execute fixtures transacionais com rollback. Não use um INSERT simples como fallback para a função ausente: mensagem e fila de notificações devem confirmar juntas. Testes não podem deixar mensagens, jobs ou disparos para destinatários reais.
