# IA de Mercado — Documentação Técnica Completa

> Referência técnica de todo o módulo: interfaces TypeScript, ferramentas da IA, dispatch de RPCs, prompts, sistema de créditos e segurança.
> Atualizado: agosto 2026.

---

## Arquitetura Geral

```
Frontend (web/mobile)
  └─► POST /api/market-ai/chat
        ├─ buildParetoContext()   → busca contexto inicial em paralelo
        ├─ buildSystemPrompt()    → monta system prompt com contexto
        ├─ openai.chat()          → loop de tool calls
        │     └─ dispatchTool()   → executa cada tool call
        ├─ containsAbsoluteNumbers() → filtra resposta final
        ├─ consumeIaCredit()      → debita 1 crédito se usedTools=true
        └─ saveMessages()         → persiste no Supabase
```

---

## Interfaces TypeScript

```typescript
interface SessionFiltros {
  produtos?:      string[];   // Lista de tipos/produtos selecionados
  pais?:          string;     // "Brasil", "Argentina", etc.
  direcao?:       string;     // "importacao" | "exportacao" | "retail" | "ideal360"
  periodo?:       string;     // "1" | "3" | "5" | "10" (anos)
  periodoConfig?: PeriodoConfig | null;
  source?:        "brasil" | "global";
}

interface PeriodoConfig {
  label:       string;
  anoInicio:   number | null;
  anoFim:      number | null;
  mesMin:      number | null;
  mesMax:      number | null;
  comparar:    boolean;
  anoInicioB?: number | null;
  anoFimB?:    number | null;
  mesMinB?:    number | null;
  mesMaxB?:    number | null;
}

type DimEnum =
  | "marca" | "rotulo" | "distribuidor" | "pais_origem" | "distribuicao" | "tipo"
  | "segmento" | "uva" | "regiao" | "subregiao" | "continente" | "tipo_espumantes"
  | "formato_garrafa" | "produto" | "fornecedor" | "importador" | "exportador"
  | "pais_destino" | "marcas" | "cor" | "garrafa";
```

---

## Endpoints

### `GET /market-ai/filters`
Retorna a lista de países e direções disponíveis (de `listPaisesComDirecoes()` no router).
Requer autenticação.

### `GET /market-ai/products`
Retorna os tipos de produto disponíveis para o par (pais, direcao) selecionado.
Query params: `pais`, `direcao`.
Chama `DISTINCT_TIPOS_RPC[tableName]`.

### `GET /market-ai/credits`
Retorna o saldo de créditos IA do usuário autenticado.
Resposta: `{ credits_remaining, credits_total }`.

### `GET /market-ai/ia-packages`
Retorna pacotes de créditos IA compráveis.
Tenta `ia_credit_packages` table; fallback para lista estática (ia_20…ia_200).

### `GET /market-ai/sessions`
Histórico de sessões do usuário (últimas 30, ordenadas por `updated_at`).

### `GET /market-ai/sessions/:id`
Sessão específica + mensagens completas.

### `GET /market-ai/anos`
Período disponível (primeiro e último ano) para a base especificada.
Query params: `pais`, `direcao`.

### `POST /market-ai/chat`
Endpoint principal. Body:
```typescript
{
  question:   string;
  filtros:    SessionFiltros;
  session_id?: string;  // null = nova sessão
}
```
Resposta:
```typescript
{
  answer:            string;
  suggestions:       string[];  // até 4 perguntas de follow-up
  session_id:        string;
  credits_remaining: number;
  credits_total:     number;
}
```

### `GET /market-ai/admin/stats`
Admin-only. Totais, top usuários, breakdown por direção/base, sessões recentes.

---

## Tools da IA (Brasil / `market_brasil_imports`)

### `get_market_data` ⭐
```typescript
{ dimension: DimEnum; ano?: number; mes?: number; mes_fim?: number; pais_origem?: string }
```
Usa `market_brasil_imports_filtered` com `p_dimension`. **Sempre especificar dimension.**
Para `pais_origem` → `dimension: "pais_origem"`. Para marcas → `dimension: "marca"`.

