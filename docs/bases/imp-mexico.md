# Base: Importação México (`IMP_MEXICO`)

> A IMP mais atípica: usa **CIF** (não FOB), colunas em case misto, ano em text e nomes de país em inglês.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"IMP_MEXICO"` |
| Direção | Importação (México = destino) |
| Origem dos dados | Alfândega mexicana (SAT/ANAM) |
| Coluna de produto | `"Tipo"` (case misto) |
| Entidade principal do Pareto | `"Importador"` |
| Dimensão padrão da IA | `importador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |
| Nomes de país | armazenados em **inglês** |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Valor | `"U$S CIF"` ⚠️ **CIF, não FOB** | text → `_mkt_num` |
| Volume | `"CXS-9L"` (**sem espaços**) | `_mkt_num` |
| Ano | `"Ano"` | **text** → cast tolerante no RPC |
| Mês | `"Mês"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(CIF) / SUM(CXS-9L)` | **USD CIF**/C9L (`precoFormula` em `marketAiBaseInfo.ts`) |

⚠️ Esta base **não tem FOB**. O valor é sempre CIF (inclui frete + seguro). Filtro de período dentro do RPC (`PERIOD_COLUMN = ""`), pois `"Ano"` é text.

> ⚠️ Grafias de coluna variam entre fontes internas. A referência de cobertura (`COVERAGE_CFG`) usa `"Ano"`/`"Mês"`. Confirme sempre a grafia exata no banco antes de escrever/alterar uma RPC (o segmento aparece como `"SEG VSP"` no mapa de bases).

## RPCs

`market_ai_pareto_imp_mexico` · `market_ai_aggregates_imp_mexico` · `market_ai_filtered_imp_mexico` · `market_ai_distinct_tipos_imp_mexico`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `importador` | `"Importador"` |
| `fornecedor` | `"Fornecedor"` |
| `pais_origem` | `"País de Orígen"` |
| `tipo` | `"Tipo"` |
| `segmento` | `"SEG VSP"` |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de importadores mexicanos
- Origens (Espanha, Chile, França, Itália…)
- Fornecedores, tipos, segmentos e cruzamentos

## O que esta base NÃO responde

- Marca/rótulo, cor, uva
- **FOB** — esta base só tem CIF
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. **Valores são CIF** — ao falar de preços, dizer "preço CIF" e nunca comparar diretamente com preços FOB de outras bases sem a ressalva (CIF inclui frete + seguro, tende a ser maior).
3. Empresas: só share%.
4. Ranking por volume → rank_by="volume", dimension="importador".
5. Preço médio só quando perguntado.
6. Nome de país é passado em português; o servidor normaliza para inglês.

## Armadilhas conhecidas

- Única base cujo valor financeiro é **CIF** — copiar cast/nome de coluna de outra IMP quebra a RPC.
- Case misto em todas as colunas (`"Importador"`, `"País de Orígen"`, `"Tipo"`, `"Ano"`, `"Mês"`) — aspas duplas obrigatórias com grafia exata.
- `"CXS-9L"` sem espaços — Colômbia/Panamá/RD usam `"CXS - 9L"` com espaços.
- `"Ano"` text: nunca filtrar direto com `.eq("Ano", 2024)` numérico.
- A coluna de mês (`"Mês"`) guarda código de letra, não nome por extenso.
