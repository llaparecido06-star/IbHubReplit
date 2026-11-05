---
name: Android somente para consumo
description: Decisão comercial para compras no Android, preservando web, iOS e benefícios existentes.
---

O responsável escolheu **Android apenas para consumo** em 05/11/2026.
O aplicativo Android não deve oferecer contratação de planos, pacotes de
créditos, checkout externo nem encaminhamento para novas compras. Web e iOS
mantêm seus fluxos próprios.

**Why:** Diante das alternativas de Google Play Billing pelo RevenueCat ou
aplicativo somente para consumo, o usuário escolheu explicitamente consumo.
Não tratar ausência de configuração da loja como autorização para usar Stripe
ou Test Store no Android.

**How to apply:** Preserve benefícios verificados pelo servidor e assinaturas
existentes. A regra vale também para entradas por deep link e telas antigas.
Qualquer retomada de vendas Android exige nova decisão explícita; não habilite
automaticamente quando aparecerem credenciais ou produtos Google Play.
