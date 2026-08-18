# IA de Mercado — Documento para o Admin

> O que foi construído, como funciona por dentro e o que o admin pode fazer.
> Revisado contra o código atual (`marketAi.ts`, `marketAiBaseInfo.ts`, `marketAiRouter.ts`) e as migrations `v142`–`v146`.

---

## O que é a IA de Mercado

É um assistente de inteligência de mercado de vinhos integrado ao ibhub. O usuário seleciona um país, uma direção (importação ou exportação) e um produto; a IA recebe os dados reais de comércio internacional daquele mercado como contexto e responde perguntas em linguagem natural — sem inventar números, sem citar dados que não estão no contexto.

O acesso é controlado por **créditos IA**. Cada resposta útil (que consultou dados reais e foi entregue com sucesso) consome 1 crédito. Respostas que não entregam dado processado (saudações, perguntas sobre o sistema, erros internos, mensagens bloqueadas) **não** consomem.

> **Gate de lançamento:** enquanto o produto não é lançado ao público, o chat está protegido por `MARKET_AI_ADMIN_ONLY = true` em `marketAi.ts`. Apenas usuários admin conseguem usar `POST /market-ai/chat`. Remover o gate faz parte do checklist de lançamento.

---

## Idioma das respostas

- **Padrão: SEMPRE português do Brasil.** A IA só responde em outro idioma se a **última pergunta** do usuário estiver claramente escrita nesse idioma (inglês, espanhol, francês etc.). Se o usuário voltar ao português, a IA volta imediatamente. **Não existe mais** o comportamento antigo de "espanhol automático para bases hispânicas".
- A **mensagem de boas-vindas (intro)** exibida ao abrir uma base é escrita em português e traduzida para o idioma do app (pt-BR/es/en/fr/it) via proxy OpenAI, com cache em memória de 24 h (`translateIntro` em `marketAiBaseInfo.ts`). Idioma fora dessa lista mantém o português.

---

## As Bases de Consulta

| Modo | O que analisa | Tabela |
|---|---|---|
| **Brasil Importação** | O que o Brasil importa — marcas, países, canais, segmentos, tendências | `market_brasil_imports` |
| **Brasil Exportação** | O que o Brasil exporta — destinos, portos, estados, tipos | `EXP_BRASIL` |
| **País Dedicado** | Mercado específico: Argentina, Chile, Uruguai, Colômbia, Equador, México, Panamá, Peru, Rep. Dominicana | `EXP_ARGENTINA`, `IMP_COLOMBIA`, … (10 tabelas) |
| **Global** | Visão macro multi-país do comércio mundial | `market_global` |
| **Preço Retail** | Tabela de vinhos com preço no varejo do Brasil | `market_brasil_retail` |
| **Catálogo Multi-país** | Marcas/importadores/exportadores por país (sem valores nem período) | `wine_imports` |

Além disso existe o modo **Ideal 360°** (base de conhecimento da Ideal.BI), que usa embeddings semânticos em vez de dados de comércio.

> **Global × Catálogo — não confundir:** `market_global` é a base **macro multi-país** (fluxos de importação/exportação com FOB e CX9L, com cobertura temporal). `wine_imports` é um **catálogo multi-país sem cobertura temporal e sem valores financeiros** — não tem `get_last_period`.

---

## Créditos — Como Funcionam

### Dois pools

O sistema tem **dois pools distintos**:

- **Pool comum (`ai_ia_credits`):** alimenta a IA de Mercado (chat) e os reveals de BI comuns.
- **Pool especial / reveal (`bi_reveal_credits`):** cobre os reveals de preço de varejo ("Ver dados").

Detalhes e a tabela oficial de gasto estão em [ia-de-mercado-consumo-de-creditos.md](ia-de-mercado-consumo-de-creditos.md).

### Alocação por plano

Cada plano de assinatura tem um campo `ia_credits` (pool comum). Quando o plano muda:
- Upgrade: recebe a diferença imediatamente.
- Downgrade: créditos são recalculados, respeitando o saldo atual.

### Renovação

- Plano **Free**: renova no ciclo mensal.
- Planos **pagos**: renova na data de aniversário da assinatura.
- Créditos mensais **não acumulam** entre períodos; excedente **avulso** (pacotes) sobrevive ao reset enquanto `one_time_credits_expires_at` (1 ano) for válido.

