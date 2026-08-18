# Base: Exportação Argentina (`EXP_ARGENTINA`)

> Base dedicada. Coluna de ano suja (text com lixo). Nomes de país armazenados em inglês.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"EXP_ARGENTINA"` |
| Direção | Exportação (Argentina = origem) |
| Origem dos dados | Alfândega argentina (INAL/SENASA) |
| Coluna de produto | `"TIPO"` (valores tipo `BULK...`) |
| Entidade principal do Pareto | `"Exportador"` |
| Dimensão padrão da IA | `exportador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |
| Nomes de país | armazenados em **inglês**; **EUA = `"UNITED STATES"`** (não "U.S.A") |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"U$S FOB"` | **text** → `_mkt_num` (vírgula decimal em alguns registros) |
| Volume | `"C9L"` | `_mkt_num` |
| Ano | `"ANO"` | **text com lixo** (ex: `"L - DEC"`) → cast tolerante no RPC |
| Mês | `"Data"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(C9L)` | USD/C9L |

⚠️ **Filtro de período é feito DENTRO do RPC** — `PERIOD_COLUMN = ""` no roteador JS, porque `"ANO"` não é confiável para filtro direto via Supabase client.

## RPCs

`market_ai_pareto_exp_argentina` · `market_ai_aggregates_exp_argentina` · `market_ai_filtered_exp_argentina` · `market_ai_distinct_tipos_exp_argentina`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `exportador` | `"Exportador"` (case misto) |
| `pais_destino` | `"País de Destino"` |
| `tipo` | `"TIPO"` |
| `segmento` | `"SEG PREÇO"` (com acento) |
| `garrafa` | `"GARRAFA"` — volume em litros (0,750 = 750ml) — **única EXP com esta dimensão** |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de exportadores argentinos (Catena, Trivento, etc.)
- Destinos da exportação argentina
- Mix de tipos, segmentos de preço, formatos de garrafa
- Cruzamentos ("exportadores de tinto para o Brasil")

## O que esta base NÃO responde

- Uva/cepa — não existe nesta tabela (só EXP_CHILE tem)
- Marca/rótulo individual — a entidade é a empresa exportadora
- Séries mensais detalhadas / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver claramente em outro idioma, voltando ao português em seguida.
2. Ranking por volume → rank_by="volume", dimension="exportador"; nunca misturar com faturamento.
3. Exportadores (empresas): só share% — nunca FOB/CX9L absolutos.
4. Preço médio só quando perguntado explicitamente.
5. Nome de país (destino/EUA) é passado em português; o servidor normaliza para inglês (EUA → `"UNITED STATES"`).
6. Se pedirem uva: "Esta base não inclui dados por cepa. As dimensões disponíveis são: exportador, país de destino, tipo, segmento de preço e formato de garrafa."

## Armadilhas conhecidas

- `"ANO"` como text pode quebrar qualquer cast ingênuo — sempre cast tolerante.
- FOB grafado `"U$S FOB"` (ordem invertida vs `"FOB U$S"` das IMP).
- Case misto em `"Exportador"` e `"País de Destino"` — respeitar exatamente no SQL.
- A coluna de mês chama-se `"Data"` — não `"MES"` — e guarda código de letra.
- Nomes de país em inglês na tabela (não confundir com bases em português).
