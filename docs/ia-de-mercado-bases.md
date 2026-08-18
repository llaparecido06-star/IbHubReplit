# IA de Mercado — Mapa de Bases de Dados

> Documento de referência técnica para desenvolvedores.
> Revisado contra `marketAiRouter.ts`, `marketAi.ts`, `marketAiBaseInfo.ts` e as migrations `v144`/`v145`.

---

## Visão Geral da Arquitetura

O módulo **IA de Mercado** funciona com estes tipos de base:

| Tipo | Descrição | Exemplos |
|---|---|---|
| **Dedicada por país** | Tabela própria por país/direção, com schema nativo da fonte | `EXP_ARGENTINA`, `IMP_COLOMBIA`, … |
| **Brasil (própria)** | Tabelas especiais para o mercado brasileiro | `market_brasil_imports`, `EXP_BRASIL` |
| **Global (macro multi-país)** | Fluxos de importação/exportação de 63 países (93% da importação global) com FOB/CX9L e cobertura temporal | `market_global` |
| **Catálogo multi-país** | Marcas/importadores/exportadores por país, **sem valores nem período** | `wine_imports` |

O roteamento é feito em `artifacts/api-server/src/lib/marketAiRouter.ts`. A lógica de contexto e prompts está em `artifacts/api-server/src/routes/marketAi.ts`.

> **Global × Catálogo:** `market_global` é a base **macro multi-país** com cobertura temporal (tem `market_global_pareto`/`filtered`/`time_series`/`anos`/`last_period`). `wine_imports` é um **catálogo** sem financeiro e sem período — **não tem `get_last_period`**.

---

## Fluxo de Resolução

```
Usuário seleciona país + direção + produto
         ↓
resolveTable(pais, direcao)    → nome da tabela física no Supabase
         ↓
PARETO_RPC[tabela]             → RPC que gera o Pareto multi-eixo
AGGREGATES_RPC[tabela]         → RPC que retorna preço médio por dimensão
DISTINCT_TIPOS_RPC[tabela]     → RPC que lista categorias de produto
         ↓
buildParetoContext()           → monta o bloco de contexto enviado à IA
```

Todas as RPCs são `SECURITY DEFINER`, acessíveis apenas pelo `service_role`.

---

## Idioma e nomes de país

- **Resposta:** sempre em português por padrão; muda apenas se a última pergunta estiver claramente em outro idioma. **Não há mais** espanhol automático para bases hispânicas.
- **Nomes de país nas tabelas** (verificado no banco):
  - **Inglês:** `EXP_ARGENTINA`, `EXP_CHILE`, `IMP_MEXICO`, `IMP_PERU` guardam `"BRAZIL"`, `"GERMANY"`, `"SPAIN"`, `"U.S.A"` etc. **Exceção:** `EXP_ARGENTINA` usa `"UNITED STATES"` (não `"U.S.A"`) para os EUA.
  - **Português:** todas as demais bases (`"BRASIL"`, `"ALEMANHA"`, `"ESTADOS UNIDOS"`).
- O servidor **normaliza automaticamente** o valor do filtro geográfico para o idioma da base antes das RPCs (ILIKE), via `normalizeGeoValue` + `TABLE_GEO_LANG` + `GEO_NAMES` (+ `GEO_TABLE_OVERRIDE`) em `marketAi.ts`. O modelo sempre passa o país em português.

---

## Convenções de Colunas

| Campo lógico | Significado | Tipo esperado |
|---|---|---|
| **FOB / CIF** | Valor comercial em dólares (FOB; **CIF no México, que não tem FOB**) | `numeric` ou `text` com cast tolerante |
| **C9L / CX9L** | Volume em caixas de 9 litros | `numeric` ou `text` com cast tolerante |
| **Preço médio** | `SUM(FOB) / SUM(C9L)` — ponderado por volume (no México: `SUM(CIF)/SUM(C9L)`) | `numeric` (2 casas) |
| **ANO** | Ano do registro | `int` ou `text` que precisa de cast |
| **MÊS / MES** | **Código de letra** ("A - JAN".."L-DEZ") decodificado por `_mkt_mes` (dedicadas) / `_mg_mes` (global) | `text` → função SQL |

> ⚠️ As colunas de mês **não** guardam nomes por extenso. Guardam a letra A..L que dá o número do mês. Nunca compare a coluna de mês com "JANEIRO" nas RPCs.

---

## Bases Brasil

### 1. `market_brasil_imports` — Importação Brasil

