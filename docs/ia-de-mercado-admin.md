# IA de Mercado — Documento para o Admin

> O que foi construído, como funciona por dentro e o que o admin pode fazer.  
> Atualizado: agosto 2026.

---

## O que é a IA de Mercado

É um assistente de inteligência de mercado de vinhos integrado ao ibhub. O usuário seleciona um país, uma direção (importação ou exportação) e um produto; a IA recebe os dados reais de comércio internacional daquele mercado como contexto e responde perguntas em linguagem natural — sem inventar números, sem citar dados que não estão no contexto.

O acesso é controlado por **créditos IA**. Cada resposta útil (que consultou dados reais) consome 1 crédito. Respostas informativas que não consultaram dados (saudações, perguntas sobre o sistema) não consomem.

---

## As 5 Bases de Consulta

| Modo | O que analisa | Tabela |
|---|---|---|
| **Brasil Importação** | O que o Brasil importa — marcas, países, canais, segmentos, tendências | `market_brasil_imports` |
| **Brasil Exportação** | O que o Brasil exporta — destinos, portos, estados, tipos | `EXP_BRASIL` |
| **País Dedicado** | Mercado específico: Argentina, Chile, Uruguai, Colômbia, Equador, México, Panamá, Peru, Rep. Dominicana | `EXP_ARGENTINA`, `IMP_COLOMBIA`, … (10 tabelas) |
| **Global** | Visão macro de um país no comércio mundial | `market_global` |
| **Preço Retail** | Tabela de vinhos com preço no varejo | `market_brasil_retail` |

Além disso existe o modo **Ideal 360°** (base de conhecimento da Ideal.BI), que usa embeddings semânticos em vez de dados de comércio.

---

## O Que Foi Construído — Cronologia por Migration

### Infraestrutura base (`v89`, `v90`, `v104`)

- Tabela `ai_ia_credits` — pool de créditos por usuário (padrão: 5 créditos/mês)
- Tabela `market_ai_sessions` — salva as sessões de chat (filtros selecionados, título gerado automaticamente)
- Tabela `market_ai_messages` — salva cada mensagem de cada sessão (`role: user | assistant`)
- Tabela `market_ai_missed_searches` — registra automaticamente buscas sem dados (admin-only, para priorizar novas bases)

### Funções SQL — Brasil (`v92` a `v117`)

- `market_brasil_imports_pareto` — ranking multi-eixo em 13 dimensões (marca, importador, país de origem, canal, tipo, segmento, uva, região, sub-região, continente, tipo de espumante, formato de garrafa, rótulo)
- `market_brasil_imports_avg_price` — preço médio FOB/C9L por entidade e por dimensão
- `market_brasil_imports_aggregates` — total de players + preço médio global por dimensão
- `market_brasil_imports_filtered` — query combinada para o chat com filtros opcionais
- `market_brasil_imports_series` — série histórica mensal por entidade
- `market_brasil_imports_trending` — marcas em aceleração ou queda
- `market_brasil_imports_opportunities` — combinações de produto + origem com baixa presença
- `market_brasil_imports_cross` — cruzamento de duas dimensões (ex: top marcas por canal)
- `market_brasil_imports_entity_rank` — rank de uma marca específica com busca fuzzy
- `market_brasil_imports_seasonality` — padrão sazonal por mês

### Funções SQL — Global (`v118` a `v122`)

- `market_global_pareto`, `market_global_entity_rank`, `market_global_filtered` — mesma interface que Brasil
- `market_global_world_ranking`, `market_global_world_time_series` — ranking e série histórica do comércio mundial
- `market_global_last_period` — resumo do último período disponível

### Pacotes de crédito (`v142`, `v143`)

Criação dos pacotes avulsos de créditos IA compráveis na loja:

| Código | Créditos | Preço |
|---|---|---|
| `ia_20` | 20 créditos | R$ 100 |
| `ia_30` | 30 créditos | R$ 150 |
| `ia_50` | 50 créditos | R$ 250 |
| `ia_100` | 100 créditos | R$ 500 |
| `ia_200` | 200 créditos | R$ 800 |

