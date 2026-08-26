# Base: Global (`market_global`)

> Modo macro multi-país: importações E exportações de 60+ mercados, com categorias HTS. **Tem cobertura temporal** (ano/mês). Não confundir com o catálogo `wine_imports`.

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `market_global` |
| Direção | Ambas — cada linha tem o país base (`"país base"`) e o fluxo (`"IMP/EXP"`) |
| Origem dos dados | Estatísticas aduaneiras internacionais (nomenclatura HTS) |
| Profundidade | Macro: país × categoria × parceiro × período — **sem empresas** |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Coluna | Cast |
|---|---|---|
| Valor (FOB) | `"FOB US$"` | text → `_mg_num` (v146; tolera múltiplos pontos) |
| Volume | `"CX9L"` | text → `_mg_num` |
| Ano | `"ANO"` | text → `_mg_int` (lixo → NULL, some do filtro) |
| Mês | `"MÊS"` | **código de letra** ("A - JAN".."L-DEZ") → `_mg_mes` (v144) |
| Preço médio | valor ÷ volume, ponderado | USD/C9L |

## Dimensões que a IA enxerga (apenas 4)

- `pais_base` — o mercado analisado (`"país base"`; nome conforme o banco, ver lista no prompt global)
- fluxo (`"IMP/EXP"`: IMPORTACAO / EXPORTACAO)
- categoria HTS (`"DESCRICAO HTS"`: vinho engarrafado, espumante, granel, etc.)
- país parceiro (`"País de Origem"` — origem ou destino conforme o fluxo)

**Não existem:** empresas (importador/exportador/marca), uva, região, segmento de preço, canal.

## RPCs

`market_global_pareto` · `market_global_filtered` · `market_global_time_series` · `market_global_anos` · `market_global_last_period` (recriada na v146 — retorna `ano_min`/`ano_max`).

> **Cobertura temporal:** ao contrário do catálogo `wine_imports`, esta base **tem** período. Use `market_global_last_period` para "qual o último período/ano?".

## O que esta base responde

- Panorama de qualquer mercado coberto: quanto o país X importa/exporta, de/para quem
- Comparações entre países e entre anos (via N chamadas)
- Mix por categoria HTS
- "Maiores importadores de vinho do mundo", último período disponível

## O que esta base NÃO responde

- Empresas (importadores, exportadores, marcas) — profundidade é macro
- Uva, região, segmento de preço, canal
- Detalhe fino do Brasil → usar `market_brasil_imports` (muito mais rico)

## Regras de resposta específicas

1. **REGRA_ZERO**: o prompt injeta a data atual — anos "atual"/"passado" derivam dela, nunca do conhecimento do modelo.
2. Multi-país/multi-ano = **N chamadas separadas** (uma por país/ano); somar/comparar no texto.
3. País produtor ≠ pais_base: "quanto a França exporta" usa pais_base=França/fluxo exportação; "importações de vinho francês nos EUA" usa pais_base=EUA + parceiro França.
4. `sort_by="preco"` só quando o usuário pedir explicitamente ranking por preço.
5. Se o país pedido tiver base dedicada (Brasil, Colômbia, México…), preferir a dedicada quando a pergunta exigir empresas.
6. Cobertura parcial (<50%): avisar que os dados estão incompletos.
7. Idioma português por padrão.

## Armadilhas conhecidas

- `"ANO"` é text com lixo — `_mg_int` derruba valores inválidos para NULL; não "limpar" na carga sem conferir dependências.
- `"MÊS"` é código de letra (não YYYYMM nem nome por extenso) — `_mg_mes` decodifica.
- Somas globais podem duplicar fluxos se misturar importação e exportação sem filtrar `"IMP/EXP"`.
- Colunas financeiras são text — `_mg_num` tolera formatos sujos, mas confira a ordem de grandeza após cargas.
- Algumas linhas históricas têm `CX9L` 1.000× inflado; `_mg_global_cx9l` corrige somente os casos com preço aduaneiro impossível abaixo de US$1/C9L, sem alterar a tabela-fonte.
- Países podem aparecer em idiomas/códigos diferentes; `_mg_country_name` consolida essas variantes antes de calcular share, preço e top-N.