### `get_filtered_data`
```typescript
{ dimension: DimEnum; filters: { dim: string; val: string }[]; rank_by?: "value"|"volume"; ano?: number; mes?: number; mes_fim?: number; top_n?: number }
```
Ranking com até 3 filtros combinados. Usa `market_brasil_imports_filtered`.

### `get_cross_dimension_data`
```typescript
{ filter_dim: DimEnum; filter_val: string; target_dim: DimEnum; ano?: number; mes?: number; mes_fim?: number }
```
Ex: "quais uvas o importador X mais importa".

### `get_time_series`
```typescript
{ dimension: DimEnum; entities?: string[]; ano?: number; ano_inicio?: number; ano_fim?: number; top_n?: number; metric?: "share"|"price"|"both" }
```
Evolução mensal de share% ou preço.

### `search_entity`
```typescript
{ dim: DimEnum; val: string; ano?: number; mes?: number; mes_fim?: number }
```
Share, posição e preço de uma entidade específica (busca fuzzy via `entity_rank` RPC).

### `get_trending`
```typescript
{ dimension: DimEnum; ano_base: number; ano_cmp: number; mes?: number; mes_fim?: number; top_n?: number }
```
Players com maior variação de share entre dois anos. Usa `_trending` RPC.

### `get_yoy_comparison`
```typescript
{ dimension: DimEnum; ano_a: number; ano_b: number; mes_max?: number; entities?: string[]; top_n?: number }
```
Tabela comparativa YTD dois anos lado a lado.

### `get_opportunities`
```typescript
{ dimension: DimEnum; price_pct_above?: number; share_max?: number; top_n?: number; ano?: number }
```
Players premium de nicho: preço acima da média, share baixo.

### `get_seasonality`
```typescript
{ dimension: DimEnum; entities?: string[]; top_n?: number }
```
Padrão sazonal histórico. Usa `_seasonality` RPC.

### `get_last_period`
```typescript
{}
```
Retorna o primeiro e último ano/mês disponíveis. **Sempre chamar antes de mencionar datas.**

---

## Tools da IA (Países Dedicados)

Subconjunto: `get_market_data`, `get_cross_dimension_data`, `get_filtered_data`, `get_last_period`.

Diferenças de params vs Brasil:
- `get_market_data`: usa `p_ano` (não `p_ano_corte`), `p_rank_by: "value"`, `p_filter_dim_1/val_1` (não `p_filter1_dim/val`)
- `get_filtered_data`: mesmos params do market_data

---

## Tools da IA (Retail)

### `search_retail_products`
```typescript
{ descricao?: string; marca?: string; fabricante?: string; categoria?: string; pais_origem?: string; nac_imp?: string; tam_garrafa?: number; limit?: number }
```

### `get_retail_stats`
```typescript
{ group_by: "categoria"|"tipo"|"pais_origem"|"marca"|"fabricante"|"segmento"|"nac_imp"; pais_origem?: string; categoria?: string }
```

---

## Tools da IA (Global)

### `get_global_rankings`
```typescript
{ pais_base?: string; direcao?: string; top_n?: number; ano?: number }
```

### `get_global_time_series`
```typescript
{ pais_base?: string; entities?: string[]; direcao?: string; top_n?: number }
```

---

## Dispatch de Tool Calls (`dispatchTool`)