| Campo | Valor |
|---|---|
| Produto (coluna) | `"DESCRICAO_NCM"` (ESPUMANTES / CHAMPANHA / VINHOS / VINHOS > 2 LITROS) |
| FOB | `"FOB US$"` (numeric) |
| Ano | `"ANO"` (int) · Mês | `"MÊS"` (int 1–12) |
| Entidade principal | `"MARCA RELATORIO"` |
| Idioma padrão | Português |

RPCs: `market_brasil_imports_pareto` · `_aggregates` · `_distinct_tipos` · `_avg_price` · `_cross` · `_series` · `_entity_rank` · `_trending` · `_opportunities` · `_filtered` · `_seasonality`. Base mais completa — única com séries, tendências, sazonalidade e oportunidades.

### 2. `EXP_BRASIL` — Exportação Brasil

Produto `"TIPO"` (VINHO/ESPUMANTES/MOSTO) · FOB `"FOB U$S"` · C9L `"CX-9L"` · Ano `"ANO"` (int) · Mês `"MES"` · Entidade `"DESTINO"`. Dimensões: `pais_destino`, `tipo`, `segmento`, `estado`, `porto`. **Não tem marca/exportador/importador individual.**

---

## Bases Exportação (EXP) dedicadas

### 3. `EXP_ARGENTINA`
Produto `"TIPO"` (valores `BULK...`) · FOB **text** `"U$S FOB"` · C9L `"C9L"` · Ano **text com lixo** `"ANO"` (ex: `"L - DEC"`) · Mês `"Data"` (código de letra) · Entidade `"Exportador"`. Dimensões: `exportador`, `pais_destino`, `tipo`, `segmento` (`"SEG PREÇO"`), `garrafa` (única EXP com esta). **País em inglês; EUA = `"UNITED STATES"`.** `PERIOD_COLUMN=""` (ano filtrado dentro do RPC).

### 4. `EXP_CHILE`
Schema em **inglês**. Produto `"TYPE"` (valores `WINE`/`SPARKLING`) · FOB text `"U$S FOB"` · C9L `"C9L"` · Ano `"YER"` · Mês `"MONTH"` (código de letra) · Entidade `"EXPORTER"`. Dimensões: `exportador`, `pais_destino` (`"DESTINATION"`), `tipo` (`"TYPE"`), `segmento` (`"VALUE SEGMENTATION"`), `uva` (`"GRAPE"`), `cor` (`"COLOR"`: `RED`/`ROSE`/`WORT` — RED é **cor**, não tipo). **País em inglês.** Única EXP com uva e cor.

### 5. `EXP_URUGUAI`
Produto `"TIPO"` (valores `WINE`/`SPARKLING`) · FOB text `"U$S FOB"` · C9L `"C9L"` · Ano `"ANO"` (int) · Mês `"MÊS"` (código de letra) · Entidade `"Exportador"`. Dimensões: `exportador`, `pais_destino`, `tipo`, `segmento` (`"SEG. PREÇO"`). País em português. Sem uva/cor.

---

## Bases Importação (IMP) dedicadas

### 6. `IMP_COLOMBIA`
Produto `"TIPO"` · FOB text `"FOB U$S"` · C9L `"CXS - 9L"` · Ano `"ANO"` · Mês `"MES"` · Entidade `"IMPORTADOR"`. Dimensões: `importador`, `fornecedor`, `pais_origem` (`"PAIS ORIGEM"`), `tipo`, `segmento` (`"SEG FOB"`).

### 7. `IMP_EQUADOR`
Produto `"TIPO"` · FOB text `"FOB U$S"` · C9L `"C9L"` · Ano `"ANO"` · Mês `"MES"` · Entidade `"IMPORTADOR"`. Dimensões: `importador`, `fornecedor`, `pais_origem` (`"ORIGEM"`), `tipo`, `marcas` (`"MARCA"`), `segmento` (`"SEG PREÇO - VINA SAN PEDRO"` — nome interno; **nunca exibir ao usuário**).

### 8. `IMP_MEXICO` — a mais atípica
Produto `"Tipo"` (case misto) · **valor = CIF `"U$S CIF"` (esta base NÃO tem FOB)** · C9L `"CXS-9L"` · Ano **text** `"Ano"` · Mês `"Mês"` (código de letra) · Entidade `"Importador"`. **Preço = CIF US$ ÷ caixas 9L** (`precoFormula` em `marketAiBaseInfo.ts`). Dimensões: `importador`, `fornecedor`, `pais_origem` (`"País de Orígen"`), `tipo`, `segmento` (`"SEG VSP"`). **País em inglês.** `PERIOD_COLUMN=""` (ano é text).

