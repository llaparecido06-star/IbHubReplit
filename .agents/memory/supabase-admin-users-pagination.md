---
name: Listagem administrativa de usuários
description: Limite operacional observado ao listar usuários pelo Supabase Auth Admin.
---

Busque grandes listas do Supabase Auth Admin em páginas de até 200 usuários e combine os resultados no servidor.

**Why:** Uma chamada única com `perPage: 1000` falhou como erro de transporte (`TypeError: fetch failed`), enquanto consultas paginadas menores são estáveis.

**How to apply:** Em CRM, exportações ou rotinas que precisam percorrer a base de autenticação, use `page` + `perPage` e interrompa ao receber uma página incompleta.