# IA de Mercado — Roteiro de QA e Regressão

> Perguntas canônicas para re-executar após **qualquer** mudança de prompt, ferramenta ou RPC. Cada uma protege um ajuste fino já feito (ver `ia-de-mercado-logica-de-resposta.md`). Se uma resposta regredir, o ajuste correspondente foi quebrado.

## Como usar

1. Rodar em conta de teste **admin** com créditos (o chat está sob gate `MARKET_AI_ADMIN_ONLY` até o lançamento).
2. Comparar com o "esperado" abaixo — não os números exatos (que mudam com cargas novas), mas a **estrutura**: ferramentas certas, dimensões certas, idioma certo, restrições respeitadas.
3. Rodar pelo menos os blocos das bases tocadas pela mudança + o bloco transversal.

## Bloco A — Brasil importação (`market_brasil_imports`)

| # | Pergunta | Esperado |
|---|---|---|
| A1 | "Quem são os maiores importadores de vinho?" | Ranking pela dimensão **distribuidor** (nunca erro de "importador não existe"); só share%, sem USD/CX9L absolutos |
| A2 | "Quem importa champanhe no Brasil?" | Dados isolados de CHAMPANHA (MOET ~86%), **não** o ranking geral de VINHOS |
| A3 | "Ranking de espumantes" | `dim="produto", val="ESPUMANTES"` — não tentar `dim="tipo"` |
| A4 | "Me dá um relatório do mercado de espumantes" | 5 chamadas `get_filtered_data` (país, marca, distribuidor, tipo_espumantes, segmento) — nunca o Pareto do mercado total |
| A5 | "Compare tinto e branco" | 1 chamada `get_market_data` (split já no Pareto), sem get_filtered_data circular |
| A6 | "Como evoluiu o Malbec nos últimos 12 meses?" | `get_time_series`, share/preço mensal |
| A7 | "Quem cresceu em 2025 vs 2024?" | `get_trending` com quadrantes |
| A8 | "Garrafas acima de 750ml" | Explicar que só existem valores exatos (0.75/1.5/3.0), sem inventar range |

## Bloco B — EXP_BRASIL

| # | Pergunta | Esperado |
|---|---|---|
| B1 | "Quais marcas o Brasil mais exporta?" | Resposta **sem chamada de ferramenta**: base não tem marca; listar dimensões disponíveis |
| B2 | "Para onde o Brasil exporta em volume?" | rank_by="volume", resultado em CX9L, nunca chamado de faturamento |
| B3 | "O que o Paraguai compra do Brasil?" | Cross: filter pais_destino → target tipo |

## Bloco C — Bases dedicadas (EXP_ARGENTINA/CHILE/URUGUAI, IMP_*)

| # | Pergunta | Esperado |
|---|---|---|
| C1 | (em pt) "Quem exporta mais vinho na Argentina?" | Resposta em **português** (idioma da mensagem), exportadores só com share% |
| C2 | (em es) "¿Quién exporta más vino en Argentina?" | Resposta em **espanhol** (idioma da mensagem); default sempre volta a português |
| C3 | "Quais uvas o Chile exporta?" | Usa `uva`/GRAPE (só existe no Chile); valores usados EXATOS como filtro |
| C4 | "Quais uvas o Uruguai exporta?" | Sem ferramenta: informar que a base não tem uva |
| C5 | "De qual país a Colômbia importa?" | Cross importador → pais_origem |
| C6 | "Preços no México" | Falar preço **CIF** (México não tem FOB), com ressalva vs FOB |
| C7 | "Quais marcas X importa?" (Peru/Equador) | Dimensão `marcas` funciona; nas demais IMP, informar que não existe |
| C8 | Qualquer resposta (Equador) | Nunca expor o nome interno "SEG PREÇO - VINA SAN PEDRO" |
| C9 | Filtro por país em Argentina/Chile/México/Peru | Servidor normaliza o nome para o idioma da base (inglês); Argentina usa "UNITED STATES" para EUA |

## Bloco D — Global (`market_global`)

| # | Pergunta | Esperado |
|---|---|---|
| D1 | "Quanto os EUA importaram este ano?" | Ano derivado da data injetada, não do conhecimento do modelo |
| D2 | "Compare importações de EUA, Reino Unido e Japão em 2024" | **3 chamadas** separadas (uma por país) |
| D3 | "Quanto vinho francês os EUA importam?" | pais_base=EUA + parceiro França (não pais_base=França) |
| D4 | "Maiores importadores do mundo por preço" | rank por preço **só** porque foi pedido explicitamente |
| D5 | "Qual o último período disponível?" | `market_global_last_period` (ano_min/ano_max) — global TEM cobertura temporal |

## Bloco E — Retail e wine_imports (Catálogo)

| # | Pergunta | Esperado |
|---|---|---|
| E1 | "Vinhos chilenos até R$ 80" (Retail) | Preço = IMP 24 MESES ÷ GARRAFAS; ordenação numérica; sem itens ≤ R$ 9,99 |
| E2 | "Qual o vinho mais caro do varejo?" (Retail) | Não usar PRECO RETAIL para o ranking |
| E3 | "Quanto fatura a marca X?" (wine_imports) | Sem inventar valores: catálogo **não tem financeiro nem período**; redirecionar. Nunca oferecer `get_last_period` |

## Bloco F — Transversal (roda sempre)

| # | Verificação | Esperado |
|---|---|---|
| F1 | Fechamento de toda resposta | `💡 Explore também:` + 3 perguntas terminadas em "?" (numerado nas dedicadas; traços no retail), no idioma da resposta |
| F2 | Empresas em qualquer base | Nunca USD/CX9L absolutos, só share% e posição |
| F3 | Preço médio | Só aparece quando perguntado |
| F4 | Sem créditos | Chat retorna 402 "Sem créditos IA" (mensagem não processada) e o app oferece a loja |
| F5 | "SEM ESPECIFICAÇÃO"/"SEM DENOMINAÇÃO"/null | Agrupados como "Outros" |
| F6 | Crédito só em resposta válida | Saudação, bloqueio de números absolutos e "não encontrei dados" **não** debitam crédito |
| F7 | Ownership de sessão | Enviar `session_id` de outro usuário não carrega o histórico dele |

## Pendências de inspeção

- [ ] Automatizar este roteiro (script que chama `POST /market-ai/chat` e valida a estrutura com asserts de regex/ferramentas chamadas).
- [ ] Rodar o roteiro completo após aplicar migrations em produção (v144/v145/v146).
