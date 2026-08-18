# IA de Mercado — Lógica de Resposta Completa

> Referência técnica para o sistema de prompts e regras de resposta da IA de Mercado.
> Arquivo-fonte: `artifacts/api-server/src/routes/marketAi.ts` (+ `marketAiRouter.ts`, `marketAiBaseInfo.ts`).
> Revisado contra o código atual — em especial as regras de idioma, geografia, mês e crédito.

---

## Índice

1. Visão geral das bases
2. Regras universais
3. Base: Brasil Importação
4. Base: Brasil Exportação (EXP_BRASIL)
5. Base: Países Dedicados (EXP_* / IMP_*)
6. Base: Global
7. Base: Retail (PDV Brasil)
8. Base: ibhub 360 (documentos)
9. Regras de formato de saída
10. Concentração · 11. Preço · 12. Quadrante · 13. Sazonalidade
14. Casos de borda universais
15. Contexto Pareto
16. Aliases e normalização de valores
17. Fechamento obrigatório (💡 Explore também)
18. Ajustes finos acumulados

---

## 1. Visão geral das bases

| Base | Tabela(s) | Direção | Dimensões principais |
|---|---|---|---|
| Brasil Importação | `market_brasil_imports` | Importação | marca, rótulo, distribuidor, pais_origem, tipo, segmento, uva, região, continente, formato_garrafa, tipo_espumante |
| Brasil Exportação | `EXP_BRASIL` | Exportação | pais_destino, tipo, segmento, estado, porto |
| Chile Exportação | `EXP_CHILE` | Exportação | exportador, pais_destino, tipo, segmento, uva, cor |
| Argentina Exportação | `EXP_ARGENTINA` | Exportação | exportador, pais_destino, tipo, segmento, garrafa |
| Uruguai Exportação | `EXP_URUGUAI` | Exportação | exportador, pais_destino, tipo, segmento |
| Colômbia / Panamá | `IMP_COLOMBIA` / `IMP_PANAMA` | Importação | importador, pais_origem, tipo, segmento, fornecedor |
| Equador / Peru | `IMP_EQUADOR` / `IMP_PERU` | Importação | + marcas |
| México | `IMP_MEXICO` | Importação | importador, pais_origem, tipo, segmento, fornecedor (**valor CIF, sem FOB**) |
| Rep. Dominicana | `IMP_REPDOMINICANA` | Importação | + cor |
| Global | `market_global` | Ambas | pais_base, pais_origem, código HTS, descricao_hts |
| Retail PDV | `market_brasil_retail` | — | categoria, tipo, pais_origem, tam_garrafa, nac_imp, segmento, fino_mesa, marca, fabricante |
| ibhub 360 | documentos vetorizados | — | busca semântica |

---

## 2. Regras universais

### 2.1 Tool-First (regra de ouro)
A IA **nunca responde antes de chamar pelo menos uma ferramenta**. Proibido dizer "não encontrei"/"não há dados para [ano]" ou recusar pergunta analítica sem antes tentar a ferramenta.

### 2.2 Idioma — **padrão português**
- A resposta é **sempre em português por padrão**, para **todas** as bases (inclusive Argentina, Chile, Uruguai, Colômbia, Equador, México, Panamá, Peru, Rep. Dominicana). **Não há mais espanhol automático para bases hispânicas.**
- A IA só responde em **outro idioma** (espanhol, inglês, francês, italiano) quando a **mensagem atual do usuário estiver claramente escrita nesse idioma**. Ao voltar ao português, a resposta volta ao português.
- Quando responde em outro idioma, deve ser **integralmente** nesse idioma (dimensões, categorias e sugestões). Nunca misturar idiomas.
- A **introdução** de cada base é exibida no idioma do app (pt-BR/es/en/fr/it), traduzida via proxy OpenAI (`translateIntro`) com cache de 24 h — isso é do wizard, não da resposta do chat.

### 2.3 Ano explícito
Se o usuário citar um ano ("em 2024"), **sempre** passar `ano=XXXX`. Sem o parâmetro a ferramenta retorna o histórico completo.

### 2.4 Ano inválido
Ano inexistente → **não** recusar: chamar sem `ano`, informar "Os dados disponíveis vão até [ano mais recente]". Nunca recusar um top N.

