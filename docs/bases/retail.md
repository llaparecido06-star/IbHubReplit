# Base: Varejo Brasil (`market_brasil_retail`)

> Única base de ponto de venda (PDV): produtos no varejo brasileiro com preço em R$ ao consumidor. Lógica de preço própria (IMP 24 MESES ÷ GARRAFAS).

## Identidade

| Campo | Valor |
|---|---|
| Tabela | `market_brasil_retail` |
| Natureza | Catálogo de produtos no varejo (nível SKU/código de barras) |
| Cobertura | Espumantes: últimos **12 meses**; demais categorias: últimos **24 meses** — sem histórico anterior nem projeção |
| Moeda | **R$ (Reais)** — única base em moeda local |
| Idioma padrão | **Português** (muda só se a pergunta atual estiver em outro idioma) |

## Conversão da tabela em números

| Métrica | Como é calculada |
|---|---|
| **Preço de referência** | `"IMP 24 MESES" ÷ "GARRAFAS"` — importação acumulada 24 meses ÷ nº de garrafas. **Nunca** usar `"PRECO RETAIL"` para rankings |
| Colunas numéricas em text | `IMP 24 MESES`, `GARRAFAS`, `PRECO RETAIL` são text → parse no JS (não SQL); ordenação alfabética de preço dá resultado errado |
| Filtro de sanidade | descartar preços calculados ≤ R$ 9,99 (registros ruins) |

## Colunas expostas à IA (campos seguros)

DESCRICAO COMPLETA · CODIGO BARRA · CONTEUDO · MARCA · FABRICANTE · CATEGORIA · TIPO · NAC / IMP · PAIS DE ORIGEM · TAM. EMBALAGEM · TAM. GARRAFA · PRECO RETAIL · SEG PRECO RETAIL · FINO / MESA · IMP 24 MESES · GARRAFAS

Qualquer outra coluna é restrita e não deve aparecer em respostas.

## Dimensões / valores de filtro

- `categoria` (VINHO / ESPUMANTE / CHAMPAGNE / SIDRA — sempre usar categoria para essas bebidas)
- `tipo` (só p/ VINHO: VINHO TINTO / BRANCO / OUTROS)
- `pais_origem`
- `tam_garrafa` (ml inteiro: 355, 375, 500, 720, 750, 1000, 1500, 3000, 4500, 5000, 9000)
- `nac_imp` (Importado / Nacional)
- `fino_mesa` ("Vinho Fino")
- `segmento` (A–J em R$; usar a letra inicial como filtro)

## Ferramentas da IA

- `search_retail_products` — busca produtos por texto/filtros
- `get_retail_stats` — agregações (contagens, distribuições, preços médios)

## O que esta base responde

- Que produtos existem no varejo, por marca/fabricante/categoria/origem
- Preço estimado ao consumidor (R$) e segmento de preço A–J em R$
- Nacional vs importado, vinho fino vs de mesa, tamanhos de garrafa/embalagem
- "Vinhos chilenos até R$ 80", "espumantes da marca X", etc.

## O que esta base NÃO responde

- Volumes de venda no varejo (sell-out) — não existe
- Faturamento de mercado, share em valor → base Brasil importação
- Dados de importador/distribuidor → base Brasil importação
- Safra, notas, harmonização
- Longo prazo (só os últimos 24 meses)

## Regras de resposta específicas

1. Preço citado = **cálculo IMP 24 MESES ÷ GARRAFAS**, apresentado como estimativa de referência.
2. Segmentos A–J são em **R$** — não confundir com segmentos A–I em USD/C9L da base de importação.
3. Rankings de preço ordenados numericamente no JS após o parse — nunca confiar na ordem retornada da coluna text.
4. **Nunca expor** nomes de coluna internos (`PRECO RETAIL`, `IMP 24 MESES`, `GARRAFAS`) nem termos como "faturamento/vendas/receita"; ao explicar o preço, usar linguagem natural.
5. Origem dos dados: dizer apenas "são os dados disponíveis com a Ideal.BI".
6. Fechamento com `💡 Explore também:` usando **traços** (formato próprio do retail).
7. Idioma português por padrão.

## Armadilhas conhecidas

- `"PRECO RETAIL"` existe mas é pouco confiável/desatualizado — o preço "oficial" da IA é o calculado.
- Divisão por zero: `GARRAFAS` pode ser 0/vazio — descartar o registro.
- text numérico em formato brasileiro (vírgula decimal) — o parse deve tratar `1.234,56`.