- Créditos avulsos expiram em **1 ano** após a compra.
- Cada indicação bem-sucedida concede **5 créditos** ao indicador.

### Funções SQL — Países Dedicados (`v146`, `v152`, `v162`)

Para cada uma das 10 tabelas dedicadas (EXP/IMP):

- **`v146`** — RPCs de query filtrada (`market_ai_filtered_*`)
- **`v152`** — RPCs de Pareto multi-eixo (`market_ai_pareto_*`)
- **`v162`** — RPCs de aggregates com preço médio (`market_ai_aggregates_*`)

Cada tabela tem: Pareto + Aggregates + Filtered + Distinct Tipos = **40 funções SQL no total** para países dedicados.

### Correções aplicadas (sessões mais recentes)

| Correção | O que foi feito |
|---|---|
| **Idioma espanhol** | Bases hispânicas (Argentina, Chile, etc.) recebem prompt em espanhol automaticamente |
| **Preço retail correto** | `computeRetailPrice` agora usa `IMP 24 MESES / GARRAFAS` (custo real pago pelo varejista) em vez do campo `PRECO RETAIL` (preço de tabela) |
| **Preço médio no contexto** | Cabeçalho de cada dimensão das bases dedicadas agora inclui `Preço médio: USD X.XX/C9L` via RPCs de aggregates |
| **Regras de exibição de preço** | A IA só cita preço quando o usuário perguntar explicitamente sobre preço — nunca em respostas de volume ou ranking |
| **Parâmetro `p_ano_corte`** | `market_brasil_imports` usa `p_ano_corte` como nome do parâmetro de ano inicial (não `p_ano_inicio`); filtros corrigidos em `buildParetoContext`, `get_market_data` e `get_filtered_data` |
| **Filtros `p_filter1_dim/val`** | `market_brasil_imports_filtered` usa `p_filter1_dim`/`p_filter1_val` (não `p_filter_dim_1`); corrigido no dispatcher `get_filtered_data` |

---

## Créditos — Como Funcionam

### Pools de crédito

O sistema tem **um único pool unificado** (`ai_ia_credits`) que alimenta três features:
- IA de Mercado (chat)
- Busca IA
- Revelações BI (dados de importador/exportador)

### Alocação por plano

Cada plano de assinatura tem um campo `ia_credits` que define quantos créditos o usuário recebe por período. Quando o plano muda:
- Upgrade: recebe a diferença imediatamente (ex: plano Free→Premium adiciona os créditos extras)
- Downgrade: créditos são recalculados, respeitando o saldo atual

### Renovação

- Plano **Free**: renova no 1º dia de cada mês
- Planos **pagos**: renova na data de aniversário da assinatura (billing date)
- Créditos **não acumulam** entre períodos

### Consumo

1 crédito por resposta que consultou dados reais. A cobrança ocorre **após** a resposta ser gerada com sucesso. Se a IA não encontrou dados ou a resposta foi uma saudação/pergunta geral, o crédito não é cobrado.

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

### IA de Mercado — estatísticas

| Método | Rota | O que faz |
|---|---|---|
| `GET` | `/market-ai/admin/stats` | Sessões, perguntas, usuários, créditos gastos, top usuários, breakdown por base/direção, sessões recentes |

---

## Painel Admin — Interface Web

### `AdminCreditsMercado` (`/admin/credits-mercado`)

Painel de monitoramento e gestão de créditos IA:
- Visão geral: total de usuários com créditos, distribuição de saldos
- Consumo diário em gráfico
- Top usuários por consumo
- Gestão de pacotes avulsos (criar, editar, ativar/desativar)
- Ajuste manual de créditos por usuário

### `AdminPlanBuilder` (`/admin/planos`)

Configuração de créditos por plano de assinatura:
- Campo `ia_credits` por plano: define a cota mensal
- Texto informativo para o usuário sobre o pool unificado
- Pool compartilhado: IA de Mercado + Busca IA + Revelações BI