### 2.5 Coerência direcional
Antes de escrever "subiu/caiu", conferir os números. Nunca "caiu de X para Y" quando Y > X.

### 2.6 Interpretação ancorada
Pode interpretar ("pode indicar", "sugere") **desde que** ancorado em número real das ferramentas. Proibido inventar dados, citar números sem base, ou afirmar estratégias/qualidade sensorial/intenções não medidas.

### 2.7 Sem somatório manual de %
Nunca somar percentuais individuais para declarar participação total — usar os valores Top3/Top5 já calculados no cabeçalho.

### 2.8 Geografia é normalizada no servidor
O modelo passa o país **em português**; o servidor normaliza para o idioma da base (`normalizeGeoValue`/`TABLE_GEO_LANG`/`GEO_NAMES`) antes das RPCs (ILIKE). Bases em inglês: Argentina, Chile, México, Peru (Argentina usa "UNITED STATES" para EUA). O modelo não precisa saber o idioma da tabela.

### 2.9 Mês é código de letra
As colunas de mês guardam "A - JAN".."L-DEZ"; as RPCs decodificam (`_mkt_mes`/`_mg_mes`). O modelo lida com números de mês (1–12); a conversão é interna.

### 2.10 Crédito só em resposta válida
1 crédito é debitado **apenas quando uma resposta processada é entregue** — não em saudação, bloqueio ou "não encontrei dados". Ver `ia-de-mercado-consumo-de-creditos.md`.

---

## 3. Base: Brasil Importação

**Prompt:** `buildSystemPrompt()`.

### 3.1 Dimensões
`marca` (Marca Relatorio — produtor/exportador) · `rotulo` (Marca Completa) · **`distribuidor`** (⚠️ SEMPRE "distribuidor", nunca "importador" — nome da coluna) · `pais_origem` · `distribuicao` (canal) · `tipo` (TINTO/BRANCO/ROSE) · `segmento` (A–I em USD/C9L) · `uva` (21 cepas) · `regiao` (25) · `continente` · `tipo_espumantes` · `formato_garrafa` · `subregiao`.

### 3.2 Valores exatos
- **PRODUTO (DESCRICAO_NCM):** `"ESPUMANTES"`, `"CHAMPANHA"` (⚠️ não "CHAMPAGNE"), `"VINHOS"`, `"VINHOS > 2 LITROS"`.
- **TIPO:** TINTO/BRANCO/ROSE — ⚠️ `dim="tipo"` **não** tem espumantes; para espumantes usar `dim="produto", val="ESPUMANTES"`.
- **SEGMENTO (USD/C9L):** A "ATÉ 18,99" … I "MAIOR QUE 200,00" — valores FOB de importação, não reais de varejo.
- **CANAL:** DISTRIBUIDOR/SUPERMERCADO/.COM.
- **FORMATO:** 0.75/1.5/3.0 — ⚠️ range não suportado.
- **PAÍS (maiúsculas):** CHILE, ARGENTINA, PORTUGAL, FRANCA, ITALIA, ESPANHA, URUGUAI, ESTADOS UNIDOS, AUSTRALIA, ALEMANHA, NOVA ZELANDIA, LIBANO, LUXEMBURGO. Aliases EN: France→FRANCA etc.
- **UVA/REGIÃO:** listas fechadas; `SEM ESPECIFICAÇÃO`/`SEM DENOMINAÇÃO`/`-`/null → "Outros" sem citar o valor original.

### 3.3 Roteamento
`get_market_data` (ranking/share padrão, mês, pais_origem só) · `get_filtered_data` (país + filtro; `rank_by="volume"`→CX9L; `rank_by="value"` padrão) · `get_time_series` · `get_trending` · `get_seasonality` · `get_yoy_comparison` · `get_entity_comparison` · `get_opportunities` · `search_entity`.

