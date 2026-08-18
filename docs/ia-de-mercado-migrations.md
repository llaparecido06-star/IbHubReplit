# IA de Mercado — Migrations e Deploy do Banco

> Processo, estado atual e regras obrigatórias. **As migrations são aplicadas manualmente no SQL Editor do Supabase — não há runner automático.**

## 1. Onde estão os arquivos

| Diretório | Conteúdo |
|---|---|
| `artifacts/ibhub/supabase/` | Sequência principal da IA de Mercado (a partir da v89) |
| `artifacts/ibhub/supabase/migrations/` | Migrations antigas numeradas |
| `supabase/migrations/` | Correções paralelas de mercado no nível do projeto |
| `migrations/` (raiz) | Migrations não relacionadas ao mercado (feed etc.) |

⚠️ Existem **trilhas paralelas** com numeração sobreposta. Ao procurar "a migration vXXX", verificar os diretórios.

## 2. Migrations recentes da IA de Mercado (todas aplicadas manualmente)

| Migration | O quê |
|---|---|
| **v142** `v142_ia_credit_packages.sql` | Seed dos pacotes avulsos (`ia_20`…`ia_200`) na `credit_packages`; trigger `grant_ia_credits_on_referral` (+5 créditos IA ao indicador). |
| **v143** `v143_ia_credit_packs_alignment.sql` | RPCs **atômicos** de créditos: `consume_ia_credit(uuid)` e `grant_one_time_ia_credits(uuid,int)`; colunas de rastreio (validade 1 ano) e `credit_purchase_log`. |
| **v144** `v144_market_ai_global_rpcs.sql` | RPCs **globais** `market_global_pareto`/`_filtered`/`_time_series` (não existiam no banco); helpers `_mg_num` (cast numérico) e `_mg_mes` (decodifica mês); `ALTER FUNCTION ... statement_timeout='120s'` nas RPCs pesadas do Brasil. |
| **v145** `v145_filtered_rpcs_numeric_fix.sql` | RPCs **filtered dedicadas** (`market_ai_filtered_*` dos 10 países + Brasil) com **até 6 filtros combinados**; cast tolerante `_mkt_num` ("1.430.0" → 1430.0; lixo → 0) e decodificador de mês `_mkt_mes` (letra "A - JAN".."L-DEZ" → 1..12). |
| **v146** `v146_mg_num_multidot_fix.sql` | Blindagem da base **global**: `_mg_num` tolerante a múltiplos pontos ("2.463.67200") e "-"; novo `_mg_int` (ano tolerante, lixo → NULL); `market_global_anos`; **`market_global_last_period` recriada** (a versão antiga estourava timeout e tinha outro tipo de retorno — exigiu `DROP FUNCTION` antes do `CREATE`). |

> **Ordem de aplicação:** o cabeçalho da `v143` pede aplicá-la **antes** da `v142` (a v142 semeia os pacotes na tabela que a v143 garante existir). As migrations `v144`→`v146` devem ser aplicadas **em ordem** (v146 depende de `_mg_mes` criada na v144 e é rodada depois da v144/v145).

### Codificação de mês (importante)

As colunas de mês das bases dedicadas e da global guardam **códigos de letra** ("A - JAN", "E-MAI", "L-DEZ"), não nomes por extenso. A decodificação é feita por:
- `_mkt_mes` (v145) — bases dedicadas EXP/IMP.
- `_mg_mes` (v144) — base global (`market_global`).

Nunca escreva RPCs que comparem a coluna de mês com nomes por extenso ("JANEIRO"). Sempre passe pelo decodificador.

## 3. Processo de aplicação (manual)

1. Abrir o arquivo em `artifacts/ibhub/supabase/vNNN_*.sql`.
2. Colar e executar no **SQL Editor do Supabase** do ambiente alvo (dev e depois produção).
3. Verificar se aplicou (ver §4).
4. Anotar a aplicação (não há tabela de controle — ver pendências).

## 4. Como verificar o que já foi aplicado

Não existe tabela de versionamento. Verificação é por existência de objeto:

```sql
-- As RPCs filtered dedicadas existem? (v145)
SELECT proname FROM pg_proc WHERE proname LIKE 'market_ai_filtered_%';

-- Os helpers globais existem? (v144/v146)
SELECT proname FROM pg_proc WHERE proname IN ('_mg_num','_mg_mes','_mg_int','_mkt_num','_mkt_mes');

-- market_global_last_period foi recriada? (v146)
SELECT pg_get_function_result(oid) FROM pg_proc WHERE proname = 'market_global_last_period';
```

Sintoma clássico de migration faltando em produção: erro `function ... does not exist` ou `column ... does not exist` **só em produção**, com dev funcionando.

## 5. Regras obrigatórias ao escrever migrations

1. **Toda `CREATE OR REPLACE FUNCTION` reseta os grants.** Sempre repetir logo em seguida:
   ```sql
   REVOKE ALL ON FUNCTION nome_fn(...) FROM PUBLIC;
   GRANT EXECUTE ON FUNCTION nome_fn(...) TO service_role;
   ```
   Esquecer o REVOKE expõe a RPC (SECURITY DEFINER!) a qualquer papel — já causou incidente (42501/exposição). Todas as migrations `v142`–`v146` refazem esse par para **cada** função que recriam.
2. RPCs de mercado são **SECURITY DEFINER + service_role only**. Não conceder a `authenticated` sem decisão explícita.
3. Nomes de tabela/coluna das bases dedicadas são case-sensitive — sempre aspas duplas com a grafia exata (`"EXP_CHILE"."YER"`).
4. Se o tipo de retorno de uma função mudar, use `DROP FUNCTION IF EXISTS` antes do `CREATE` (foi o caso de `market_global_last_period` na v146).
5. Idempotência: preferir `CREATE OR REPLACE` / `IF NOT EXISTS` para permitir re-execução segura. As migrations `v142`–`v146` são idempotentes.
6. **`schema.sql` está desatualizado.** Nunca usá-lo como referência do estado atual — a verdade são os arquivos de migration + o banco.

## 6. Pendências de inspeção

- [ ] Criar tabela `schema_migrations(version, applied_at)` e passar a registrar cada aplicação manual.
- [ ] Unificar as trilhas de diretórios ou documentar formalmente a divisão.
- [ ] Automatizar a checagem de ACLs pós-migration (ver `ia-de-mercado-seguranca-rpcs.md` §4.1).
- [ ] Regenerar ou aposentar o `schema.sql` obsoleto.