### 9. `IMP_PANAMA`
Produto `"TIPO"` · FOB text `"FOB U$S"` · C9L `"CXS - 9L"` · Ano `"ANO"` · Mês `"MÊS"` · Entidade `"IMPORTADOR"`. Dimensões: `importador`, `fornecedor`, `pais_origem` (`"PAIS ORIGEM"`), `tipo`, `segmento` (`"SEG FOB"`). País em português.

### 10. `IMP_PERU`
Produto `"TIPO"` · FOB text `"FOB U$S"` · C9L `"CX - 9L"` (≠ `"CXS - 9L"`) · Ano `"ANO"` · Mês `"MÊS"` · Entidade `"IMPORTADOR"`. Dimensões: `importador`, `fornecedor`, `pais_origem` (`"PAIS ORIGEM"`), `tipo`, `marcas` (`"MARCA"`), `segmento` (`"SEG US$ / CX 9L"`). **País em inglês.**

### 11. `IMP_REPDOMINICANA`
Slug `rep-dominicana+importacao`. Produto `"TIPO"` · FOB text `"FOB U$S"` · C9L `"CXS - 9L"` · Ano text `"ANO"` · Mês `"MÊS"` · Entidade `"IMPORTADOR"`. Dimensões: `importador`, `fornecedor`, `pais_origem` (`"PAIS ORIGEM"`), `tipo`, `segmento` (`"SEG FOB"`), `cor` (`"Cor"`). País em português.

---

## Base Global (macro multi-país)

### 12. `market_global`
Fluxos de importação/exportação de 63 países (93% da importação global). Colunas: `"país base"` (país que importa/exporta), `"País de Origem"`, `"IMP/EXP"`, `"ANO"` (text, tolerante via `_mg_int`), `"MÊS"` (código de letra via `_mg_mes`), `"FOB US$"`, `"CX9L"`, `"DESCRICAO HTS"`. Dimensões (só 4): pais_base, pais_origem, código HTS, categoria (DESCRICAO HTS). **Sem** marca/uva/região/importador nomeado.

RPCs: `market_global_pareto` · `market_global_filtered` · `market_global_time_series` · `market_global_anos` · `market_global_last_period`. **TEM cobertura temporal.**

---

## Base Catálogo Multi-país

### 13. `wine_imports`
Catálogo de marcas por país. Produto `tipo` (minúsculo) · Entidade `marca_completa` · filtro `pais_de_origem`. **Sem FOB, sem C9L, sem ano.** Sem entrada em `AGGREGATES_RPC`; **sem `get_last_period`**. Análises apenas qualitativas (distribuição de marcas/tipos). RPCs: `market_ai_pareto_wine_imports` · `market_ai_distinct_tipos`.

---

## Quadro Comparativo — Colunas Físicas

| Base | FOB/CIF | C9L | Ano | Mês | Produto | País |
|---|---|---|---|---|---|---|
| `market_brasil_imports` | `"FOB US$"` | via RPC | `"ANO"` | `"MÊS"` | `"DESCRICAO_NCM"` | pt |
| `EXP_BRASIL` | `"FOB U$S"` | `"CX-9L"` | `"ANO"` int | `"MES"` | `"TIPO"` | pt |
| `EXP_ARGENTINA` | `"U$S FOB"` | `"C9L"` | `"ANO"` text⚠️ | `"Data"` | `"TIPO"` | **en** |
| `EXP_CHILE` | `"U$S FOB"` | `"C9L"` | `"YER"` | `"MONTH"` | `"TYPE"` | **en** |
| `EXP_URUGUAI` | `"U$S FOB"` | `"C9L"` | `"ANO"` int | `"MÊS"` | `"TIPO"` | pt |
| `IMP_COLOMBIA` | `"FOB U$S"` | `"CXS - 9L"` | `"ANO"` | `"MES"` | `"TIPO"` | pt |
| `IMP_EQUADOR` | `"FOB U$S"` | `"C9L"` | `"ANO"` | `"MES"` | `"TIPO"` | pt |
| `IMP_MEXICO` | `"U$S CIF"` ⚠️ (sem FOB) | `"CXS-9L"` | `"Ano"` text⚠️ | `"Mês"` | `"Tipo"` | **en** |
| `IMP_PANAMA` | `"FOB U$S"` | `"CXS - 9L"` | `"ANO"` | `"MÊS"` | `"TIPO"` | pt |
| `IMP_PERU` | `"FOB U$S"` | `"CX - 9L"` | `"ANO"` | `"MÊS"` | `"TIPO"` | **en** |
| `IMP_REPDOMINICANA` | `"FOB U$S"` | `"CXS - 9L"` | `"ANO"` text | `"MÊS"` | `"TIPO"` | pt |
| `market_global` | `"FOB US$"` | `"CX9L"` | `"ANO"` text | `"MÊS"` código | `"DESCRICAO HTS"` | — |
| `wine_imports` | — | — | — | — | `tipo` | — |