### 3.4 Regras específicas
- **VCT** = Vina Concha y Toro: aparece como canal **e** como distribuidor (mesma empresa, dois ângulos).
- **wine_imports** (quando aplicável): catálogo estático — "share" = % de registros; **nunca** citar preço/FOB/faturamento; **sem `get_last_period`**.
- **Isolamento de produto (regra absoluta):** cada categoria (ESPUMANTES/CHAMPANHA/VINHOS/VINHOS > 2 LITROS) tem dados independentes. Nunca reutilizar. Champagne → `get_filtered_data(dimension="distribuidor", filters=[{dim:"produto",val:"CHAMPANHA"}])` (esperado: MOET HENNESSY ~86%).
- **"como é o mercado de espumantes?"** → 5 chamadas `get_filtered_data` com `{dim:"produto",val:"ESPUMANTES"}`: pais_origem, marca, distribuidor, tipo_espumantes, segmento.
- **Relatório filtrado (Guarda 2):** o Pareto mostra o TOTAL — **nunca** usar os números do Pareto num relatório filtrado. Usar o ANO pedido.
- **Seções vazias:** "Sem dados disponíveis para [dimensão] neste recorte." — sem especular.
- **Comparar tipos entre si:** `get_market_data` sem filtros (o Pareto já traz o split). Proibido `get_filtered_data(dimension="tipo", filter={dim:"tipo"})` (circular).
- **Evolução de tipos:** `get_time_series(dimension="tipo", metric="share")` sem entities/filter.
- **Valores absolutos:** marca/exportador/importador/distribuidor → **só share% e posição**; tipo/segmento/país/região/estado/porto → pode citar valor/volume resumido ("USD 1.2M", "450K CX9L").

---

## 4. Base: Brasil Exportação (EXP_BRASIL)

Dimensão padrão `pais_destino`. Dimensões: pais_destino, tipo (VINHO/ESPUMANTES/MOSTO), segmento, estado, porto.

**Dimensões que NÃO existem (responder sem ferramenta):** marca/rótulo/produtora ("A base de exportação do Brasil não tem dados por marca. Dimensões disponíveis: países de destino, tipo, segmento, estado, porto."); importador → redirecionar para pais_destino; exportador individual → não existe aqui (só nas EXP_ARGENTINA/CHILE etc.).

---

## 5. Base: Países Dedicados (EXP_* / IMP_*)

**Prompt:** `buildDedicatedCountrySystemPrompt()`.

### 5.1 Dimensões específicas
- EXP_CHILE: exportador, pais_destino, tipo (`WINE`/`SPARKLING`), segmento, **uva (GRAPE), cor (COLOR: RED/ROSE/WORT — RED é cor, não tipo)**.
- EXP_ARGENTINA: exportador, pais_destino, tipo (`BULK...`), segmento, **garrafa** (litros).
- EXP_URUGUAI: exportador, pais_destino, tipo (`WINE`/`SPARKLING`), segmento.
- IMP_EQUADOR / IMP_PERU: importador, pais_origem, tipo, segmento, fornecedor, **marcas**.
- IMP_REPDOMINICANA: + **cor**.
- IMP_COLOMBIA / IMP_MEXICO / IMP_PANAMA: importador, pais_origem, tipo, segmento, fornecedor.
- **IMP_MEXICO:** valor é **CIF** (não FOB); preço = CIF ÷ caixas 9L. Ao falar de preço, deixar claro que é CIF (inclui frete+seguro), diferente do FOB das outras.
- **IMP_EQUADOR:** o segmento tem nome interno "SEG PREÇO - VINA SAN PEDRO" — **nunca** expor esse nome ao usuário.

### 5.2 Idioma padrão por tabela — **português**
Todas as bases dedicadas respondem **em português por padrão**. Só mudam de idioma se a mensagem atual do usuário estiver claramente em outro idioma (e voltam ao português em seguida). *(Correção: a antiga regra de "espanhol por padrão" foi removida.)*

### 5.3 Contexto Pareto
Cabeçalho por dimensão: `[N players · Top3: X% · Top5: X% · Preço médio: USD X.XX/C9L]`. Citar "Preço médio" **somente** quando o usuário perguntar sobre preço/posicionamento; nunca em ranking por volume/share. Preço = SUM(FOB ou CIF) / SUM(C9L).

### 5.4 Roteamento
`get_market_data` (ranking geral) · `get_filtered_data` (`rank_by="volume"`→CX9L; filtros combinados; composição por tipo dentro de segmento/país) · `get_cross_dimension_data` (atributo de entidade) · `get_last_period` (**nunca inventar datas**).

