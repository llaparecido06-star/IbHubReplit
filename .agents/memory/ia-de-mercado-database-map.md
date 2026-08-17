---
name: IA de Mercado — Mapa de Bases de Dados
description: Referência técnica completa das tabelas Supabase, colunas e RPCs usadas pelo módulo IA de Mercado. Fonte de verdade para adicionar novas bases ou depurar queries.
---

## Três tipos de base

| Tipo | Descrição | Exemplos |
|---|---|---|
| **Dedicada por país** | Tabela própria, schema nativo da fonte | `EXP_ARGENTINA`, `IMP_COLOMBIA`, … |
| **Brasil (própria)** | Tabelas especiais mercado brasileiro | `market_brasil_imports`, `EXP_BRASIL` |
| **Catálogo global** | `wine_imports` — filtrado por `pais_de_origem` | França, Itália, Portugal, Espanha, EUA, China, Alemanha, África do Sul, Austrália, Nova Zelândia |

## Roteamento

- `resolveTable(pais, direcao)` → tabela física (`marketAiRouter.ts`)
- `PARETO_RPC[tabela]` → Pareto multi-eixo
- `AGGREGATES_RPC[tabela]` → preço médio (FOB/C9L) por dimensão — registrado em `marketAi.ts`
- `DISTINCT_TIPOS_RPC[tabela]` → categorias de produto
- `DEDICATED_FILTERED_RPC[tabela]` → query filtrada para o chat

## Colunas físicas por base

| Base | FOB | C9L | Ano | Mês | Produto |
|---|---|---|---|---|---|
| `market_brasil_imports` | `"FOB US$"` | via RPC | `"ANO"` | via RPC | `"DESCRICAO_NCM"` |
| `EXP_BRASIL` | `"FOB U$S"` | `"CX-9L"` | `"ANO"` (int) | `"MES"` | `"TIPO"` |
| `EXP_ARGENTINA` | `"U$S FOB"` | `"C9L"` | `"ANO"` (text⚠️) | `"Data"` | `"TIPO"` |
| `EXP_CHILE` | `"U$S FOB"` | `"C9L"` | `"YER"` (text⚠️) | `"MONTH"` | `"TYPE"` (inglês!) |
| `EXP_URUGUAI` | `"U$S FOB"` | `"C9L"` | `"ANO"` (int) | `"MÊS"` | `"TIPO"` |
| `IMP_COLOMBIA` | `"FOB U$S"` | `"CXS - 9L"` | `"ANO"` (int) | `"MES"` | `"TIPO"` |
| `IMP_EQUADOR` | `"FOB U$S"` | `"C9L"` | `"ANO"` (int) | `"MES"` | `"TIPO"` |
| `IMP_MEXICO` | `"U$S CIF"` ⚠️ | `"CXS-9L"` | `"Ano"` (text⚠️, case misto!) | `"Mês"` | `"Tipo"` (case misto!) |
| `IMP_PANAMA` | `"FOB U$S"` | `"CXS - 9L"` | `"ANO"` (int) | `"MÊS"` | `"TIPO"` |
| `IMP_PERU` | `"FOB U$S"` | `"CX - 9L"` | `"ANO"` (int) | `"MÊS"` | `"TIPO"` |
| `IMP_REPDOMINICANA` | `"FOB U$S"` | `"CXS - 9L"` | `"ANO"` (text) | `"MÊS"` | `"TIPO"` |
| `wine_imports` | — | — | — | — | `tipo` (minúsculo) |

**Atenções críticas:**
- `EXP_ARGENTINA`, `EXP_CHILE`, `IMP_MEXICO`: coluna ANO pode conter strings não-numéricas → `NULLIF(TRIM())::int`
- `IMP_MEXICO`: valor é CIF não FOB; nomes de coluna com case misto (`"Tipo"`, `"Ano"`, `"Importador"`)
- `EXP_CHILE`: schema completamente em inglês (`"TYPE"`, `"YER"`, `"EXPORTER"`, `"DESTINATION"`)
- `wine_imports`: sem dados financeiros (FOB/C9L/Ano) — análises qualitativas apenas