```
dispatchTool(toolName, toolArgs, tableName, filtros)
  ├─ get_last_period     → query direta na tabela (min/max do período)
  ├─ get_market_data     → DEDICATED_FILTERED_RPC[tableName] com p_dimension
  │                        (fallback: PARETO_RPC para market_global/wine_imports)
  ├─ get_filtered_data   → DEDICATED_FILTERED_RPC[tableName] com p_dimension e p_filter*
  │                        (fallback: queryFilteredData para tabelas sem RPC dedicado)
  ├─ search_retail_*     → queryRetailProducts / queryRetailStats
  ├─ get_global_*        → queryGlobalRankings / queryGlobalTimeSeries
  └─ outros (Brasil)     → queryGenericBrasilTool
       ├─ get_cross_dimension_data → queryFilteredData
       ├─ search_entity            → market_brasil_imports_entity_rank RPC
       ├─ get_trending             → market_brasil_imports_trending RPC
       ├─ get_time_series          → market_brasil_imports_series RPC
       ├─ get_yoy_comparison       → market_brasil_imports_cross RPC (aproximado)
       ├─ get_opportunities        → market_brasil_imports_opportunities RPC
       └─ get_seasonality          → market_brasil_imports_seasonality RPC
```

---

## Sistema de Prompts

### Brasil (`buildSystemPrompt`)
- Idioma: PORTUGUÊS DO BRASIL
- Contexto: dois blocos — Top marcas + Top países de origem (via filtered RPC)
- Instrução de dimensões: obrigatória (não usar get_market_data sem dimension)
- Regra de preço: só mencionar quando perguntado explicitamente

### Países Hispânicos (`buildDedicatedCountrySystemPrompt` + `HISPANIC_TABLES`)
- Idioma: **ESPAÑOL** automático para EXP_ARGENTINA, EXP_CHILE, EXP_URUGUAI, IMP_COLOMBIA, IMP_EQUADOR, IMP_MEXICO, IMP_PANAMA, IMP_PERU, IMP_REPDOMINICANA
- Contexto: dois blocos — Top exportadores/importadores + Top países de destino/origem
- Instrução de dimensões em espanhol
- Regra de preço em espanhol

### Países não-hispânicos (`buildDedicatedCountrySystemPrompt`)
- Idioma: PORTUGUÊS DO BRASIL
- Mesma estrutura que hispânicos mas em português

### Global (`buildGlobalSystemPrompt`)
- Idioma: PORTUGUÊS DO BRASIL
- Regra de preço incluída

### Retail (`systemPromptRetail`)
- Idioma: PORTUGUÊS DO BRASIL
- Foco em preços, faixas, comparações

### Ideal 360° (`systemPrompt360`)
- Idioma: PORTUGUÊS DO BRASIL
- Responde APENAS com base nos documentos do contexto semântico

---

## Sistema de Créditos

### Tabela: `ai_ia_credits`
Pool unificado para IA de Mercado. Um único registro por usuário.

### Fluxo de consumo
```
POST /market-ai/chat
  → getOrCreateIaCredits(userId)       // verifica saldo
  → if credits_remaining === 0 → 402
  → ... chat + tools ...
  → if usedTools (chamou alguma tool) → consumeIaCredit(userId)
  → salva messages + retorna resposta
```

### Quando usedTools = true
- Chamou qualquer tool (exceto Ideal 360°, que sempre debita)
- `containsAbsoluteNumbers()` bloqueia a resposta antes de chegar aqui

### Quando NÃO debita
- Saudações, perguntas sobre o sistema
- Resposta sem tool calls
- Erro na IA (resposta vazia)

### `getOrCreateIaCredits(userId)`
```typescript
// creditUtils.ts
// Cria registro com 5 créditos se não existir
// Retorna { credits_remaining, credits_total }
```

### `consumeIaCredit(userId)`
```typescript
// creditUtils.ts
// Decrementa credits_remaining por 1 (mínimo 0)
// Retorna saldo atualizado
```

---

## Segurança

