# Base: Catálogo Multi-País (`wine_imports`)

> Base atípica: catálogo de marcas/registros **sem colunas financeiras e sem período**. Responde "o quê/quem", não "quanto". Não confundir com a base Global (`market_global`), que é macro com valores e período.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `wine_imports` (minúsculas, sem aspas) |
| Direção | Importação/Exportação — filtrada por `tipo_operacao` e `pais_de_origem` |
| Natureza | Catálogo/registro de marcas, não transações valoradas |
| Países cobertos | França, Itália, Portugal, Espanha, EUA, China, Alemanha, África do Sul, Austrália, Nova Zelândia (países sem tabela dedicada) |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

⚠️ **Não há faturamento, volume nem período.** Não existe FOB, CIF, C9L, preço ou ano. Os únicos "números" possíveis são **contagens de registros** e distribuições percentuais de contagem.

| Métrica | Como é calculada |
|---|---|
| Presença/ranking | `COUNT(*)` por dimensão |
| Share | contagem da entidade ÷ contagem total × 100 |

**Nunca** apresentar contagens como se fossem valor ou volume de mercado — deixar claro que é número de registros/produtos.

## Colunas / Dimensões

`marca_completa` (entidade principal do Pareto, indexada GIN) · `marca_relatorio` · `distribuidor` · `pais_de_origem` (filtro por país) · `tipo` (filtro de produto) · `tipo_operacao` (IMPORTACAO/EXPORTACAO).

## RPCs

`market_ai_pareto_wine_imports` · `market_ai_distinct_tipos`.

**Sem `AGGREGATES_RPC`** (não há preço médio no contexto) e **sem `get_last_period`** (não há cobertura temporal). Não prometer período/última carga.

## O que esta base responde

- Que produtos/marcas estão registrados por país
- Quem importa determinada marca; que marcas determinado importador traz
- Distribuição de origens e tipos no catálogo (por contagem)

## O que esta base NÃO responde

- Faturamento, volume, preço médio, segmento de preço, share de mercado em valor
- Tendências temporais / último período (não há ano) — nunca oferecer `get_last_period`
- Qualquer pergunta de "quanto" → redirecionar para a base do país (IMP_* / market_brasil_imports) ou Global

## Regras de resposta específicas

1. Deixar explícito que os números são **contagens de registros no catálogo**, não valores de mercado.
2. Se pedirem valores/preços/período, informar a limitação e sugerir a base dedicada do país (se existir) ou o modo Global.
3. Não inventar preços, volumes ou datas a partir do catálogo — jamais.
4. Idioma português por padrão.

## Armadilhas conhecidas

- É fácil a IA "presumir" que existe FOB porque todas as outras bases têm — as ferramentas desta base não retornam financeiro; qualquer valor citado seria alucinação.
- Nome da tabela em minúsculas (padrão Postgres), diferente das dedicadas MAIÚSCULAS.
- Não confundir com `market_global`: aquela é macro com valores e período; esta é catálogo sem nenhum dos dois.
