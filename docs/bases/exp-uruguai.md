# Base: Exportação Uruguai (`EXP_URUGUAI`)

> Base dedicada mais simples — 4 dimensões, schema regular. Nomes de país em português.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"EXP_URUGUAI"` |
| Direção | Exportação (Uruguai = origem) |
| Origem dos dados | Alfândega uruguaia (INAVI) |
| Coluna de produto | `"TIPO"` (valores `WINE` / `SPARKLING`) |
| Entidade principal do Pareto | `"Exportador"` |
| Dimensão padrão da IA | `exportador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"U$S FOB"` | text → `_mkt_num` |
| Volume | `"C9L"` | `_mkt_num` |
| Ano | `"ANO"` | integer direto |
| Mês | `"MÊS"` (com acento) | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(C9L)` | USD/C9L |

## RPCs

`market_ai_pareto_exp_uruguai` · `market_ai_aggregates_exp_uruguai` · `market_ai_filtered_exp_uruguai` · `market_ai_distinct_tipos_exp_uruguai`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `exportador` | `"Exportador"` (case misto) |
| `pais_destino` | `"País de Destino"` |
| `tipo` | `"TIPO"` |
| `segmento` | `"SEG. PREÇO"` (ponto + acento) |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de exportadores uruguaios
- Destinos da exportação (Brasil é tipicamente o maior)
- Mix de tipos e segmentos de preço
- Cruzamentos entre as 4 dimensões

## O que esta base NÃO responde

- Uva (Tannat etc. não é dimensão aqui — só EXP_CHILE tem uva)
- Marca/rótulo, formato de garrafa, cor
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Exportadores: só share% — sem valores absolutos.
3. Ranking por volume → rank_by="volume", dimension="exportador".
4. Preço médio só quando perguntado explicitamente.
5. Se pedirem uva: "Esta base não inclui dados por cepa. As dimensões disponíveis são: exportador, país de destino, tipo e segmento de preço."

## Armadilhas conhecidas

- `"SEG. PREÇO"` tem ponto E acento — grafias parecidas nas outras bases são colunas diferentes.
- Case misto em `"Exportador"` e `"País de Destino"`.
- A coluna de mês (`"MÊS"`) guarda código de letra, não nome por extenso.
