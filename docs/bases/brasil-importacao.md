# Base: Brasil Importação (`market_brasil_imports`)

> A base mais completa do sistema — única com séries temporais, tendências, sazonalidade, oportunidades e dados de varejo.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `market_brasil_imports` |
| Direção | Importação (Brasil = destino) |
| Origem dos dados | Alfândega brasileira (MDIC/ComexStat) + enriquecimento Ideal.BI |
| Coluna de produto | `"DESCRICAO_NCM"` (ESPUMANTES / CHAMPANHA / VINHOS / VINHOS > 2 LITROS) |
| Entidade principal do Pareto | `"MARCA RELATORIO"` |
| Idioma padrão | Português |

## Conversão da tabela em números

| Métrica | Como é calculada |
|---|---|
| Faturamento | `SUM("FOB US$")` — coluna já é `numeric`, sem cast |
| Volume | `SUM("C9L")` — caixas de 9 litros |
| Preço médio | `SUM("FOB US$") / SUM("C9L")` → USD/C9L, ponderado por volume |
| Share % | FOB (ou C9L) da entidade ÷ total do recorte × 100 |
| Mês | `"MÊS"` já inteiro 1–12 (**exceção entre as bases** — as demais usam código de letra) |
| Ano | `"ANO"` integer — filtro direto |

Esta é a base "limpa": ao contrário das EXP/IMP dedicadas, as colunas financeiras já são numéricas — nenhum `TRIM/REPLACE/NULLIF` necessário.

## RPCs

| RPC | O que retorna |
|---|---|
| `market_brasil_imports_pareto` | Pareto multi-eixo (13 dimensões de uma vez) |
| `market_brasil_imports_aggregates` | Preço médio e total FOB por dimensão |
| `market_brasil_imports_avg_price` | Preço médio por entidade |
| `market_brasil_imports_filtered` | Ranking filtrado (até 3 filtros + rank_by value/volume) |
| `market_brasil_imports_series` | Série temporal mensal (share/preço) |
| `market_brasil_imports_trending` | Quem cresceu/caiu entre períodos (quadrantes) |
| `market_brasil_imports_seasonality` | Índice sazonal + slope estrutural por mês |
| `market_brasil_imports_opportunities` | Nichos: preço acima da média + share baixo |
| `market_brasil_imports_cross` | Cruzamento de duas dimensões |
| `market_brasil_imports_entity_rank` | Rank fuzzy de uma entidade específica |
| `market_brasil_imports_distinct_tipos` | Categorias DESCRICAO_NCM distintas |

## Dimensões que a IA enxerga

marca (exportador) · rotulo · **distribuidor** (nome da coluna; nunca "importador") · pais_origem · distribuicao (canal) · tipo · segmento (A–I em USD/C9L) · uva (21 cepas) · regiao (25) · subregiao · continente · tipo_espumantes · formato_garrafa · produto (DESCRICAO_NCM)

## Ferramentas da IA nesta base

`get_market_data` · `get_filtered_data` · `get_cross_dimension_data` · `get_time_series` · `get_trending` · `get_seasonality` · `get_entity_comparison` · `get_yoy_comparison` · `get_opportunities` · `search_entity`

É a **única base** com o conjunto completo de ferramentas analíticas.

## O que esta base responde

- Rankings por qualquer das 13 dimensões, em valor ou volume
- Cruzamentos com até 3 filtros simultâneos ("Malbec premium em supermercado")
- Evolução mensal de share e preço, por entidade ou dimensão inteira
- Sazonalidade (índice por mês) e tendência estrutural (slope anual)
- Quem cresceu/caiu entre anos, com quadrante estratégico
- Comparação side-by-side de dois players
- Comparação YoY completa (2024 vs 2025, YTD parcial)
- Oportunidades de nicho premium

## O que esta base NÃO responde

- Safra, notas de degustação, harmonização, dados de qualidade
- Vendas ao consumidor final (isso é a base Retail)
- Dados de exportação (isso é EXP_BRASIL)
- Range de formato de garrafa ("acima de 750ml") — só valores exatos: 0.75 / 1.5 / 3.0

## Regras de resposta específicas

1. **"importador" não existe como dimensão** — usar sempre `dimension="distribuidor"` (nome da coluna no banco).
2. **Isolamento de produto** — cada DESCRICAO_NCM tem dados independentes; nunca reusar números de VINHOS para CHAMPANHA. Importadores de champagne = MOET HENNESSY ~86%, não os importadores de vinho geral.
3. **VCT** aparece como canal E como importador ("VCT BRASIL") — mesma empresa, dois ângulos.
4. **Comparar tipos entre si** → get_market_data sem filtros (Pareto já tem o split); nunca get_filtered_data circular (tipo filtrado por tipo).
5. **Valores "SEM ESPECIFICAÇÃO"/"SEM DENOMINAÇÃO"** em uva/região → agrupar como "Outros".
6. **Empresas** (marca, distribuidor): só share% e posição — nunca USD ou CX9L absolutos.
7. Relatório filtrado (ex: "mercado de espumantes") → 5 chamadas get_filtered_data separadas (pais_origem, marca, distribuidor, tipo_espumantes, segmento), nunca o Pareto do mercado total.
8. Idioma: português por padrão (muda só se a pergunta atual estiver em outro idioma).

## Armadilhas conhecidas

- `dim="tipo"` não tem valores para espumantes — para espumantes usar `dim="produto", val="ESPUMANTES"`.
- Valores exatos do banco: "CHAMPANHA" (não "CHAMPAGNE"), "VINHOS" (plural), "ESPUMANTES" (plural).
- Segmentos de preço são em **USD/C9L FOB** — não confundir com os segmentos em R$ do Retail.
