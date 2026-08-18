# IA de Mercado — Mapa de Bases

> Fonte de verdade para roteamento de bases, RPCs e regras de uso.

## Roteamento

```
resolveTable(pais, direcao) → tableName  (marketAiRouter.ts)
TABLE_MAP["brasil+importacao"] = "market_brasil_imports"
TABLE_MAP["brasil+exportacao"] = "EXP_BRASIL"
TABLE_MAP["brasil+retail"]     = "market_brasil_retail"
TABLE_MAP["brasil+ideal360"]   = "_ideal360"
TABLE_MAP["argentina+exportacao"] = "EXP_ARGENTINA"
... etc
```

## Bases disponíveis

| Chave (pais+direcao) | Tabela Supabase | Tipo | Idioma prompt |
|---|---|---|---|
| `brasil+importacao` | `market_brasil_imports` | Brasil própria | PT-BR |
| `brasil+exportacao` | `EXP_BRASIL` | Brasil própria | PT-BR |
| `brasil+retail` | `market_brasil_retail` | Varejo PDV | PT-BR |
| `brasil+ideal360` | `_ideal360` (knowledge chunks) | Semântico | PT-BR |
| `global+importacao` / `global+exportacao` | `market_global` | Global 62 países | PT-BR |
| `franca+importacao` … `novazelandia+importacao` | `wine_imports` (filtrado por pais_de_origem) | Catálogo global | PT-BR |
| `argentina+exportacao` | `EXP_ARGENTINA` | País dedicado | **ES** |
| `chile+exportacao` | `EXP_CHILE` | País dedicado | **ES** |
| `uruguai+exportacao` | `EXP_URUGUAI` | País dedicado | **ES** |
| `colombia+importacao` | `IMP_COLOMBIA` | País dedicado | **ES** |
| `equador+importacao` | `IMP_EQUADOR` | País dedicado | **ES** |
| `mexico+importacao` | `IMP_MEXICO` | País dedicado | **ES** |
| `panama+importacao` | `IMP_PANAMA` | País dedicado | **ES** |
| `peru+importacao` | `IMP_PERU` | País dedicado | **ES** |
| `repdominicana+importacao` | `IMP_REPDOMINICANA` | País dedicado | **ES** |

## Regras por tipo de base

### Brasil (`market_brasil_imports`)
- Pareto: `market_brasil_imports_pareto` (retorna múltiplas dimensões)
- Filtered: `market_brasil_imports_filtered` — usa `p_ano_corte`, `p_filter1_dim`, `p_filter1_val`
- Aggregates: `market_brasil_imports_aggregates`
- Contexto: dois blocos — Top marcas + Top países de origem
- Dimensões disponíveis: `marca`, `pais_origem`, `importador`, `distribuidor`, `tipo`, `segmento`, `uva`, `regiao`, `subregiao`, `continente`, `tipo_espumantes`, `formato_garrafa`, `rotulo`

### EXP_BRASIL
- Entidade primária: `DESTINO` (país de destino)
- Dimensões: `exportador`, `pais_destino`, `tipo`, `porto`, `estado`

### Países Dedicados (EXP_*)
- Entidade primária: exportador
- Geo: pais_destino
- Prompt em **espanhol** automático
- RPCs: `market_ai_pareto_exp_*`, `market_ai_filtered_exp_*`, `market_ai_aggregates_exp_*`
- Params filtered: `p_dimension`, `p_ano`, `p_mes`, `p_mes_fim`, `p_top_n`, `p_rank_by`, `p_filter_dim_1`, `p_filter_val_1`

### Países Dedicados (IMP_*)
- Entidade primária: importador
- Geo: pais_origem
- Prompt em **espanhol** automático
- RPCs: `market_ai_pareto_imp_*`, `market_ai_filtered_imp_*`, `market_ai_aggregates_imp_*`
- Mesmos params que EXP

### `wine_imports` (catálogo global)
- Sem dados financeiros (sem FOB/C9L/Ano confiáveis)
- Filtrado por `pais_de_origem` via `COUNTRY_FILTER_MAP`
- Apenas análise qualitativa de marcas

### `market_global`
- 62 países, pré-normalizado
- Params RPC: `p_direcao` (IMPORTACAO/EXPORTACAO), `p_pais_base`
- Dimensão geográfica: `País de Origem`

