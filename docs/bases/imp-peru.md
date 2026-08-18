# Base: Importação Peru (`IMP_PERU`)

> IMP com dimensão de marcas e a grafia mais traiçoeira de volume: `"CX - 9L"`. Nomes de país em inglês.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"IMP_PERU"` |
| Direção | Importação (Peru = destino) |
| Origem dos dados | Alfândega peruana (SUNAT) |
| Coluna de produto | `"TIPO"` |
| Entidade principal do Pareto | `"IMPORTADOR"` |
| Dimensão padrão da IA | `importador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |
| Nomes de país | armazenados em **inglês** |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"FOB U$S"` | text → `_mkt_num` |
| Volume | `"CX - 9L"` ⚠️ (**CX singular** + espaços) | `_mkt_num` |
| Ano | `"ANO"` | integer direto |
| Mês | `"MÊS"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(CX-9L)` | USD/C9L |

## RPCs

`market_ai_pareto_imp_peru` · `market_ai_aggregates_imp_peru` · `market_ai_filtered_imp_peru` · `market_ai_distinct_tipos_imp_peru`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `importador` | `"IMPORTADOR"` |
| `fornecedor` | `"FORNECEDOR"` |
| `pais_origem` | `"PAIS ORIGEM"` |
| `tipo` | `"TIPO"` |
| `marcas` | `"MARCA"` |
| `segmento` | `"SEG US$ / CX 9L"` |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de importadores peruanos
- Origens (Chile e Argentina dominam tipicamente)
- **Marcas/produtoras** — diferencial junto com IMP_EQUADOR
- Fornecedores, tipos, segmentos, cruzamentos

## O que esta base NÃO responde

- Cor, uva, formato de garrafa
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Empresas (importador, fornecedor, marcas): só share%.
3. Ranking por volume → rank_by="volume", dimension="importador".
4. "Quais marcas X importa?" → get_cross_dimension_data(filter_dim="importador", target_dim="marcas").
5. Preço médio só quando perguntado.
6. Nome de país (origem) é passado em português; o servidor normaliza para inglês.

## Armadilhas conhecidas

- `"CX - 9L"` (CX singular) é exclusivo do Peru — Colômbia/Panamá/RD usam `"CXS - 9L"`, México `"CXS-9L"`, EXP_BRASIL `"CX-9L"`. Grafia errada = coluna inexistente.
- Nomes de país em inglês na tabela (não confundir com bases em português).
- A coluna de mês (`"MÊS"`) guarda código de letra, não nome por extenso.
