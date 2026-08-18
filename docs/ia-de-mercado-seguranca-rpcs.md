# IA de Mercado — Segurança: RPCs, RLS e Modelo de Acesso

> Consolidação do modelo de acesso ao dado analítico. Princípio: **o cliente nunca toca as tabelas de mercado — todo acesso passa pelo API server (service_role)**.

## 1. Modelo em camadas

```
App (usuário autenticado)
   │  JWT
   ▼
API Server (artifacts/api-server) — valida usuário, checa gate de admin, cobra crédito
   │  service_role (supabaseAdmin)
   ▼
RPCs SECURITY DEFINER  ──►  Tabelas analíticas (sem RLS, sem acesso direto do cliente)
```

- O app **não** consulta `market_brasil_imports`, `EXP_*`, `IMP_*`, `market_global`, `market_brasil_retail` diretamente. Essas tabelas não têm RLS/policies que concedam acesso a `authenticated`/`anon`; o único papel que as lê é o `service_role`, e sempre via RPC.
- Quem decide o que o usuário pode ver (e cobra o crédito) é o API server, antes de chamar qualquer RPC.
- **Não há contradição** entre "o cliente não lê as tabelas" e "há leitura direta": a leitura direta acontece **no servidor**, com a chave `service_role`. O cliente nunca lê nem por RPC (não tem `EXECUTE`) nem por SELECT (não tem policy).

## 2. RPCs de mercado

Padrão aplicado em todas as RPCs de mercado (pareto, filtered, aggregates, distinct, séries, globais):

```sql
CREATE OR REPLACE FUNCTION market_ai_... (...) ... SECURITY DEFINER ...;
REVOKE ALL ON FUNCTION market_ai_...(...) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION market_ai_...(...) TO service_role;
```

- **SECURITY DEFINER**: a função roda com privilégios do dono e lê tabelas sem RLS — por isso o REVOKE é vital.
- **Somente `service_role`** tem `EXECUTE`. Não existe `GRANT TO authenticated` em RPC de mercado. Confirmado nas migrations `v143`–`v146`: cada `CREATE OR REPLACE FUNCTION` é seguido de `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE ... TO service_role` (inclusive nos helpers `_mg_num`, `_mg_int`, `_mg_mes`, `_mkt_num`, `_mkt_mes` e nas RPCs `consume_ia_credit`, `grant_one_time_ia_credits`).
- ⚠️ **Toda `CREATE OR REPLACE` reseta os grants para PUBLIC.** O par REVOKE/GRANT precisa ser repetido em cada migration que recria a função — esquecer isso já causou erro 42501 e é o risco nº 1 de exposição acidental.

## 3. Ownership de sessões

- `POST /market-ai/chat` valida a posse do histórico: `loadHistory(sessionId, userId)` consulta `market_ai_sessions.user_id` e **só carrega o histórico se o dono for o próprio usuário** (caso contrário retorna vazio). Isso impede que alguém injete `session_id` de outra pessoa para ler mensagens alheias.
- `GET /market-ai/sessions` e `GET /market-ai/sessions/:id` também filtram por `user_id`.

## 4. RLS por grupo de tabela

| Grupo | RLS | Policies |
|---|---|---|
| Tabelas analíticas (`market_brasil_imports`, `EXP_*`, `IMP_*`, `market_global`, `market_brasil_retail`) | Sem RLS | Nenhuma — acesso exclusivo via service_role/RPCs (SECURITY DEFINER) |
| `ai_ia_credits` | ✅ | Usuário lê o próprio saldo; escrita só service_role |
| `market_ai_sessions` / `market_ai_messages` | ✅ | Usuário gerencia só as próprias sessões/mensagens (reforçado no servidor por ownership) |
| `market_ai_missed_searches` | ✅ | Acesso de `authenticated` **negado**; só service_role |
| `credit_packages` | ✅ | Público lê pacotes ativos; escrita só service_role |
| `credit_purchase_log` | ✅ | Sem policies — só service_role (dedupe de compras) |

## 5. Gate de acesso ao chat

`MARKET_AI_ADMIN_ONLY = true` em `marketAi.ts` restringe `POST /market-ai/chat` a admins (`isMarketAiAdmin`) enquanto o produto não é lançado. Remover o gate faz parte do checklist de lançamento.

## 6. Superfícies de exposição a vigiar

1. **Grants resetados** (§2) — checagem periódica:
   ```sql
   SELECT p.proname, pg_get_userbyid(p.proowner) AS owner,
          array_to_string(p.proacl::text[], ', ') AS acl
   FROM pg_proc p
   WHERE p.proname LIKE 'market_ai%'
      OR p.proname LIKE 'market_brasil%'
      OR p.proname LIKE 'market_global%'
      OR p.proname IN ('_mg_num','_mg_int','_mg_mes','_mkt_num','_mkt_mes','consume_ia_credit','grant_one_time_ia_credits');
   ```
   Qualquer ACL contendo `=X/` para PUBLIC em função SECURITY DEFINER é incidente.
2. **Dados financeiros de BI**: a lista de exportadores (`bi-search`) devolve só campos não-financeiros; o financeiro só sai via endpoint de reveal com débito de crédito. Qualquer endpoint novo que selecione dessas tabelas precisa manter essa separação.
3. **Colunas restritas do retail**: o prompt limita os campos expostos (lista em `docs/bases/retail.md`); mudanças no prompt não podem vazar colunas fora da lista.
4. **Chave service_role**: vive só no API server (`SUPABASE_SERVICE_ROLE_KEY`); nunca em código de app/Expo (`EXPO_PUBLIC_*`).

## 7. Pendências de inspeção

- [ ] Automatizar a checagem de ACLs do §6.1 (passo de validação após cada migration).
- [ ] Avaliar habilitar RLS "deny-all" nas tabelas analíticas como defesa em profundidade.
- [ ] Documentar no template de migration o par REVOKE/GRANT como bloco obrigatório.
