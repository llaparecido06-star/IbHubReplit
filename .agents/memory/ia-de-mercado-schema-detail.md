---
name: IA de Mercado — Schema Detalhado das Tabelas Supabase
description: Nomes exatos de colunas, tipos SQL, casts necessários e RPCs de cada tabela da IA de Mercado. Consultar antes de escrever qualquer query ou RPC.
---

## Nomenclatura exata da coluna C9L por tabela

| Tabela | Coluna C9L |
|---|---|
| `market_brasil_imports` | `"C9L"` |
| `EXP_BRASIL` | `"CX-9L"` |
| `EXP_ARGENTINA` | `"C9L"` |
| `EXP_CHILE` | `"C9L"` |
| `EXP_URUGUAI` | `"C9L"` |
| `IMP_COLOMBIA` | `"CXS - 9L"` (com espaços) |
| `IMP_EQUADOR` | `"C9L"` |
| `IMP_MEXICO` | `"CXS-9L"` (sem espaços) |
| `IMP_PANAMA` | `"CXS - 9L"` (com espaços) |
| `IMP_PERU` | `"CX - 9L"` (sem S!) |
| `IMP_REPDOMINICANA` | `"CXS - 9L"` |
| `market_global` | `"CX9L"` (numérico direto, sem traço) |

## market_brasil_imports — guia completo de colunas (verificado pelo dono dos dados)

| Coluna | Tipo | Significado | Usar? |
|---|---|---|---|
| ID | bigint | interno | ❌ ignorar |
| ANO | bigint | ano | ✅ |
| MÊS | text | A=JAN..L=DEZ | ✅ (decodificar) |
| DESCRICAO_NCM | text | Vinho / Espumante / Champagne | ✅ produto |
| PAIS ORIGEM | text | País de origem | ✅ |
| PAIS AQUISICAO | text | — | ❌ ignorar |
| CONTINENTE | text | Continente | ✅ |
| DESCRICAO DETALHADA DO PRODUTO | text | — | ❌ ignorar |
| FOB US$ | numeric | Valor FOB em dólares | ✅ |
| LITRO / GF | numeric | Tamanho da garrafa (ex: 0.75) | ✅ |
| GARRAFAS | numeric | Quantidade de garrafas | ✅ |
| LITRO TOTAL | numeric | Litros totais | ✅ |
| C9L | numeric | Volume em Caixas de 9 Litros | ✅ |
| US$/C9L | numeric | Preço médio (pré-calculado) | ❌ ignorar (preferir FOB/C9L calculado) |
| SEG PREÇO FOB / C9L | text | Segmento de preço | ✅ |
| SEG | text | low price / entry level / premium / super premium | ✅ |
| UVA | text | Uva — só disponível em vinhos da América do Sul | ✅ (AS only) |
| TIPO | text | Tinto / Rosé / Branco | ✅ |
| MARCA COMPLETA | text | Rótulo — o que o consumidor vê (dim="rotulo") | ✅ |
| MARCA RELATORIO | text | Exportador / Produtor / Fabricante (dim="marca") | ✅ |
| PROVÁVEL DISTRIBUIDOR | text | Importador / Distribuidor (dim="distribuidor") | ✅ |
| DISTRIBUIÇÃO | text | Canal: supermercado / distribuidor / VCT / .com | ✅ |
| REGIAO | text | Região vinícola — só disponível em vinhos da Europa | ✅ (EU only) |
| SUBREGIAO | text | Sub-região — disponível em alguns vinhos | ✅ (parcial) |
| TIPO ESPUMANTES | text | Tipo do espumante (Brut, Demi-sec…) | ✅ |

**Regra geral:** valores "-" ou vazios → tratar como "outros" ou vazio, nunca exibir literalmente.

### Distinção crítica de entidade
- `MARCA RELATORIO` = quem **produz/exporta** (o fabricante) → dim lógico `"produtor"` (servidor converte para "marca" no RPC)
- `MARCA COMPLETA` = o **rótulo** que o consumidor vê → dim lógico `"rotulo"` OU `"marca"` (servidor redireciona "marca"→"rotulo" para brasil_imports)
- `PROVÁVEL DISTRIBUIDOR` = quem **importa/distribui** no Brasil → dim lógico `"distribuidor"`

**Regra server-side (market_brasil_imports):** "marca" → "rotulo" (MARCA COMPLETA); "produtor" → "marca" (MARCA RELATORIO). Isso garante que qualquer query de "marcas de vinho" sempre retorne os rótulos certos, independente do que o modelo chamar.