| Camada | Implementação |
|---|---|
| Autenticação | `supabaseAdmin.auth.getUser(token)` em todo endpoint |
| Créditos | Verificação antes do chat; consumo após resposta bem-sucedida |
| Números absolutos | `containsAbsoluteNumbers()` regex — bloqueia resposta antes de retornar |
| Dados brutos | Tabelas de mercado acessíveis apenas via service_role |
| Sessões | Validação `user_id` em `upsertSession` — usuário acessa só as próprias |
| Admin | `requireAdmin()` — verifica `is_admin=true` no perfil Supabase |
| RPCs SQL | `SECURITY DEFINER` + `REVOKE FROM PUBLIC` + `GRANT TO service_role` |

---

## Helpers Importantes

### `buildParetoContext(tableName, filtros)`
- Para tabelas com `DEDICATED_FILTERED_RPC`: 2 chamadas paralelas (entity dim + geo dim) → dois blocos limpos
- Para `market_global`: usa pareto RPC com `p_direcao`
- Cache em memória: 5 min por `(tableName, produtos, periodo)`

### `formatGenericResult(rows, dimension)`
- Formata resultado do filtered RPC em texto numerado para o contexto da IA

### `formatAggregatesBlock(rows)`
- Formata preços médios ponderados por tipo para o contexto

### `buildSessionTitle(filtros, createdAt)`
- Gera título legível: `"Vinho Fino · Argentina · Exportação · 5 anos · 18/08/2026"`

### `normalizePaisOrigem(nome)`
- Normaliza variações de nomes de países (BRASIL/BRAZIL/BR → BRASIL, etc.)

### `containsAbsoluteNumbers(text)`
- Regex: detecta `US$ X`, `USD X`, `R$ X`, `FOB X`, números com 4+ dígitos (ex: 1.234.567)
- Se detectar → substitui resposta por mensagem padrão ("só trabalho com métricas relativas")

### `extractSuggestions(text)`
- Extrai bullets do bloco "💡 Explore também:" para retornar como `suggestions[]`

### `forcedLangMsg(question)`
- Detecta inglês na pergunta → injeta mensagem de sistema forçando resposta em inglês
- Não interfere com o espanhol automático das bases hispânicas

---

## Contexto do buildParetoContext por tipo de tabela

| Tabela | Dim 1 | Label 1 | Dim 2 | Label 2 |
|---|---|---|---|---|
| `market_brasil_imports` | `marca` | Top marcas (por volume FOB) | `pais_origem` | Top países de origem (por volume FOB) |
| `EXP_*` | `exportador` | Top exportadores (por volume) | `pais_destino` | Top países de destino (por volume) |
| `IMP_*` | `importador` | Top importadores (por volume) | `pais_origem` | Top países de origem (por volume) |
| `market_global` | pareto direto | (multi-dim, não usa filtered) | — | — |
| `wine_imports` | pareto direto | (sem filtered RPC) | — | — |

---

## Estrutura de Arquivos

```
artifacts/api-server/src/
├── routes/
│   ├── marketAi.ts        ← lógica completa do módulo (~1800 linhas)
│   └── admin.ts           ← admin routes (créditos, pacotes, usuários)
└── lib/
    ├── marketAiRouter.ts  ← TABLE_MAP, RPCs, colunas por tabela
    └── creditUtils.ts     ← getOrCreateIaCredits, consumeIaCredit

artifacts/web/src/pages/
├── app/MercadoIAPage.tsx          ← wizard + chat + histórico + painel admin (web)
└── admin/
    ├── AdminCreditsMercado.tsx    ← painel de créditos IA (admin web)
    └── AdminPlanBuilder.tsx       ← configuração de planos (admin web)

artifacts/ibhub/app/
├── (tabs)/market-ai.tsx           ← wizard + chat (mobile)
├── market-ai-history.tsx          ← histórico de sessões (mobile)
└── market-ai-credits.tsx          ← compra de créditos IA (mobile)

docs/
├── ia-de-mercado-admin.md         ← visão geral para admin
├── ia-de-mercado-bases.md         ← mapa de bases e RPCs
├── ia-de-mercado-supabase-tables.md ← schema detalhado
└── task-180-documento-completo-marketAi.md ← este documento
```