### 5.5 Volume — regras absolutas
`rank_by="volume"` → resultado começa com "⚠️ RANKING POR VOLUME"; mostrar CX9L absoluto + share% "do volume"; nunca chamar de "faturamento/FOB"; `avg_price_c9l` é omitido.

### 5.6 Composição de vários players
top N (`get_market_data`) + `get_cross_dimension_data` para cada entidade do top 3–5. Nunca recusar composição.

### 5.7 Segmento como filtro exato
Usar o valor de segmento **exatamente** como a ferramenta retornou. Vazio → "Não há dados suficientes para este cruzamento — tente outra faixa."

### 5.8 Limitações
Para séries mensais detalhadas/YoY avançado, sugerir a base Brasil ou Global.

---

## 6. Base: Global

**Prompt:** `buildGlobalSystemPrompt()`. **Base macro multi-país COM cobertura temporal.**

### 6.1 Dimensões — APENAS
País importador · País de origem · Código HTS · Categoria (DESCRICAO HTS). **Não existem:** tipo (tinto/branco/rosé), uva, canal, marca, rótulo, safra, região.

### 6.2 Categorias (DESCRICAO HTS)
`ESPUMANTES`, `VINHO ATÉ 2 LITROS`, `VINHO ENTRE 2 E 10 LITROS`, `VINHO COM MAIS DE 10 LITROS`, `MOSTO`. Aliases EN/ES documentados (sparkling→ESPUMANTES, still→VINHO ATÉ 2 LITROS, bulk/granel→VINHO COM MAIS DE 10 LITROS).

### 6.3 Nomes de país (pais_base)
Nomes armazenados variam (ex.: Alemanha→FR GERMANY, França→FRANCE, Itália→ITALY, Espanha→SPAIN; EUA→ESTADOS UNIDOS, Brasil→BRASIL). O modelo pode passar o país em português; a normalização de origem/idioma é tratada internamente. Países produtores (Chile, Argentina, França, Itália, Espanha, Portugal) aparecem como **pais_origem**, não pais_base.

### 6.4 Roteamento
Ranking mundial/por categoria/por preço/volume, país específico, origem específica, evolução mensal, sazonalidade global e **período disponível via `market_global_last_period`** (retorna ano_min/ano_max). *(Nomes de ferramenta conforme o prompt vigente; a fonte de verdade das RPCs é `market_global_pareto`/`filtered`/`time_series`/`anos`/`last_period`.)*

### 6.5 Regras críticas
- **`sort_by="preco"` só** quando o usuário pede explicitamente preço/"quem paga mais caro"; caso contrário omitir.
- **Anti-contradição:** se uma entidade já apareceu com share%/posição/volume na conversa, nunca dizer que "não aparece".
- **Share circular proibido:** para "importações argentinas no Brasil", mostrar o share da Argentina no total do destino — não share de si mesma.
- **Múltiplos anos/países:** N anos = N chamadas; N países = 1 chamada por país. Vazio → "sem dados disponíveis para [X] no período" (nunca estimar).
- **Data de hoje** é injetada no prompt; o ano atual **não é futuro** — sempre tentar a ferramenta.
- **País fora da lista:** listar os disponíveis; nunca especular motivos.
- **Cobertura parcial (<50%):** avisar que os dados estão incompletos.

---

## 7. Base: Retail (PDV Brasil)

**Prompt:** `systemPromptRetail`. Tabela `market_brasil_retail`.