## RPCs por base

| Base | Pareto | Aggregates | Filtered | Distinct tipos |
|---|---|---|---|---|
| `market_brasil_imports` | `market_brasil_imports_pareto` | `market_brasil_imports_aggregates` | `market_brasil_imports_filtered` | `market_brasil_imports_distinct_tipos` |
| `EXP_BRASIL` | `market_ai_pareto_exp_brasil` | `market_ai_aggregates_exp_brasil` | `market_ai_filtered_exp_brasil` | `market_ai_distinct_tipos_exp_brasil` |
| `EXP_ARGENTINA` | `market_ai_pareto_exp_argentina` | `market_ai_aggregates_exp_argentina` | `market_ai_filtered_exp_argentina` | `market_ai_distinct_tipos_exp_argentina` |
| `EXP_CHILE` | `market_ai_pareto_exp_chile` | `market_ai_aggregates_exp_chile` | `market_ai_filtered_exp_chile` | `market_ai_distinct_tipos_exp_chile` |
| `EXP_URUGUAI` | `market_ai_pareto_exp_uruguai` | `market_ai_aggregates_exp_uruguai` | `market_ai_filtered_exp_uruguai` | `market_ai_distinct_tipos_exp_uruguai` |
| `IMP_COLOMBIA` | `market_ai_pareto_imp_colombia` | `market_ai_aggregates_imp_colombia` | `market_ai_filtered_imp_colombia` | `market_ai_distinct_tipos_imp_colombia` |
| `IMP_EQUADOR` | `market_ai_pareto_imp_equador` | `market_ai_aggregates_imp_equador` | `market_ai_filtered_imp_equador` | `market_ai_distinct_tipos_imp_equador` |
| `IMP_MEXICO` | `market_ai_pareto_imp_mexico` | `market_ai_aggregates_imp_mexico` | `market_ai_filtered_imp_mexico` | `market_ai_distinct_tipos_imp_mexico` |
| `IMP_PANAMA` | `market_ai_pareto_imp_panama` | `market_ai_aggregates_imp_panama` | `market_ai_filtered_imp_panama` | `market_ai_distinct_tipos_imp_panama` |
| `IMP_PERU` | `market_ai_pareto_imp_peru` | `market_ai_aggregates_imp_peru` | `market_ai_filtered_imp_peru` | `market_ai_distinct_tipos_imp_peru` |
| `IMP_REPDOMINICANA` | `market_ai_pareto_imp_repdominicana` | `market_ai_aggregates_imp_repdominicana` | `market_ai_filtered_imp_repdominicana` | `market_ai_distinct_tipos_imp_repdominicana` |
| `wine_imports` | `market_ai_pareto_wine_imports` | — | — | `market_ai_distinct_tipos` |

## Como adicionar nova base

1. Criar tabela no Supabase
2. Criar RPCs SQL em migration `vNNN_<nome>.sql`: pareto, distinct_tipos, aggregates, filtered — todas SECURITY DEFINER + REVOKE FROM PUBLIC + GRANT TO service_role
3. Registrar em `marketAiRouter.ts`: TABLE_MAP, COUNTRY_FILTER_MAP, PRODUCT_COLUMN, PERIOD_COLUMN, PARETO_COLUMNS, PARETO_RPC, DISTINCT_TIPOS_RPC
4. Registrar em `marketAi.ts`: AGGREGATES_RPC, DEDICATED_FILTERED_RPC
5. Aplicar migration no Supabase SQL Editor

## Segurança

- Nenhuma tabela acessível diretamente pelo cliente — tudo via API server (supabaseAdmin / service_role)
- RPCs são SECURITY DEFINER, EXECUTE concedido só ao service_role
- RLS não se aplica a service_role — controle de acesso feito na API