### Disponibilidade condicional de colunas
- `UVA`: só preenchida em vinhos da **América do Sul**
- `REGIAO` / `SUBREGIAO`: só preenchidas em vinhos da **Europa**
- `TIPO ESPUMANTES`: só preenchida em espumantes/champagnes

### Denominações vinícolas europeias
`TIPO` aceita somente a cor do vinho (`TINTO`, `BRANCO`, `ROSE`). Nomes como
Brunello e Chablis devem filtrar `SUBREGIAO` e então ranquear `ROTULO`, junto
com o país de origem correspondente.

**Why:** Interpretá-los como `TIPO` gera um recorte plausível, mas vazio, pois
esses termos são denominações/sub-regiões na base.

**How to apply:** Para “vinhos italianos de Brunello”, use país `ITALIA` +
sub-região `BRUNELLO`; para “vinhos franceses de Chablis”, use `FRANCA` +
`CHABLIS`. Nunca enviar Brunello/Chablis como valor de `TIPO`.

### Colunas métricas para market share
- Volume: `"C9L"` (caixas de 9L) ← principal
- Valor: `"FOB US$"` ← secundário
- Quantidade física: `"GARRAFAS"` ou `"LITRO TOTAL"`

### Colunas a ignorar sempre
`ID`, `PAIS AQUISICAO`, `DESCRICAO DETALHADA DO PRODUTO`, `US$/C9L`

### RPCs disponíveis
`_series`, `_trending`, `_opportunities`, `_cross`, `_entity_rank`, `_seasonality`, `_avg_price`, `market_brasil_imports_filtered`

## EXP_ARGENTINA — atenções
- `"U$S FOB"` é TEXT com vírgula decimal → `REPLACE(col,',','.')::numeric`
- `"ANO"` é TEXT podendo conter `"L - DEC"` → `NULLIF(TRIM())::int`
- `"País de Destino"` (com acento e maiúscula)
- `"SEG PREÇO"` (com acento)

## EXP_CHILE — schema em inglês
- `"TYPE"` (produto), `"EXPORTER"` (entidade), `"DESTINATION"` (destino), `"YER"` (ano — não "YEAR")
- `"VALUE SEGMENTATION"`, `"GRAPE"`, `"COLOR"`

## IMP_MEXICO — três pontos críticos
- CIF não FOB: `"U$S CIF"`
- Case misto: `"Tipo"`, `"Ano"`, `"Importador"`, `"Fornecedor"`, `"Mês"` (tudo inicial maiúscula)
- `"País de Orígen"` (acento em Orígen!)
- `"Ano"` é text → `NULLIF(TRIM())::int`

## IMP_EQUADOR — diferença da coluna de origem
- País de origem chama-se `"ORIGEM"` (não `"PAIS ORIGEM"` como as outras)

## IMP_REPDOMINICANA — coluna extra
- `"Cor"` (C maiúsculo) — única tabela IMP com essa coluna

## wine_imports — coluna de direção
- `tipo_operacao`: `"IMPORTACAO"` ou `"EXPORTACAO"` — usado junto com `pais_de_origem`
- Sem FOB/C9L/Ano confiáveis — apenas catálogo de marcas

## market_global — TABELA NÃO IMPLEMENTADA (gap)
- Dados financeiros globais de 62+ países, pré-normalizados
- `"país base"` — filtro por país base da análise
- `"IMP/EXP"` — `"IMPORTACAO"` ou `"EXPORTACAO"`
- `"ANO"` (text/int), `"DATA"` (YYYYMM integer)
- `"Código HTS"` — filtro de produto (equivalente ao NCM)
- `"País de Origem"` — dimensão geográfica
- `"FOB US$"` numeric (sem cast), `"CX9L"` numeric (sem cast) — JÁ PRÉ-PROCESSADOS
- RPCs: `market_global_pareto`, `market_global_filtered`, `market_global_time_series`, `market_global_world_ranking`, `market_global_world_time_series`, `market_global_entity_rank`, `market_global_last_period`
- **A opção "Global" do wizard deve usar esta tabela — NÃO wine_imports**