### Consumo

1 crédito **por resposta válida entregue com sucesso**. A cobrança ocorre **depois** que a resposta é gerada e passa por todas as guardas. Se a IA não encontrou dados, se a resposta foi bloqueada (números absolutos), se foi saudação/pergunta geral, ou se houve erro interno, o crédito **não** é cobrado.

---

## O Que Foi Construído — Migrations recentes

As migrations relevantes da fase atual (todas aplicadas manualmente no SQL Editor):

| Migration | Conteúdo |
|---|---|
| `v142_ia_credit_packages.sql` | Seed dos 5 pacotes avulsos (`ia_20`…`ia_200`) + trigger de referral (+5 créditos IA ao indicador) |
| `v143_ia_credit_packs_alignment.sql` | RPCs atômicos de créditos (`consume_ia_credit`, `grant_one_time_ia_credits`) + colunas de rastreio (expiração 1 ano, `credit_purchase_log`) |
| `v144_market_ai_global_rpcs.sql` | RPCs globais (`market_global_pareto/filtered/time_series`) + `_mg_mes`/`_mg_num` + timeouts das RPCs pesadas do Brasil |
| `v145_filtered_rpcs_numeric_fix.sql` | RPCs `market_ai_filtered_*` dedicadas (até 6 filtros) + cast tolerante `_mkt_num` + decodificador de mês `_mkt_mes` |
| `v146_mg_num_multidot_fix.sql` | Blindagem da base global: `_mg_num` (múltiplos pontos) + `_mg_int` (ano tolerante) + `market_global_anos` + `market_global_last_period` (exigiu `DROP` da versão antiga) |

> **Pacotes avulsos** (`credit_packages`):
>
> | Código | Créditos | Preço |
> |---|---|---|
> | `ia_20` | 20 | R$ 100 |
> | `ia_30` | 30 | R$ 150 |
> | `ia_50` | 50 | R$ 250 |
> | `ia_100` | 100 | R$ 500 |
> | `ia_200` | 200 | R$ 800 |
>
> Créditos avulsos expiram em **1 ano**. Cada indicação bem-sucedida concede **5 créditos**.

Detalhes de deploy e a regra obrigatória do REVOKE/GRANT em [ia-de-mercado-migrations.md](ia-de-mercado-migrations.md).

---

## Rotas de Admin na API

Todas exigem `requireAdmin` (usuário com `is_admin = true` ou `master_admin`).

### Créditos de um usuário específico

| Método | Rota | O que faz |
|---|---|---|
| `GET` | `/admin/users/:id/credits` | Ver saldo atual de créditos do usuário |
| `POST` | `/admin/users/:id/credits` | Adicionar ou subtrair créditos manualmente |
| `GET` | `/admin/users/:id/ia-credits` | Ver saldo IA de Mercado separado |
| `POST` | `/admin/users/:id/ia-credits` | Ajustar créditos IA de um usuário |

### Visão geral dos créditos

| Método | Rota | O que faz |
|---|---|---|
| `GET` | `/admin/ia-credits/overview` | Total de usuários ativos, distribuição de saldo, lista de pacotes |
| `GET` | `/admin/credits/daily?days=30` | Uso diário de créditos (últimos N dias) |
| `GET` | `/admin/credits/top-users?days=30&limit=20` | Usuários que mais consumiram créditos |

### Pacotes de crédito

| Método | Rota | O que faz |
|---|---|---|
| `POST` | `/admin/ia-credits/packages` | Criar novo pacote de créditos |
| `PATCH` | `/admin/ia-credits/packages/:id` | Editar pacote (preço, quantidade, label, ativo/inativo) |

---

## Painel Admin — Interface Web

### `AdminCreditsMercado` (`/admin/credits-mercado`)

- Visão geral: total de usuários com créditos, distribuição de saldos
- Consumo diário em gráfico
- Top usuários por consumo
- Gestão de pacotes avulsos (criar, editar, ativar/desativar)
- Ajuste manual de créditos por usuário

### `AdminPlanBuilder` (`/admin/planos`)

