# IA de Mercado — Tabelas no Supabase

> Schema real de cada tabela vinculada à IA de Mercado. Nomes de coluna exatamente como no banco (case-sensitive, aspas duplas obrigatórias no SQL quando há espaços ou maiúsculas).
> Revisado contra o código e as migrations `v144`/`v145`/`v146`.

---

## Nota de acesso (leia antes)

**Nenhuma** tabela analítica é lida diretamente pelo cliente. Não há policy que conceda acesso a `authenticated`/`anon` nas tabelas de mercado — o único papel que as lê é o **`service_role`**, sempre a partir do **API server**, via RPC `SECURITY DEFINER`. Onde este documento diz "leitura direta", entenda **"leitura direta pelo API server com `service_role`"**, nunca pelo app. Ver `ia-de-mercado-seguranca-rpcs.md`.

## Nota sobre mês (leia antes)

As colunas de mês das bases dedicadas e da global guardam **códigos de letra** ("A - JAN", "E-MAI", "L-DEZ"), onde a letra A..L dá o número do mês. A decodificação é feita por `_mkt_mes` (v145, dedicadas) e `_mg_mes` (v144, global). **Não** guardam nomes por extenso. Exceção: `market_brasil_imports."MÊS"` já é inteiro 1–12.

---

## Índice

| Tabela | Tipo | Direção | País |
|---|---|---|---|
| `market_brasil_imports` | Financeiro | Importação | Brasil |
| `EXP_BRASIL` | Financeiro | Exportação | Brasil |
| `EXP_ARGENTINA` … `IMP_REPDOMINICANA` | Financeiro | Exp/Imp | Países dedicados |
| `market_global` | Financeiro (macro) | Imp e Exp | Multi-país |
| `wine_imports` | Catálogo de marcas | Imp/Exp | Multi-país |
| `market_ai_sessions` / `market_ai_messages` | App | — | — |
| `market_ai_missed_searches` | App (admin) | — | — |
| `ai_ia_credits` / `credit_packages` / `credit_purchase_log` | App | — | — |

---

## 1. `market_brasil_imports`

**Origem:** MDIC/ComexStat + enriquecimento Ideal.BI. **Direção:** Importação → Brasil. Base mais completa (única com varejo, séries, tendências).

Colunas-chave: `"FOB US$"` (numeric), `"C9L"` (numeric), `"IMP 24 MESES"`, `"GARRAFAS"`, `"PRECO RETAIL"`, `"SEG PRECO RETAIL"`, `"SEG PREÇO FOB / C9L"`, `"DESCRICAO_NCM"` (produto), `"MARCA RELATORIO"` (Pareto), `"MARCA COMPLETA"`, `"TIPO"`, `"TIPO ESPUMANTES"`, `"UVA"`, `"LITRO / GF"`, `"PAIS ORIGEM"`, `"REGIAO"`, `"SUBREGIAO"`, `"CONTINENTE"`, `"PROVÁVEL DISTRIBUIDOR"`, `"DISTRIBUIÇÃO"`, `"ANO"` (int), `"MÊS"` (int 1–12).

**Casts:** as colunas financeiras já são `numeric` — sem `TRIM/REPLACE/NULLIF`.

**Acesso:** sem policy para clientes; leitura pelo API server (service_role). RPCs: `market_brasil_imports_pareto` · `_aggregates` · `_avg_price` · `_filtered` · `_distinct_tipos` · `_series` · `_trending` · `_opportunities` · `_cross` · `_entity_rank` · `_seasonality`.

---

## 2–11. Bases dedicadas por país (EXP/IMP)

Todas são `text` na maioria das colunas financeiras (CSV da Ideal.BI). Cast tolerante padrão via `_mkt_num` (RPCs v145): `"1.430.0"` → 1430.0; `"1.234,56"` → 1234.56; lixo → 0. Mês via `_mkt_mes`.

| Base | Valor | C9L | Ano | Mês | Produto | Entidade | País nas colunas |
|---|---|---|---|---|---|---|---|
| `EXP_BRASIL` | `"FOB U$S"` num | `"CX-9L"` | `"ANO"` int | `"MES"` | `"TIPO"` | `"DESTINO"` | pt |
| `EXP_ARGENTINA` | `"U$S FOB"` text | `"C9L"` | `"ANO"` text⚠️ | `"Data"` | `"TIPO"` (`BULK...`) | `"Exportador"` | **en** (EUA=`UNITED STATES`) |
| `EXP_CHILE` | `"U$S FOB"` text | `"C9L"` | `"YER"` | `"MONTH"` | `"TYPE"` (`WINE`/`SPARKLING`) | `"EXPORTER"` | **en** |
| `EXP_URUGUAI` | `"U$S FOB"` text | `"C9L"` | `"ANO"` int | `"MÊS"` | `"TIPO"` (`WINE`/`SPARKLING`) | `"Exportador"` | pt |
| `IMP_COLOMBIA` | `"FOB U$S"` text | `"CXS - 9L"` | `"ANO"` | `"MES"` | `"TIPO"` | `"IMPORTADOR"` | pt |
| `IMP_EQUADOR` | `"FOB U$S"` text | `"C9L"` | `"ANO"` | `"MES"` | `"TIPO"` | `"IMPORTADOR"` | pt |
| `IMP_MEXICO` | `"U$S CIF"` text ⚠️ **(sem FOB)** | `"CXS-9L"` | `"Ano"` text⚠️ | `"Mês"` | `"Tipo"` | `"Importador"` | **en** |
| `IMP_PANAMA` | `"FOB U$S"` text | `"CXS - 9L"` | `"ANO"` | `"MÊS"` | `"TIPO"` | `"IMPORTADOR"` | pt |
| `IMP_PERU` | `"FOB U$S"` text | `"CX - 9L"` | `"ANO"` | `"MÊS"` | `"TIPO"` | `"IMPORTADOR"` | **en** |
| `IMP_REPDOMINICANA` | `"FOB U$S"` text | `"CXS - 9L"` | `"ANO"` text | `"MÊS"` | `"TIPO"` | `"IMPORTADOR"` | pt |

