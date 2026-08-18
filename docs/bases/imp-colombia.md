# Base: Importação Colômbia (`IMP_COLOMBIA`)

> Base dedicada de importação — padrão das IMP (importador + fornecedor + origem). Nomes de país em português.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"IMP_COLOMBIA"` |
| Direção | Importação (Colômbia = destino) |
| Origem dos dados | Alfândega colombiana (DIAN) |
| Coluna de produto | `"TIPO"` |
| Entidade principal do Pareto | `"IMPORTADOR"` |
| Dimensão padrão da IA | `importador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"FOB U$S"` | text → `_mkt_num` |
| Volume | `"CXS - 9L"` (**com espaços**) | `_mkt_num` |
| Ano | `"ANO"` | integer direto |
| Mês | `"MES"` (sem acento) | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(CXS-9L)` | USD/C9L |

## RPCs

`market_ai_pareto_imp_colombia` · `market_ai_aggregates_imp_colombia` · `market_ai_filtered_imp_colombia` · `market_ai_distinct_tipos_imp_colombia`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `importador` | `"IMPORTADOR"` |
| `fornecedor` | `"FORNECEDOR"` (empresa exportadora de origem) |
| `pais_origem` | `"PAIS ORIGEM"` |
| `tipo` | `"TIPO"` |
| `segmento` | `"SEG FOB"` |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de importadores colombianos
- De onde a Colômbia importa (Chile, Argentina, Espanha…)
- Fornecedores (exportadores de origem) que abastecem o mercado
- Mix de tipos e segmentos de preço, cruzamentos

## O que esta base NÃO responde

- Marca/rótulo (só IMP_EQUADOR e IMP_PERU têm dimensão marcas)
- Cor do vinho (só IMP_REPDOMINICANA tem)
- Uva, safra, canal de venda
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Importadores e fornecedores (empresas): só share% — sem valores absolutos.
3. Ranking por volume → rank_by="volume", dimension="importador".
4. Preço médio só quando perguntado.
5. "De qual país é X?" → get_cross_dimension_data(filter_dim="importador", filter_val=X, target_dim="pais_origem").

## Armadilhas conhecidas

- `"CXS - 9L"` tem espaços ao redor do hífen — igual Panamá/Rep. Dominicana, diferente de Peru (`"CX - 9L"`) e México (`"CXS-9L"`).
- FOB grafado `"FOB U$S"` (padrão das IMP) — inverso das EXP (`"U$S FOB"`).
- A coluna de mês (`"MES"`) guarda código de letra, não nome por extenso.