- Campo `ia_credits` por plano: define a cota mensal do pool comum
- Texto informativo para o usuário

---

## Buscas Sem Dados — `market_ai_missed_searches`

Quando uma consulta não retorna dados, o sistema registra automaticamente a combinação buscada (produto, país, direção, período, `user_id` nullable). Serve para priorizar novas bases.

Consulta sugerida:
```sql
SELECT pais, direcao, produto, COUNT(*) AS tentativas
FROM market_ai_missed_searches
WHERE created_at > now() - interval '30 days'
GROUP BY pais, direcao, produto
ORDER BY tentativas DESC
LIMIT 20;
```

---

## Como Adicionar uma Nova Base de Dados

Quando chegar uma nova tabela (ex: `IMP_VENEZUELA`):

1. **Fazer upload da tabela** no Supabase (CSV import ou SQL).
2. **Criar as funções SQL** em um novo `vNNN_<nome>.sql`:
   - `market_ai_pareto_imp_venezuela`
   - `market_ai_distinct_tipos_imp_venezuela`
   - `market_ai_aggregates_imp_venezuela`
   - `market_ai_filtered_imp_venezuela` (usar `_mkt_num`/`_mkt_mes`)
   - **Sempre** incluir `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE ... TO service_role` após cada `CREATE OR REPLACE FUNCTION`.
3. **Registrar em `marketAiRouter.ts`**: `TABLE_MAP`, `PRODUCT_COLUMN`, `PERIOD_COLUMN`, `PARETO_COLUMNS`, `PARETO_RPC`, `DISTINCT_TIPOS_RPC`, `DEDICATED_FILTERED_RPC`.
4. **Registrar em `marketAi.ts`**: `AGGREGATES_RPC` e o idioma geográfico da base (`TABLE_GEO_LANG`) se ela guardar países em inglês.
5. **Registrar o perfil** em `marketAiBaseInfo.ts` (`BASE_PROFILE` + `COVERAGE_CFG`).
6. **Aplicar o migration** no Supabase SQL Editor e **reiniciar o API server**.

---

## Segurança e Acesso

| Camada | Regra |
|---|---|
| Autenticação | Todas as rotas `/market-ai/*` exigem usuário autenticado |
| Gate de lançamento | `MARKET_AI_ADMIN_ONLY` restringe o chat a admins até o lançamento |
| Créditos | Sem créditos = HTTP 402 (mensagem não é processada) |
| Dados brutos | Nunca acessíveis direto pelo cliente — sempre via API server com `service_role` |
| Sessões | Cada usuário só acessa as próprias sessões; `loadHistory` valida `market_ai_sessions.user_id` antes de carregar o histórico |
| RPCs SQL | `SECURITY DEFINER` + `REVOKE FROM PUBLIC` + `GRANT TO service_role` |
| Números absolutos | Filtro regex no servidor bloqueia respostas com valores de mercado absolutos antes de chegarem ao cliente |
| Admin routes | `requireAdmin` — `is_admin = true` ou `master_admin` |

Detalhes em [ia-de-mercado-seguranca-rpcs.md](ia-de-mercado-seguranca-rpcs.md).

---

## Estrutura de Arquivos

```
artifacts/
├── api-server/src/
│   ├── routes/
│   │   ├── marketAi.ts          ← prompts, tools, chat, sessões, guardas
│   │   ├── stripe.ts            ← checkout + webhook de pacotes (rollback em falha de grant)
│   │   ├── revenuecat.ts        ← grant-credits (iOS), valida non_subscriptions
│   │   └── admin.ts             ← rotas admin: créditos, pacotes, usuários
│   └── lib/
│       ├── marketAiRouter.ts    ← TABLE_MAP, RPCs, colunas por tabela
│       ├── marketAiBaseInfo.ts  ← BASE_PROFILE, cobertura, intro traduzida
│       └── creditUtils.ts       ← pool de créditos: create, consume, add, adjust
└── ibhub/supabase/
    ├── v142_ia_credit_packages.sql
    ├── v143_ia_credit_packs_alignment.sql
    ├── v144_market_ai_global_rpcs.sql
    ├── v145_filtered_rpcs_numeric_fix.sql
    └── v146_mg_num_multidot_fix.sql
```
