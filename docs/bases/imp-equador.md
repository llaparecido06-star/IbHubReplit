# Base: Importação Equador (`IMP_EQUADOR`)

> IMP com dimensão de marcas — e uma coluna de segmento com nome herdado da fonte. Nomes de país em português.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `"IMP_EQUADOR"` |
| Direção | Importação (Equador = destino) |
| Origem dos dados | Alfândega equatoriana (SENAE) |
| Coluna de produto | `"TIPO"` |
| Entidade principal do Pareto | `"IMPORTADOR"` |
| Dimensão padrão da IA | `importador` |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Faturamento | `"FOB U$S"` | text → `_mkt_num` |
| Volume | `"C9L"` | `_mkt_num` |
| Ano | `"ANO"` | integer direto |
| Mês | `"MES"` (sem acento) | código de letra → `_mkt_mes` |
| Preço médio | `SUM(FOB) / SUM(C9L)` | USD/C9L |

## RPCs

`market_ai_pareto_imp_equador` · `market_ai_aggregates_imp_equador` · `market_ai_filtered_imp_equador` · `market_ai_distinct_tipos_imp_equador`

## Dimensões que a IA enxerga

| Dimensão | Coluna física |
|---|---|
| `importador` | `"IMPORTADOR"` |
| `fornecedor` | `"FORNECEDOR"` |
| `pais_origem` | `"ORIGEM"` ⚠️ (não `"PAIS ORIGEM"`) |
| `tipo` | `"TIPO"` |
| `marcas` | `"MARCA"` — marca/produtora do vinho |
| `segmento` | `"SEG PREÇO - VINA SAN PEDRO"` ⚠️ (nome interno — nunca exibir) |

## Ferramentas da IA

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_last_period`

## O que esta base responde

- Ranking de importadores equatorianos
- Origens (Chile domina tipicamente)
- **Marcas/produtoras** — diferencial junto com IMP_PERU
- Fornecedores, tipos, segmentos, cruzamentos

## O que esta base NÃO responde

- Cor do vinho, uva, formato de garrafa
- Séries mensais / YoY avançado → sugerir base Brasil ou Global

## Regras de resposta específicas

1. **Idioma português por padrão** — muda apenas se a mensagem atual do usuário estiver em outro idioma.
2. Empresas (importador, fornecedor, marcas): só share%.
3. Ranking por volume → rank_by="volume", dimension="importador".
4. O nome da coluna de segmento ("SEG PREÇO - VINA SAN PEDRO") é artefato da fonte — **nunca expor esse nome ao usuário**; falar apenas "segmento de preço".
5. Preço médio só quando perguntado.

## Armadilhas conhecidas

- Coluna de origem chama-se `"ORIGEM"` — todas as outras IMP usam `"PAIS ORIGEM"`. Erro comum ao copiar RPC de outra base.
- O nome da coluna de segmento contém o nome de um player (Viña San Pedro) — é herança da planilha da fonte, não significa que o segmento se aplique só a esse player.
- A coluna de mês (`"MES"`) guarda código de letra, não nome por extenso.
