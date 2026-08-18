# Base: Importação República Dominicana (`IMP_REPDOMINICANA`)

> Única IMP dedicada com dimensão **Cor** (case misto: "Cor"). Nomes de país em português.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"IMP_REPDOMINICANA"` (slug do roteador: `rep-dominicana+importacao`) |
| Direção | Importação (Rep. Dominicana = destino) |
| Origem dos dados | Alfândega dominicana (DGA) |
| Coluna de produto | `"TIPO"` |
| Entidade principal do Pareto | `"IMPORTADOR"` |
| Dimensão padrão da IA | `importador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"FOB U$S"` | text → `_mkt_num` |
| Volume | `"CXS - 9L"` (com espaços) | `_mkt_num` |
| Ano | `"ANO"` | text → cast tolerante |
| Mês | `"MÊS"` | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(CXS-9L)` | USD/C9L |

## RPCs

`market_ai_pareto_imp_repdominicana` · `market_ai_aggregates_imp_repdominicana` · `market_ai_filtered_imp_repdominicana` · `market_ai_distinct_tipos_imp_repdominicana`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `importador` | `"IMPORTADOR"` |
| `fornecedor` | `"FORNECEDOR"` |
| `pais_origem` | `"PAIS ORIGEM"` |
| `tipo` | `"TIPO"` |
| `cor` | `"Cor"` ⚠️ case misto — **exclusiva desta IMP** |
| `segmento` | `"SEG FOB"` |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de importadores dominicanos
- Origens (Espanha, Chile, França, Itália…)
- **Mix por cor** (tinto/branco/rosé) — diferencial desta base
- Fornecedores, tipos, segmentos, cruzamentos

## O que esta base NÃO responde

- Marca/rótulo (só IMP_EQUADOR e IMP_PERU), uva, formato de garrafa
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Empresas: só share%.
3. Ranking por volume → rank_by="volume", dimension="importador".
4. "Quais cores X importa?" → get_cross_dimension_data(filter_dim="importador", target_dim="cor").
5. Preço médio só quando perguntado.

## Armadilhas conhecidas

- `"Cor"` em case misto no meio de colunas MAIÚSCULAS — `"COR"` sem aspas exatas falha silenciosamente.
- Nome da tabela longo — atenção ao sufixo `repdominicana` nas RPCs (sem separador).
- A coluna de mês (`"MÊS"`) guarda código de letra, não nome por extenso.