**Legenda:** ⚠️ = atenção no cast/nome · Mês em todas as dedicadas/global = **código de letra**.

---

## Quadro Comparativo — RPCs por Base

| Base | Pareto | Aggregates | Filtered | Distinct tipos |
|---|---|---|---|---|
| `market_brasil_imports` | `market_brasil_imports_pareto` | `..._aggregates` | `..._filtered` | `..._distinct_tipos` |
| `EXP_BRASIL` | `market_ai_pareto_exp_brasil` | `market_ai_aggregates_exp_brasil` | `market_ai_filtered_exp_brasil` | `market_ai_distinct_tipos_exp_brasil` |
| `EXP_ARGENTINA` | `..._exp_argentina` | `..._exp_argentina` | `..._exp_argentina` | `..._exp_argentina` |
| `EXP_CHILE` | `..._exp_chile` | `..._exp_chile` | `..._exp_chile` | `..._exp_chile` |
| `EXP_URUGUAI` | `..._exp_uruguai` | `..._exp_uruguai` | `..._exp_uruguai` | `..._exp_uruguai` |
| `IMP_COLOMBIA` | `..._imp_colombia` | `..._imp_colombia` | `..._imp_colombia` | `..._imp_colombia` |
| `IMP_EQUADOR` | `..._imp_equador` | `..._imp_equador` | `..._imp_equador` | `..._imp_equador` |
| `IMP_MEXICO` | `..._imp_mexico` | `..._imp_mexico` | `..._imp_mexico` | `..._imp_mexico` |
| `IMP_PANAMA` | `..._imp_panama` | `..._imp_panama` | `..._imp_panama` | `..._imp_panama` |
| `IMP_PERU` | `..._imp_peru` | `..._imp_peru` | `..._imp_peru` | `..._imp_peru` |
| `IMP_REPDOMINICANA` | `..._imp_repdominicana` | `..._imp_repdominicana` | `..._imp_repdominicana` | `..._imp_repdominicana` |
| `market_global` | `market_global_pareto` | — (contexto próprio) | `market_global_filtered` | — |
| `wine_imports` | `market_ai_pareto_wine_imports` | — (sem financeiro) | — | `market_ai_distinct_tipos` |

(Prefixo `market_ai_` omitido com `...` para caber na tabela.)

---

## Como Adicionar uma Nova Base

1. **Criar a tabela** no Supabase.
2. **Criar as RPCs** no migration `vNNN_<nome>.sql` (`pareto`, `distinct_tipos`, `aggregates`, `filtered` — usando `_mkt_num`/`_mkt_mes`), cada uma com `SECURITY DEFINER` + `REVOKE FROM PUBLIC` + `GRANT TO service_role`.
3. **Registrar em `marketAiRouter.ts`:** `TABLE_MAP`, `PRODUCT_COLUMN`, `PERIOD_COLUMN` (vazio se ano não confiável), `PARETO_COLUMNS`, `PARETO_RPC`, `DISTINCT_TIPOS_RPC`, `DEDICATED_FILTERED_RPC`.
4. **Registrar em `marketAi.ts`:** `AGGREGATES_RPC` e, se a base guardar países em inglês, `TABLE_GEO_LANG`.
5. **Registrar em `marketAiBaseInfo.ts`:** `BASE_PROFILE` (+ `precoFormula` se não for FOB) e `COVERAGE_CFG`.
6. **Aplicar o migration** no SQL Editor e reiniciar o API server.

---

## Notas de Segurança

- Nenhuma tabela física é acessível diretamente pelo cliente. Todas as queries passam pelo **API server** com `supabaseAdmin` (service role).
- RPCs são `SECURITY DEFINER` com `EXECUTE` só para `service_role`. Ver `ia-de-mercado-seguranca-rpcs.md`.