### Painel embutido na IA de Mercado (`⚙ Painel Admin`)

Visível apenas para admins (`is_admin = true`) no sidebar do `/app/mercado-ia`:
- **Totais:** sessões, perguntas, usuários ativos, créditos consumidos
- **Breakdown por direção:** importação, exportação, retail, ideal360
- **Breakdown por base:** Brasil, Global, Argentina, Chile, etc.
- **Top 20 usuários:** sessões, perguntas, saldo de créditos
- **Sessões recentes:** últimas 20 sessões de qualquer usuário com base, direção e timestamp

---

## Buscas Sem Dados — `market_ai_missed_searches`

Toda vez que um usuário pesquisa uma combinação (país + direção + produto) que não retorna dados, o sistema registra automaticamente:

```
produto:  "Espumante"
pais:     "Bolívia"
direcao:  "importacao"
periodo:  "2022–2025"
user_id:  (referência ao usuário, nullable)
```

**Uso prático:** o admin pode consultar diretamente no Supabase via SQL para ver quais mercados os usuários mais tentam acessar e que ainda não têm base de dados. Isso orienta a priorização de novas tabelas a incluir.

Consulta sugerida:
```sql
SELECT pais, direcao, produto, COUNT(*) as tentativas
FROM market_ai_missed_searches
WHERE created_at > now() - interval '30 days'
GROUP BY pais, direcao, produto
ORDER BY tentativas DESC
LIMIT 20;
```

---

## Como Adicionar uma Nova Base de Dados

Quando chegar uma nova tabela de dados (ex: `IMP_VENEZUELA`):

1. **Fazer upload da tabela** no Supabase (via CSV import ou migração SQL)
2. **Criar as funções SQL** em um novo arquivo `vNNN_<nome>.sql`:
   - `market_ai_pareto_imp_venezuela` — Pareto multi-eixo
   - `market_ai_distinct_tipos_imp_venezuela` — lista de tipos disponíveis
   - `market_ai_aggregates_imp_venezuela` — preço médio por dimensão
   - `market_ai_filtered_imp_venezuela` — query para o chat
3. **Registrar em `marketAiRouter.ts`**:
   - `TABLE_MAP`: `"venezuela+importacao" → "IMP_VENEZUELA"`
   - `COUNTRY_FILTER_MAP`: `null` (tabela dedicada)
   - `PRODUCT_COLUMN`, `PERIOD_COLUMN`, `PARETO_COLUMNS`
   - `PARETO_RPC`, `DISTINCT_TIPOS_RPC`
4. **Registrar em `marketAi.ts`**:
   - `AGGREGATES_RPC`: mapear para a nova função de aggregates
   - `DEDICATED_FILTERED_RPC`: mapear para a nova função filtrada
5. **Aplicar o migration** no Supabase SQL Editor
6. **Reiniciar o API server**

Nenhuma outra alteração de lógica é necessária — o sistema detecta a nova tabela automaticamente pelo router.

> **Atenção ao nome dos parâmetros:** tabelas diferentes podem usar nomes de parâmetros diferentes.  
> `market_brasil_imports` usa `p_ano_corte` (não `p_ano_inicio`) e `p_filter1_dim`/`p_filter1_val` (não `p_filter_dim_1`).  
> Confirme os nomes via `information_schema.parameters` antes de registrar.

---

## Segurança e Acesso

| Camada | Regra |
|---|---|
| Autenticação | Todas as rotas `/market-ai/*` exigem usuário autenticado |
| Créditos | Sem créditos = erro 402 (Payment Required) |
| Dados brutos | Nunca acessíveis direto pelo cliente — sempre via API server com `service_role` |
| Sessões | Cada usuário só acessa as próprias sessões (validação de `user_id` no server) |
| RPCs SQL | `SECURITY DEFINER` + `REVOKE FROM PUBLIC` + `GRANT TO service_role` |
| Números absolutos | Filtro regex no servidor bloqueia respostas com números de mercado absolutos antes de chegarem ao cliente |
| Admin routes | `requireAdmin` — `is_admin = true` ou `master_admin` no perfil |

