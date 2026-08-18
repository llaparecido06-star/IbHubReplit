# Base: Importação Panamá (`IMP_PANAMA`)

> IMP padrão, schema regular — espelho da Colômbia. Nomes de país em português.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"IMP_PANAMA"` |
| Direção | Importação (Panamá = destino) |
| Origem dos dados | Alfândega panamenha (ANA) |
| Coluna de produto | `"TIPO"` |
| Entidade principal do Pareto | `"IMPORTADOR"` |
| Dimensão padrão da IA | `importador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"FOB U$S"` | text → `_mkt_num` |
| Volume | `"CXS - 9L"` (com espaços) | `_mkt_num` |
| Ano | `"ANO"` | integer direto |
| Mês | `"MÊS"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(CXS-9L)` | USD/C9L |

## RPCs

`market_ai_pareto_imp_panama` · `market_ai_aggregates_imp_panama` · `market_ai_filtered_imp_panama` · `market_ai_distinct_tipos_imp_panama`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `importador` | `"IMPORTADOR"` |
| `fornecedor` | `"FORNECEDOR"` |
| `pais_origem` | `"PAIS ORIGEM"` |
| `tipo` | `"TIPO"` |
| `segmento` | `"SEG FOB"` |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de importadores panamenhos
- Origens da importação (Chile, Espanha, França…)
- Fornecedores, tipos, segmentos de preço, cruzamentos
- Nota: Panamá é hub de reexportação (Zona Livre de Colón) — volumes podem exceder o consumo local

## O que esta base NÃO responde

- Marca/rótulo, cor, uva, formato de garrafa
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Empresas: só share%.
3. Ranking por volume → rank_by="volume", dimension="importador".
4. Preço médio só quando perguntado.

## Armadilhas conhecidas

- Schema idêntico ao da Colômbia — o risco é justamente esse: conferir se a RPC aponta para `"IMP_PANAMA"` e não para a tabela copiada.
- `"CXS - 9L"` com espaços ao redor do hífen.
- A coluna de mês (`"MÊS"`) guarda código de letra, não nome por extenso.