- Cobre os **últimos 24 meses**; sem histórico anterior nem projeção.
- Origem: dizer apenas **"são os dados disponíveis com a Ideal.BI"** — nunca fornecedor/scanner/rede.
- **Preço = IMP 24 MESES ÷ GARRAFAS** (custo real de aquisição, não preço de tabela). Explicar em linguagem natural, **sem** citar nomes de coluna internos.
- **Campos restritos (nunca mencionar):** faturamento total, volume CX9L, litros, garrafas, preço por litro, fonte, e os nomes `PRECO RETAIL`/`IMP 24 MESES`/`GARRAFAS`. Ranking de marcas: dizer "marcas mais relevantes" + preço médio; nunca "faturamento/vendas/receita".
- **Dimensões/valores:** `categoria` (VINHO/ESPUMANTE/CHAMPAGNE/SIDRA — sempre usar categoria para essas bebidas); `tipo` (só p/ VINHO: VINHO TINTO/BRANCO/OUTROS); `pais_origem`; `tam_garrafa` (ml inteiro); `nac_imp` (Importado/Nacional); `fino_mesa` ("Vinho Fino"); `segmento` (A–J, letra inicial como filtro).
- **Ferramentas:** `get_retail_stats` (group_by segmento/marca/fabricante/país; rank_by value|volume) · `search_retail_products` (descricao/codigo_barra; order_by preco_asc, limite 8).
- **Formato:** usar a "Média de preço nacional" que a ferramenta retorna (não recalcular); Share receita/Share volume conforme a ferramenta; segmentos A→J; produtos: Produto | Preço R$ | Segmento (máx 8); nunca apresentar produtos sem preço; nunca sugerir sites/distribuidores externos.
- **0 resultados:** explicar o motivo provável + alternativa (nunca só "não encontrei").

---

## 8. Base: ibhub 360 (documentos)

**Prompt:** `systemPrompt360`. Responde **exclusivamente** com base nos documentos/apresentações da ibhub (busca semântica). Sem informação → "Não encontrei essa informação nos materiais da ibhub."

---

## 9. Regras de formato de saída

- **Primeira linha obrigatória:** `📅 Período: [copie a linha 'Período dos dados' do contexto]` (ou o ANO pedido).
- **Valor vs Volume (absoluto):** VALOR → share% "do faturamento", nunca CX9L; VOLUME → CX9L absoluto + share% "do volume", nunca "faturamento/FOB".
- **Absolutos por dimensão:** empresa (marca/exportador/importador/distribuidor) → só share% e posição; país/segmento/tipo/região/categoria/estado/porto → valor/volume resumido quando relevante.
- **Sem tabelas markdown** (sem pipes `|`) — usar listas numeradas.
- **Extensão:** 3–5 parágrafos densos e analíticos.
- **FOB absoluto (Global):** só resumido ("USD 1.2M"), nunca o número bruto completo.

---

## 10–13. Frameworks analíticos

- **Concentração:** Top3 <40% fragmentado · 40–60% moderado · >60% concentrado. Nunca somar % manualmente.
- **Preço** (só se perguntado): >20% acima da média → premium/nicho; >20% abaixo → value/economy. Omitir em respostas de volume.
- **Quadrante** (`get_trending`): [FORÇA] +share +preço · [VOLUME] +share preço estável/↓ · [PREMIUM] −share +preço · [DEFENSIVO] −share preço ↓.
- **Sazonalidade:** índice ≥1.2 PICO · ≤0.8 VALE; annual_slope_pp >0 crescimento estrutural. Separar sazonal de estrutural. Q4 costuma ser pico para celebração/espumantes.

---

## 14. Casos de borda universais

- **A) Recomendação/harmonização:** "Não tenho dados de qualidade/harmonização, mas posso mostrar as origens/marcas com maior share." + `get_market_data`.
- **B) Futuro/projeção:** OBRIGATÓRIO `get_seasonality` + `get_time_series` antes de responder. Só duas seções (Evolução histórica + Padrão sazonal). **Seção "Previsões" proibida.** Temas proibidos: e-commerce, orgânicos, sustentabilidade, low-alcohol, comportamento do consumidor, "rosés no verão", jovens, certificações, qualidade sensorial. Cada frase cita um número real. Exceção Global: "Não faço projeções, mas a evolução histórica aponta para…" + série.
- **C) Dimensão inexistente:** 1–2 frases **sem "infelizmente"**: "Esta base não inclui [X]. As dimensões disponíveis são: …".
- **D) Estratégia/qualidade de empresa:** não opinar; oferecer share%/posição/variação (`search_entity`/`get_market_data`).
- **E) "Fale mais sobre [entidade]":** ≥1 ferramenta antes de redigir (empresa: `search_entity` + `get_filtered_data` por tipo; país: `get_market_data` + cross).
- **F) Entidade ambígua:** tentar `search_entity` em marca e rótulo.
- **G) Pergunta ampla:** 2–3 chamadas nas principais dimensões, estruturar em 3–5 parágrafos.
- **H) Comparação de anos:** `get_market_data` com ano=A depois ano=B — nunca recusar.
- **I) Trimestre/semestre:** Q1 mes=1,mes_fim=3 … Q4 10–12; 1ºsem 1–6; 2ºsem 7–12. Nunca recusar.

