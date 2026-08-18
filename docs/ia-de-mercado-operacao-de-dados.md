# IA de Mercado — Operação de Dados (Ciclo de Vida das Bases)

> Como os dados entram, são validados e mantidos nas tabelas analíticas. **Situação atual: não existe pipeline automatizado — todas as cargas são manuais.**

## 1. Situação atual (auditada no código)

- **Não há** endpoint de upload, script de importação CSV, seed ou cron de ingestão para as tabelas analíticas (`market_brasil_imports`, `EXP_*`, `IMP_*`, `market_global`, `market_brasil_retail`, `wine_imports`, `bi_*`).
- O API server (`marketAi.ts`, `wineImports.ts`) apenas **lê** essas tabelas via `supabaseAdmin`/RPCs; nunca escreve nelas.
- Toda carga de dados novos é feita **manualmente no Supabase** (Table Editor → Import CSV, ou SQL `COPY`/`INSERT` no SQL Editor).

## 2. Origem de cada base

| Tabela | Fonte | Periodicidade típica |
|---|---|---|
| `market_brasil_imports` | MDIC/ComexStat + enriquecimento Ideal.BI | Mensal |
| `EXP_BRASIL` | MDIC | Mensal |
| `EXP_ARGENTINA` / `EXP_CHILE` / `EXP_URUGUAI` | Alfândegas locais | Mensal |
| `IMP_COLOMBIA` … `IMP_REPDOMINICANA` | Alfândegas locais (DIAN, SENAE, SAT, ANA, SUNAT, DGA) | Mensal |
| `market_global` | Estatísticas aduaneiras internacionais (HTS) | Mensal/trimestral |
| `market_brasil_retail` | Levantamento de varejo Ideal.BI | Periódica |
| `wine_imports` / `bi_*` | Catálogo Ideal.BI | Periódica |

## 3. Checklist de carga de um mês novo

Para cada tabela atualizada:

1. **Antes da carga** — registre a contagem atual:
   ```sql
   SELECT COUNT(*) FROM "EXP_CHILE";  -- exemplo
   ```
2. **Carga** — importe o CSV mantendo os nomes de coluna EXATOS da tabela (case-sensitive; ver `docs/bases/<base>.md`). Nunca deixe o Supabase "auto-corrigir" cabeçalhos.
3. **Validação de período** — confirme que o mês novo entrou e que o anterior não duplicou:
   ```sql
   SELECT "ANO", "MES", COUNT(*) FROM "IMP_PERU" GROUP BY 1,2 ORDER BY 1,2;
   ```
   ⚠️ As colunas de mês guardam **códigos de letra** ("A - JAN".."L-DEZ"), não nomes por extenso. As RPCs decodificam via `_mkt_mes` (dedicadas) / `_mg_mes` (global) — respeite esse formato na carga.
4. **Validação de casts** — rode o preço médio do mês novo e compare com a ordem de grandeza histórica. Preço absurdo (10× maior/menor) normalmente indica separador decimal diferente do esperado (vírgula vs ponto).
5. **Validação de dimensões** — cheque grafias divergentes (ex: "CHILE " com espaço, nome de país em inglês vs português):
   ```sql
   SELECT DISTINCT "PAIS ORIGEM" FROM "IMP_PANAMA" ORDER BY 1;
   ```
   Lembre-se: `EXP_ARGENTINA`, `EXP_CHILE`, `IMP_MEXICO` e `IMP_PERU` guardam nomes de país em **inglês** (o servidor normaliza no filtro); as demais em português.
6. **Teste funcional** — faça 1 pergunta na IA para a base carregada citando o mês novo e confira se os números batem com uma soma manual.

## 4. Armadilhas de carga conhecidas

- **Formato numérico**: as colunas financeiras das bases dedicadas são `text` com vírgula decimal em alguns registros. As RPCs tratam isso com `_mkt_num`/`_mg_num` (lixo → 0) — mas um ponto de milhar inesperado ainda pode zerar valores silenciosamente. Sempre validar o item 4.
- **Coluna de ano suja**: `EXP_ARGENTINA."ANO"` e `IMP_MEXICO."Ano"` são text e contêm lixo histórico. As RPCs globais usam `_mg_int` (ano tolerante → NULL) para não derrubar a consulta. Não "limpar" na carga sem conferir dependências.
- **Duplicação**: não há chave única nas tabelas analíticas. Rodar a mesma carga duas vezes **duplica tudo silenciosamente**. Em dúvida, deletar o período e recarregar:
  ```sql
  DELETE FROM "EXP_BRASIL" WHERE "ANO" = 2026 AND "MES" = 'G - JUL';
  ```
- **RLS**: as tabelas analíticas não têm RLS — só o service_role acessa (ver `ia-de-mercado-seguranca-rpcs.md`). A carga via dashboard usa o papel de admin do projeto, sem impacto.

## 5. Recomendações (pendências de inspeção)

- [ ] Criar um script ou endpoint admin de ingestão com validação automática (contagem, período, cast).
- [ ] Adicionar constraint/rotina anti-duplicação por período.
- [ ] Registrar cada carga (tabela, período, linhas, data, responsável) em uma tabela `data_load_log`.