### Retail (`market_brasil_retail`)
- Dados de preço PDV
- Tools: `search_retail_products`, `get_retail_stats`
- Campos principais: `MARCA`, `FABRICANTE`, `DESCRICAO COMPLETA`, `CATEGORIA`, `PAIS ORIGEM`, `NAC/IMP`, `TAM. EMBALAGEM`

### Ideal 360° (`_ideal360`)
- Base de conhecimento interna (knowledge chunks)
- Busca semântica via embeddings (`text-embedding-3-small`)
- Tabela: `knowledge_chunks` + `knowledge_docs`
- Sem tools de mercado — apenas contexto de documentos

## RPCs por base (resumo)

| Tabela | Pareto | Filtered | Aggregates | Distinct Tipos |
|---|---|---|---|---|
| `market_brasil_imports` | `market_brasil_imports_pareto` | `market_brasil_imports_filtered` | `market_brasil_imports_aggregates` | `market_brasil_imports_distinct_tipos` |
| `EXP_BRASIL` | `market_ai_pareto_exp_brasil` | `market_ai_filtered_exp_brasil` | `market_ai_aggregates_exp_brasil` | `market_ai_distinct_tipos_exp_brasil` |
| `EXP_ARGENTINA` | `market_ai_pareto_exp_argentina` | `market_ai_filtered_exp_argentina` | `market_ai_aggregates_exp_argentina` | `market_ai_distinct_tipos_exp_argentina` |
| `EXP_CHILE` | `market_ai_pareto_exp_chile` | `market_ai_filtered_exp_chile` | `market_ai_aggregates_exp_chile` | `market_ai_distinct_tipos_exp_chile` |
| `EXP_URUGUAI` | `market_ai_pareto_exp_uruguai` | `market_ai_filtered_exp_uruguai` | `market_ai_aggregates_exp_uruguai` | `market_ai_distinct_tipos_exp_uruguai` |
| `IMP_COLOMBIA` | `market_ai_pareto_imp_colombia` | `market_ai_filtered_imp_colombia` | `market_ai_aggregates_imp_colombia` | `market_ai_distinct_tipos_imp_colombia` |
| `IMP_EQUADOR` | `market_ai_pareto_imp_equador` | `market_ai_filtered_imp_equador` | `market_ai_aggregates_imp_equador` | `market_ai_distinct_tipos_imp_equador` |
| `IMP_MEXICO` | `market_ai_pareto_imp_mexico` | `market_ai_filtered_imp_mexico` | `market_ai_aggregates_imp_mexico` | `market_ai_distinct_tipos_imp_mexico` |
| `IMP_PANAMA` | `market_ai_pareto_imp_panama` | `market_ai_filtered_imp_panama` | `market_ai_aggregates_imp_panama` | `market_ai_distinct_tipos_imp_panama` |
| `IMP_PERU` | `market_ai_pareto_imp_peru` | `market_ai_filtered_imp_peru` | `market_ai_aggregates_imp_peru` | `market_ai_distinct_tipos_imp_peru` |
| `IMP_REPDOMINICANA` | `market_ai_pareto_imp_repdominicana` | `market_ai_filtered_imp_repdominicana` | `market_ai_aggregates_imp_repdominicana` | `market_ai_distinct_tipos_imp_repdominicana` |
| `market_global` | `market_global_pareto` | `market_global_filtered` | — | — |
| `wine_imports` | `market_ai_pareto_wine_imports` | — | — | `market_ai_distinct_tipos` |

## Como adicionar nova base

1. Upload da tabela no Supabase
2. Criar 4 RPCs SQL: `market_ai_pareto_*`, `market_ai_distinct_tipos_*`, `market_ai_aggregates_*`, `market_ai_filtered_*`
3. Registrar em `marketAiRouter.ts`: `TABLE_MAP`, `COUNTRY_FILTER_MAP`, `PRODUCT_COLUMN`, `PERIOD_COLUMN`, `PARETO_COLUMNS`, `PARETO_RPC`, `DISTINCT_TIPOS_RPC`, `DEDICATED_FILTERED_RPC`
4. Registrar em `marketAi.ts`: `AGGREGATES_RPC`
5. Se for base hispânica, adicionar à constante `HISPANIC_TABLES` em `marketAi.ts`
6. Aplicar migration no Supabase SQL Editor + reiniciar API server