---

## Migrations a Aplicar em Produção

As seguintes migrations foram criadas e precisam ser executadas manualmente no **Supabase SQL Editor** em produção. Devem ser aplicadas **em ordem**:

| Migration | Conteúdo | Status |
|---|---|---|
| `v89_market_ai.sql` | Tabelas: `ai_ia_credits`, `market_ai_sessions`, `market_ai_messages`, `market_ai_missed_searches` | ⚠️ Aplicar |
| `v90_market_ai_credit_type.sql` | Evolução do tipo de crédito IA | ⚠️ Aplicar |
| `v92_market_ai_pareto_fn.sql` | Pareto + distinct tipos para `wine_imports` | ⚠️ Aplicar |
| `v94`–`v117` | Todas as funções do Brasil (pareto, avg_price, aggregates, filtered, series, trending, opportunities, cross, entity_rank, seasonality) | ⚠️ Aplicar |
| `v118`–`v122` | Funções global (market_global) | ⚠️ Aplicar |
| `v142_ia_credit_packages.sql` | Pacotes de crédito IA avulsos | ⚠️ Aplicar |
| `v143_one_time_credits_expiry.sql` | Expiração de créditos avulsos em 1 ano | ⚠️ Aplicar |
| `v146_dedicated_filtered_rpcs.sql` | RPCs filtered para 10 países dedicados | ⚠️ Aplicar |
| `v152_dedicated_pareto_rpcs.sql` | RPCs Pareto para 10 países dedicados | ⚠️ Aplicar |
| `v162_dedicated_aggregates_rpcs.sql` | RPCs aggregates (preço médio) para 10 países dedicados | ⚠️ Aplicar |

> As migrations dos intermediários (`v93`–`v117`, `v144`–`v161`) devem ser aplicadas conforme necessário. Consulte o arquivo individual para entender o que cada um corrige.

---

## Estrutura de Arquivos

```
artifacts/
├── api-server/src/
│   ├── routes/
│   │   ├── marketAi.ts          ← toda a lógica: prompts, tools, chat, sessões, admin/stats
│   │   └── admin.ts             ← rotas admin: créditos, pacotes, usuários
│   └── lib/
│       ├── marketAiRouter.ts    ← TABLE_MAP, RPCs, colunas por tabela
│       └── creditUtils.ts       ← pool de créditos: create, consume, add, adjust
├── web/src/pages/
│   ├── app/MercadoIAPage.tsx    ← wizard + chat + histórico + painel admin embutido (web)
│   └── admin/
│       ├── AdminCreditsMercado.tsx  ← painel de créditos
│       └── AdminPlanBuilder.tsx     ← configuração de planos
└── ibhub/
    ├── app/
    │   ├── (tabs)/market-ai.tsx     ← entrada pelo tab (mobile)
    │   ├── market-ai.tsx            ← wizard + chat (mobile)
    │   ├── market-ai-history.tsx    ← histórico de sessões (mobile)
    │   └── market-ai-credits.tsx    ← compra de pacotes (mobile)
    └── supabase/
        ├── v89_market_ai.sql        ← tabelas base
        ├── v142_ia_credit_packages.sql
        ├── v146_dedicated_filtered_rpcs.sql
        ├── v152_dedicated_pareto_rpcs.sql
        └── v162_dedicated_aggregates_rpcs.sql
```

---

## Documentos de Referência Técnica

| Documento | Conteúdo |
|---|---|
| `docs/task-180-documento-completo-marketAi.md` | Documentação técnica completa: todas as interfaces TypeScript, RPCs, prompts, filtros, helpers |
| `docs/ia-de-mercado-bases.md` | Mapa de cada base: direção, país, vinculação ao Supabase, RPCs, regras de uso |
| `docs/ia-de-mercado-supabase-tables.md` | Schema real de cada tabela: colunas, tipos, observações de cast, RLS |
| `docs/ia-de-mercado-admin.md` | Este documento |
