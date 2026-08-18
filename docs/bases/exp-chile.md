# Base: Exportação Chile (`EXP_CHILE`)

> Única base com schema completamente em inglês. Única EXP com uva e cor. Nomes de país em inglês.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"EXP_CHILE"` |
| Direção | Exportação (Chile = origem) |
| Origem dos dados | Alfândega chilena (ProChile / Aduanas) |
| Coluna de produto | `"TYPE"` (**inglês**; valores `WINE` / `SPARKLING`) |
| Entidade principal do Pareto | `"EXPORTER"` |
| Dimensão padrão da IA | `exportador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |
| Nomes de país | armazenados em **inglês** |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"U$S FOB"` | text → `_mkt_num` |
| Volume | `"C9L"` | `_mkt_num` |
| Ano | `"YER"` (grafia da fonte — não "YEAR") | text → cast tolerante |
| Mês | `"MONTH"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(C9L)` | USD/C9L |

⚠️ Filtro de período dentro do RPC (`PERIOD_COLUMN = ""`).

## RPCs

`market_ai_pareto_exp_chile` · `market_ai_aggregates_exp_chile` · `market_ai_filtered_exp_chile` · `market_ai_distinct_tipos_exp_chile`

## Dimensões que a IA enxerga

| Dimensão | Coluna física | Valores |
|---|---|---|
| `exportador` | `"EXPORTER"` | — |
| `pais_destino` | `"DESTINATION"` | em inglês |
| `tipo` | `"TYPE"` | `WINE` / `SPARKLING` |
| `segmento` | `"VALUE SEGMENTATION"` | — |
| `uva` | `"GRAPE"` | **única EXP com uva** |
| `cor` | `"COLOR"` | `RED` / `ROSE` / `WORT` (Red é **cor**, não tipo) |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de exportadores chilenos (Concha y Toro, San Pedro, etc.)
- Destinos da exportação chilena
- Mix por uva/cepa e por cor — diferencial desta base
- Segmentação de valor, cruzamentos combinados

## O que esta base NÃO responde

- Marca/rótulo individual — a entidade é a empresa exportadora
- Formato de garrafa (só EXP_ARGENTINA tem)
- Séries mensais detalhadas / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Valores de dimensão retornam em inglês (`RED`, `WINE`, `SPARKLING`) — traduzir naturalmente no idioma da resposta, mas usar o valor EXATO em inglês como filtro nas chamadas.
3. Exportadores: só share% — sem valores absolutos.
4. Ranking por volume → rank_by="volume", dimension="exportador".
5. Preço médio só quando perguntado.
6. Nome de país é passado em português; o servidor normaliza para inglês.

## Armadilhas conhecidas

- `"YER"` é o nome real da coluna de ano — não "corrigir" para "YEAR".
- Todas as colunas dimensionais em inglês — não misturar com nomes PT de outras tabelas.
- Meses na coluna `"MONTH"` são código de letra — `_mkt_mes` decodifica.
- `RED` é valor de **cor** (`"COLOR"`), não de tipo (`"TYPE"` só tem `WINE`/`SPARKLING`).
