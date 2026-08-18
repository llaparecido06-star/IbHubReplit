# IA de Mercado — Documentação Completa (Comece por aqui)

Sistema de inteligência de mercado de vinhos do ibhub: chat com IA que responde perguntas sobre importação/exportação usando bases aduaneiras reais.

> Atualizado após a revisão do código (`marketAi.ts`, `marketAiBaseInfo.ts`, `marketAiRouter.ts`) e das migrations `v142`–`v146`.

## Arquitetura em 1 página

```
App mobile (ibhub) / Web
   │  POST /market-ai/chat  (JWT do usuário)
   ▼
API Server — artifacts/api-server
   ├─ creditUtils.ts ........ valida saldo e debita 1 crédito (pool ai_ia_credits)
   ├─ marketAiRouter.ts ..... resolve a base (TABLE_MAP), RPCs e coluna de período
   ├─ marketAiBaseInfo.ts ... perfil/cobertura de cada base + intro traduzida
   └─ marketAi.ts (~2.300 l.) pipeline principal:
        1. Monta o system prompt da base selecionada
           (buildSystemPrompt (Brasil) |
            buildDedicatedCountrySystemPrompt (EXP_*/IMP_*) |
            buildGlobalSystemPrompt)
        2. Chama o modelo via proxy Replit (AI_INTEGRATIONS_OPENAI_*)
        3. O modelo pede ferramentas (get_market_data, get_filtered_data,
           get_cross_dimension_data, get_time_series, …)
        4. Cada ferramenta vira uma RPC SECURITY DEFINER no Supabase
           (service_role only — o app nunca toca as tabelas)
        5. Resposta final gravada em market_ai_sessions/messages
   ▼
Supabase — tabelas analíticas SEM RLS, acessadas só via RPC/service_role:
   market_brasil_imports · EXP_* · IMP_* · market_global ·
   market_brasil_retail · wine_imports · bi_*
```

## Como a IA responde (pontos que sempre confundem)

- **Idioma:** a resposta padrão é **SEMPRE português do Brasil**. A IA só responde em outro idioma se a última pergunta do usuário estiver claramente escrita nele. Não existe mais "espanhol automático" para bases hispânicas. A **mensagem de boas-vindas (intro)** é traduzida para o idioma do app (pt-BR/es/en/fr/it) via proxy OpenAI, com cache de 24 h (`marketAiBaseInfo.ts`).
- **Nomes de países:** algumas bases guardam os nomes em inglês, outras em português. O servidor normaliza automaticamente (`normalizeGeoValue`) — o modelo sempre passa o nome em português. Ver `ia-de-mercado-bases.md`.
- **Créditos:** cobra 1 crédito **apenas quando entrega uma resposta válida processada** — não em toda mensagem. Ver `ia-de-mercado-consumo-de-creditos.md`.
- **Gate de admin:** enquanto o produto não é lançado, `MARKET_AI_ADMIN_ONLY = true` restringe o chat a admins.

## Mapa de leitura por perfil

**Sou novo no projeto (dev):**
1. Este README (arquitetura acima)
2. [ia-de-mercado-bases.md](ia-de-mercado-bases.md) — mapa comparativo das bases
3. [ia-de-mercado-logica-de-resposta.md](ia-de-mercado-logica-de-resposta.md) — prompts e regras de resposta
4. [bases/README.md](bases/README.md) — doc detalhado da base em que for mexer

**Vou mexer no banco / criar migration:**
1. [ia-de-mercado-migrations.md](ia-de-mercado-migrations.md) — processo, trilhas, regra do REVOKE/GRANT
2. [ia-de-mercado-supabase-tables.md](ia-de-mercado-supabase-tables.md) — schema real e casts
3. [ia-de-mercado-seguranca-rpcs.md](ia-de-mercado-seguranca-rpcs.md) — modelo de acesso

**Vou carregar dados de um mês novo:**
1. [ia-de-mercado-operacao-de-dados.md](ia-de-mercado-operacao-de-dados.md) — checklist de carga e validação

**Mexi em prompt/ferramenta/RPC:**
1. [ia-de-mercado-qa-regressao.md](ia-de-mercado-qa-regressao.md) — roteiro de perguntas canônicas

**"A IA respondeu errado" / quero métricas:**
1. [ia-de-mercado-observabilidade.md](ia-de-mercado-observabilidade.md) — diagnóstico, custos, queries

**Créditos e monetização:**
1. [ia-de-mercado-consumo-de-creditos.md](ia-de-mercado-consumo-de-creditos.md) — o que cada ação debita
2. [ia-de-mercado-pacotes-avulsos.md](ia-de-mercado-pacotes-avulsos.md) — compra (Stripe/RevenueCat)

**Admin:**
1. [ia-de-mercado-admin.md](ia-de-mercado-admin.md) — painel administrativo

## Índice completo

| Documento | Conteúdo |
|---|---|
| [bases/](bases/README.md) | 14 docs — particularidade de cada base (schema, casts, RPCs, regras, armadilhas) |
| [ia-de-mercado-bases.md](ia-de-mercado-bases.md) | Mapa comparativo de todas as bases + como adicionar uma nova |
| [ia-de-mercado-supabase-tables.md](ia-de-mercado-supabase-tables.md) | Schema real das tabelas + padrões de cast text→numeric |
| [ia-de-mercado-logica-de-resposta.md](ia-de-mercado-logica-de-resposta.md) | Prompts completos, regras e ajustes finos |
| [ia-de-mercado-consumo-de-creditos.md](ia-de-mercado-consumo-de-creditos.md) | Tabela oficial de gasto de créditos por ação |
| [ia-de-mercado-pacotes-avulsos.md](ia-de-mercado-pacotes-avulsos.md) | Pacotes avulsos de créditos (compra) |
| [ia-de-mercado-operacao-de-dados.md](ia-de-mercado-operacao-de-dados.md) | Ciclo de vida das cargas de dados |
| [ia-de-mercado-migrations.md](ia-de-mercado-migrations.md) | Migrations e deploy do banco |
| [ia-de-mercado-qa-regressao.md](ia-de-mercado-qa-regressao.md) | Roteiro de QA/regressão (~30 perguntas canônicas) |
| [ia-de-mercado-observabilidade.md](ia-de-mercado-observabilidade.md) | Diagnóstico, custos e métricas |
| [ia-de-mercado-seguranca-rpcs.md](ia-de-mercado-seguranca-rpcs.md) | Segurança: RPCs, RLS, modelo de acesso |
| [ia-de-mercado-admin.md](ia-de-mercado-admin.md) | Painel admin |

## Estado conhecido (na data desta escrita)

- Migrations `v142`–`v146` foram aplicadas **manualmente no SQL Editor do Supabase** (não há runner automático). Ver `ia-de-mercado-migrations.md`.
- `schema.sql` está desatualizado — a verdade são as migrations + o banco.
- Inconsistências de créditos catalogadas em [ia-de-mercado-consumo-de-creditos.md](ia-de-mercado-consumo-de-creditos.md) §4.
- O chat está sob gate de admin (`MARKET_AI_ADMIN_ONLY`) até o lançamento.
- Pendências de inspeção listadas no fim de cada documento operacional.
