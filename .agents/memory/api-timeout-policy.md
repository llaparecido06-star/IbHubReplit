---
name: Política de timeouts da API
description: Critérios para escolher e aplicar prazos em Supabase, provedores externos, jobs e uploads.
---

Toda chamada externa da API deve ter prazo explícito e cancelamento real do transporte. Operações rápidas usam poucos segundos; CRUD comum usa prazo curto; escrita tem margem maior; IA, análises e jobs usam orçamento longo; uploads mantêm orçamento próprio muito maior. Um único timeout global não serve para todas as operações.

**Why:** Chamadas sem prazo podem ocupar recursos indefinidamente, mas um prazo curto aplicado indiscriminadamente interrompe análises, jobs e uploads legítimos.

**How to apply:** Ao adicionar um cliente ou provedor, escolha uma classe de prazo existente e componha o sinal do chamador com o deadline. Não envolva apenas a Promise em `race`, pois isso deixa a requisição de rede em execução.