**Colunas extras notáveis:** Argentina `"GARRAFA"` (litros); Chile `"GRAPE"` (uva) + `"COLOR"` (`RED`/`ROSE`/`WORT`); Equador `"MARCA"` (marcas) e `"SEG PREÇO - VINA SAN PEDRO"` (nome interno — nunca exibir); Peru `"MARCA"`; Rep. Dominicana `"Cor"` (única IMP com cor).

**México — atípica:** valor é **CIF** (`"U$S CIF"`), **não FOB**. Preço médio = `SUM(CIF)/SUM(C9L)` (`precoFormula` em `marketAiBaseInfo.ts`). Nomes de coluna em case misto (`"Tipo"`, `"Ano"`, `"Importador"`).

Cada base tem 4 RPCs: `market_ai_pareto_*`, `market_ai_aggregates_*`, `market_ai_filtered_*` (até 6 filtros, v145), `market_ai_distinct_tipos_*`.

---

## 12. `market_global` — base macro multi-país

**Origem:** estatísticas aduaneiras internacionais (HTS), pré-normalizada. **Direção:** Importação e Exportação (`"IMP/EXP"`). **TEM cobertura temporal.**

| Coluna | Observação |
|---|---|
| `"país base"` | País de referência — filtro `upper("país base") = upper(p_pais_base)` |
| `"IMP/EXP"` | `"IMPORTACAO"`/`"EXPORTACAO"` — filtro `upper(...)` |
| `"ANO"` | text → cast tolerante `_mg_int` (lixo → NULL, some do filtro) |
| `"MÊS"` | **código de letra** → `_mg_mes` |
| `"País de Origem"` | dimensão geográfica |
| `"DESCRICAO HTS"` | dimensão de produto (categoria) |
| `"FOB US$"` | text → `_mg_num` (tolerante a múltiplos pontos, v146) |
| `"CX9L"` | text → `_mg_num` |

RPCs (v144/v146): `market_global_pareto` · `market_global_filtered` · `market_global_time_series` · `market_global_anos` · `market_global_last_period` (recriada na v146; retorna `ano_min`/`ano_max`). Dimensões: apenas pais_base, pais_origem, código/descrição HTS.

> **Não confundir com o catálogo.** `market_global` é macro **com** período e financeiro; `wine_imports` é catálogo **sem** período nem financeiro.

---

## 13. `wine_imports` — catálogo multi-país

**Origem:** catálogo Ideal.BI. Filtrado por `tipo_operacao` (IMPORTACAO/EXPORTACAO) e `pais_de_origem`. Cobre países sem tabela dedicada (França, Itália, Portugal, Espanha, EUA, China, Alemanha, África do Sul, Austrália, Nova Zelândia).

Colunas: `id`, `marca_completa` (Pareto, GIN), `marca_relatorio`, `distribuidor`, `pais_de_origem`, `tipo`, `tipo_operacao`. **Sem** FOB/C9L por dimensão e **sem cobertura temporal confiável**.

**Limitações:** sem `AGGREGATES_RPC` (sem preço médio no contexto); **sem `get_last_period`** — não prometer período/última carga. RPCs: `market_ai_pareto_wine_imports` · `market_ai_distinct_tipos`.

---

## 14. `market_ai_sessions` + `market_ai_messages`

**Migration:** `v89_market_ai.sql`.

- `market_ai_sessions`: `id` (uuid PK), `user_id` (FK), `filtros` (jsonb), `created_at`. Índice `(user_id, created_at DESC)`.
- `market_ai_messages`: `id`, `session_id` (FK), `role` (`user`/`assistant`), `content`, `created_at`. Índice `(session_id, created_at ASC)`.

**RLS:** usuário vê só as próprias. O servidor **reforça ownership**: `loadHistory` confere `market_ai_sessions.user_id` antes de carregar o histórico no `POST /market-ai/chat`.

---

## 15. `market_ai_missed_searches`

**Migration:** `v89`. Registra combinações sem dados (Guarda 2). Colunas: `id`, `user_id` (nullable), `produto`, `pais`, `direcao`, `periodo`, `created_at`. **RLS:** `authenticated` sem acesso; só `service_role`.

---

## 16. Tabelas de crédito

- `ai_ia_credits` (pool comum): `user_id` (PK), `credits_remaining`, `credits_total`, `period_start`, `one_time_credits_expires_at`, `updated_at`. RLS: usuário lê o próprio saldo; escrita só service_role.
- `credit_packages` (v142/v143): pacotes avulsos. RLS: público lê ativos.
- `credit_purchase_log` (v143): dedupe de compras (`checkout_session_id` UNIQUE). Só service_role.
- `ai_credit_usage_log`: débitos (`credit_type: "market_ia"`).

---

## Padrão de Cast Numérico e de Mês

```sql
-- Dedicadas (v145): _mkt_num — tolera "1.430.0", vírgula decimal, lixo → 0
-- Global    (v146): _mg_num  — igual + múltiplos pontos ("2.463.67200")
-- Ano global(v146): _mg_int  — lixo → NULL (some do filtro/agrupamento)
-- Mês:      _mkt_mes (v145) / _mg_mes (v144) — letra "A - JAN".."L-DEZ" → 1..12
```

Todas essas funções são `SECURITY DEFINER`/`IMMUTABLE` com `EXECUTE` só para `service_role` (REVOKE/GRANT refeitos em cada migration).
