# Base: Exportação Brasil (`EXP_BRASIL`)

> Base dedicada de exportação brasileira. Única EXP sem dimensão de exportador individual.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"EXP_BRASIL"` (case-sensitive, aspas duplas obrigatórias) |
| Direção | Exportação (Brasil = origem) |
| Origem dos dados | Alfândega brasileira (MDIC) |
| Coluna de produto | `"TIPO"` (VINHO / ESPUMANTES / MOSTO) |
| Entidade principal do Pareto | `"DESTINO"` (país de destino) |
| Dimensão padrão da IA | `pais_destino` |
| Idioma padrão | Português |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"FOB U$S"` | numeric via `_mkt_num` |
| Volume | `"CX-9L"` | `_mkt_num` |
| Ano | `"ANO"` | integer direto |
| Mês | `"MES"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(CX-9L)` | USD/C9L ponderado |

⚠️ FOB com ponto de milhar é tratado pelo cast tolerante `_mkt_num` (v145): remove pontos de milhar, converte vírgula decimal, lixo → 0.

## RPCs

`market_ai_pareto_exp_brasil` · `market_ai_aggregates_exp_brasil` · `market_ai_filtered_exp_brasil` · `market_ai_distinct_tipos_exp_brasil`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `pais_destino` | `"DESTINO"` |
| `tipo` | `"TIPO"` |
| `segmento` | `"SEG PRECO"` |
| `estado` | `"ESTADO"` (estado brasileiro de embarque) |
| `porto` | `"PORTO"` (porto de saída) |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Para quais países o Brasil exporta (ranking por valor ou volume)
- Mix de tipos por destino ("o que o Paraguai compra do Brasil?")
- Segmentos de preço da exportação brasileira
- De quais estados sai a exportação, por quais portos
- Recortes por ano, trimestre e semestre (mes/mes_fim)

## O que esta base NÃO responde — responder sem chamar ferramenta

- **Marca / rótulo / produtora** → "A base de exportação do Brasil não tem dados por marca. As dimensões disponíveis são: países de destino, tipo de vinho, segmento de preço, estado de embarque e porto de saída."
- **Importador / comprador específico** → redirecionar para pais_destino.
- **Exportador individual** → não existe na EXP_BRASIL (somente EXP_ARGENTINA, EXP_CHILE etc.). Informar isso.
- Séries mensais detalhadas / YoY avançado → sugerir a base Brasil ou Global.

## Regras de resposta específicas

1. Ranking por volume → `get_filtered_data(rank_by="volume", dimension="pais_destino")` — resultado em CX9L, nunca chamar de "faturamento".
2. Preço médio (do cabeçalho Pareto) só quando o usuário perguntar explicitamente sobre preço.
3. Composição multi-entidade ("tipos por estado") → get_market_data (top N) + get_cross_dimension_data por entidade do top 3–5.
4. Segmento usado como filtro deve ser o valor EXATO retornado pela ferramenta.
5. Idioma português por padrão. Terminar com o anchor `💡 Explore também:` + 3 perguntas numeradas terminadas em "?".
6. Nome de país de destino é passado em português; o servidor normaliza para o valor da tabela.

## Armadilhas conhecidas

- Nome da tabela é case-sensitive — `exp_brasil` sem aspas quebra a query.
- FOB grafado `"FOB U$S"` — diferente de `"U$S FOB"` (Argentina/Chile/Uruguai) e `"FOB US$"` (brasil_imports).
- `"CX-9L"` com hífen — não confundir com `"C9L"` nem `"CXS - 9L"`.
- A coluna de mês (`"MES"`) guarda código de letra, não nome por extenso.