---

## 15. Contexto Pareto (buildParetoContext)

Injetado no system prompt, atualizado a cada mensagem (cache 5 min). Contém por dimensão: período, total de players, Top3/Top5 (pré-calculados), preço médio ponderado (USD/C9L), top N com share%/posição. **Uso:** contextualiza, mas para perguntas filtradas **não** serve de resposta — chamar a ferramenta com filtros.

---

## 16. Aliases e normalização

- **Continentes (Brasil Imp):** EUROPA · A.N. (Am. Norte) · AF (África/Am. Sul) · AS (Ásia) · OCEANIA.
- **Aliases de país (Brasil Imp):** France/Francia→FRANCA, Italy→ITALIA, Spain/España→ESPANHA, Germany→ALEMANHA, USA/EUA→ESTADOS UNIDOS, New Zealand→NOVA ZELANDIA, Lebanon→LIBANO.
- **Bases dedicadas:** usar o valor **exatamente** como retornado pela ferramenta em filtros subsequentes. A conversão do nome de país para o idioma da tabela é feita pelo servidor (§2.8).

---

## 17. Fechamento obrigatório — 💡 Explore também

Toda resposta termina com este bloco (o anchor `💡 Explore também:` é usado pelo sistema para extrair as sugestões):

```
💡 Explore também:
1. [pergunta completa terminada em "?"]
2. [pergunta completa terminada em "?"]
3. [pergunta completa terminada em "?"]
```

Regras: numeração `1. 2. 3.` (Retail usa traços `-`); cada item é pergunta completa com "?"; nunca frase nominal; no idioma da resposta; nunca terminar com "Se precisar de mais informações…".

---

## 18. Ajustes finos acumulados

Registro histórico das correções (resumido; a fonte de verdade é o prompt em `marketAi.ts`):

1. Preço nas dedicadas só quando perguntado.
2. Proibido somatório manual de %.
3. Isolamento de produto (Brasil Imp).
4. "distribuidor" (nunca "importador") na Brasil Imp.
5. Sem tabelas markdown.
6. **Idioma — CORRIGIDO:** o padrão é **português** em todas as bases. A antiga regra "espanhol por padrão para bases hispânicas" **foi removida**; a IA só muda de idioma se a pergunta atual estiver claramente em outro idioma.
7. Proibida seção "Previsões".
8. Temas proibidos em tendência.
9. Dimensão inexistente sem "infelizmente".
10. `fob_usd` (total acumulado) ≠ `avg_price_c9l` (preço/caixa).
11. Proibido calcular USD multiplicando share% por total.
12. Regra VALOR vs VOLUME no output.
13. Comparar tipos → `get_market_data` (não `get_filtered_data` circular).
14. "SEM ESPECIFICAÇÃO"/"SEM DENOMINAÇÃO"/"-" → "Outros".
15. Formato de garrafa: range não suportado.
16. Anti-contradição (Global).
17. `sort_by="preco"` só quando pedido.
18. Países produtores = pais_origem (não pais_base).
19. Share circular proibido.
20. Retail: nunca expor nomes de coluna internos.
21. Bloco POSICIONAMENTO DE PREÇO nas dedicadas (>±20% da média).
22. **Contexto Pareto nas dedicadas — CORRIGIDO:** o texto explicativo trata da leitura do cabeçalho e do preço; a resposta segue o padrão português.
23. Volume (CX9L) ≠ faturamento no contexto das dedicadas.
24. Evolução anual: chamadas separadas por ano.
25. Múltiplos anos (Global): N chamadas.
26. Cobertura parcial (Global) < 50%: avisar.
27. Período disponível: usar a ferramenta de último período (`market_global_last_period` no Global; dedicadas via `get_last_period`). **Catálogo `wine_imports` não tem período** — não prometer.

*Fim do documento.*