## Colunas de MÊS são codificadas por letra
- Formato: `"A - JAN"`..`"L-DEZ"` (A=1..L=12), NÃO numérico — `::int` quebra e `_mkt_num` extrai lixo
- Decodificar: `ascii(upper(trim(col))) - 64` (helpers `_mg_mes`/`_mkt_mes` em v144/v145)
- Colunas por tabela: market_global/brasil/URUGUAI/PANAMA/PERU/REPDOM `"MÊS"`; EXP_BRASIL/COLOMBIA/EQUADOR `"MES"`; MEXICO `"Mês"`; CHILE `"MONTH"` (ano `"YER"`); ARGENTINA usa `"Data"` (contém "F - JUN")
- Ordenar a coluna de mês desc (texto) dá o último mês corretamente (letra ordena igual ao mês)

## Idioma dos nomes de país varia por base
- Inglês: EXP_ARGENTINA, EXP_CHILE, IMP_MEXICO, IMP_PERU ("BRAZIL", "GERMANY", "SPAIN", "U.S.A"; Argentina usa "UNITED STATES")
- Português: todas as demais ("BRASIL", "ALEMANHA", "ESTADOS UNIDOS")
- Tipos também variam: ARG tipo="BULK/...", URU tipo="WINE/SPARKLING" (inglês)
- Servidor normaliza filtros geográficos por tabela (normalizeGeoValue em marketAi.ts)
- market_global tem células "-" e números multi-ponto ("2.463.67200") → casts precisam ser tolerantes (_mg_num/_mg_int, v146)

## Padrão de cast numérico em RPCs
```sql
-- Geral (possível vírgula decimal):
COALESCE(NULLIF(TRIM(REPLACE(col::text, ',', '.')), '')::numeric, 0)

-- EXP_BRASIL (com ponto de milhar):
REGEXP_REPLACE(REPLACE(REPLACE(COALESCE(NULLIF(TRIM(col::text),''),'0'),'.',''),',','.'), '[^0-9.]','','g')::numeric

-- Ano com lixo:
NULLIF(TRIM(col::text), '')::int
```

## Tabelas de app
- `market_ai_sessions`: id uuid, user_id, filtros jsonb, created_at
- `market_ai_messages`: id uuid, session_id, role ('user'|'assistant'), content, created_at
- `market_ai_missed_searches`: id, user_id (nullable), produto, pais, direcao, periodo, created_at
- `ai_ia_credits`: user_id PK, credits_remaining (default 5), credits_total (default 5), period_start, updated_at

## market_brasil_retail — colunas reais (verificado 2026-08-18)
`"PAIS DE ORIGEM"` (não "PAIS ORIGEM"), `"NAC / IMP"` (com espaços), `"PRECO RETAIL"` (não "PREÇO MEDIO"), `"SEG PRECO RETAIL"` (não "SEGMENTO"), `"GARRAFAS"` (não "QTD ITENS"), `"TAM. EMBALAGEM"`, `"FINO / MESA"`. Base sem período (sem ano/mês). Única base SEM market share — só preço médio (PRECO RETAIL = valor pago pelo varejista ÷ garrafas). get_retail_stats agrega no servidor com `.limit(1000)` — amostra, não a tabela toda.

> ATUALIZAÇÃO: get_retail_stats agora agrega no banco via RPC market_retail_stats (v147), com fallback paginado .range() ordenado por id; lição durável: PostgREST corta em 1000 linhas/request silenciosamente — agregue no banco ou pagine com ordenação estável.

## Roteamento de tools para market_brasil_imports

**`get_cross_dimension_data` DEVE redirecionar para `get_filtered_data` (caminho RPC).**
`queryFilteredData` direto não aplica o dmap → coluna "IMPORTADOR" não existe → erro silencioso retorna top N global sem filtro.
Fix: em `dispatchTool`, brasil_imports vai para `dispatchTool("get_filtered_data", ...)`.

**`importador` é alias de `distribuidor`** — ambos mapeiam para `"PROVÁVEL DISTRIBUIDOR"`.
O modelo às vezes usa `filter_dim="importador"` (linguagem natural). Sem o alias no dmap, o filtro é ignorado silenciosamente e toda consulta retorna os mesmos top N globais independente do importador.
Normalização server-side: `importador → distribuidor` antes do RPC. Alias SQL: v150.

## Normalização de espaços em MARCA COMPLETA

`regexp_replace(trim(col), '\s+', ' ', 'g')` obrigatório no SELECT da RPC antes do GROUP BY.
Sem isso "MARCA  DUPLO" e "MARCA DUPLO" agrupam como entidades distintas com shares separados.
v149 aplica à `market_brasil_imports_filtered`. v150+ aplica às outras RPCs da mesma tabela.
