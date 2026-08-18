# IA de Mercado — Pacotes Avulsos de Créditos

> Definições, fluxo de compra, backend, banco de dados e administração dos pacotes avulsos de créditos IA.
> Revisado contra `stripe.ts`, `revenuecat.ts`, `creditUtils.ts` e a migration `v142`/`v143`.

---

## 1. O que são os pacotes avulsos

Compras únicas (one-time) de créditos IA que somam ao saldo do usuário **além** da cota mensal do plano.

- Não substituem o plano — somam ao saldo existente.
- Têm validade de **1 ano** a partir da compra (`one_time_credits_expires_at`).
- O saldo remanescente **não** se perde quando o plano renova mensalmente.
- Compra via **Stripe Checkout** (web e Android) ou **RevenueCat IAP** (iOS).

---

## 2. Pacotes disponíveis

Seed em `artifacts/ibhub/supabase/v142_ia_credit_packages.sql`. Fonte de verdade em produção: tabela `credit_packages`.

| ID | Label | Créditos IA | Preço (BRL) | Preço/crédito |
|---|---|---|---|---|
| `ia_20` | 20 Créditos IA | 20 | R$ 100,00 | R$ 5,00 |
| `ia_30` | 30 Créditos IA | 30 | R$ 150,00 | R$ 5,00 |
| `ia_50` | 50 Créditos IA | 50 | R$ 250,00 | R$ 5,00 |
| `ia_100` | 100 Créditos IA | 100 | R$ 500,00 | R$ 5,00 |
| `ia_200` | 200 Créditos IA | 200 | R$ 800,00 | R$ 4,00 |

Preço em centavos na coluna `price_brl` (ex: 10000 = R$ 100,00). Pacotes antigos ficam com `active=false`.

---

## 3. Pool de créditos (ai_ia_credits)

| Campo | Significado |
|---|---|
| `credits_remaining` | Saldo atual disponível para uso |
| `credits_total` | Cota mensal do plano (não inclui avulsos) |
| `period_start` | Início do ciclo mensal atual |
| `one_time_credits_expires_at` | Data de expiração dos créditos avulsos |

A compra chama `addOneTimeIaCredits(userId, qty)` que incrementa `credits_remaining` sem alterar `credits_total`; a expiração fica em 1 ano.

---

## 4. Fluxo de compra — Web (Stripe)

**Componente:** `artifacts/web/src/components/CreditShopModal.tsx` (via `/mercado` → "Comprar Créditos").

```
Usuário seleciona pacote
    → POST /stripe/create-credit-checkout-session { packageId }
    → API cria Stripe Checkout Session one-time (BRL) com metadata de créditos
    → { url } → redireciona para o Stripe
    → pagamento → webhook POST /stripe/webhook
    → checkout.session.completed → grava credit_purchase_log → addOneTimeIaCredits
```

---

## 5. Fluxo de compra — Mobile iOS (RevenueCat)

iOS usa RevenueCat IAP (obrigatório pela App Store). Product IDs: `ibhub_credits_20/30/50/100/200`.

```
Purchases.purchasePackage(pkg) → App Store processa
    → cliente envia { productIdentifier, transactionId } para
      POST /api/revenuecat/grant-credits (Bearer token)
    → backend verifica a compra na RC v1 API
    → dedupe via credit_purchase_log (checkout_session_id = "rc_" + transactionId)
    → addOneTimeIaCredits(userId, credits)
```

> ⚠️ **Validação obrigatória:** o `transactionId` enviado pelo cliente **precisa existir em `non_subscriptions[productIdentifier]`** do subscriber no RevenueCat. Se não houver correspondência, o endpoint recusa (não credita). Isso impede que um cliente forje um `transactionId` para ganhar créditos.

---

## 6. Fluxo de compra — Mobile Android/outros (Stripe)

Android usa Stripe via `WebBrowser.openAuthSessionAsync(url)` a partir de `POST /stripe/create-credit-checkout-session`. Depois segue o mesmo webhook do fluxo web.

---

## 7. Rollback do `credit_purchase_log` em falha de grant

Tanto no Stripe quanto no RevenueCat, o registro em `credit_purchase_log` é gravado **antes** de creditar o saldo (para dedupe). Se o `addOneTimeIaCredits` falhar, o registro é **desfeito** para permitir nova tentativa idempotente:

- **Stripe** (`stripe.ts`, ~681–705 no `checkout.session.completed` e ~769–791 no `async_payment_succeeded`):
  ```
  insert credit_purchase_log(checkout_session_id = sess.id)
  try { addOneTimeIaCredits(...) }
  catch (grantErr) {
    delete credit_purchase_log where checkout_session_id = sess.id
    log "credit grant failed — purchase log rolled back for retry"
    throw grantErr
  }
  ```
- **RevenueCat** (`revenuecat.ts`, ~133–195): mesmo padrão, com `checkout_session_id = "rc_" + transactionId`; em falha do grant faz `delete ... where checkout_session_id = dedupeId` e loga `"balance update failed — log row rolled back"`.

Após o grant bem-sucedido, ambos atualizam `ia_credits_granted` no registro (best-effort; aviso se a coluna não existir em ambiente pré-v143).

---

## 8. Webhook Stripe — eventos tratados

- `checkout.session.completed` (pagamento síncrono).
- `checkout.session.async_payment_succeeded` (boleto/assíncrono).

Ambos: verificam `metadata.credit_package_id`; leem os créditos do metadata; gravam `credit_purchase_log` (unique em `checkout_session_id` → **idempotente**); creditam via `addOneTimeIaCredits`; fazem rollback em falha (§7).

---

## 9. Banco de dados

- **`credit_packages`** — `id`, `label`, `ai_credits`, `revelation_credits`, `ia_credits`, `price_brl` (centavos), `stripe_price_id` (opcional, não usado ativamente), `active`, `sort_order`, `created_at`. RLS: público lê ativos.
- **`credit_purchase_log`** — `checkout_session_id` (UNIQUE — Stripe `cs_...` ou `rc_<txn>`), `user_id`, `ia_credits_granted`, `credited_at`. Service-role only.
- **`ai_ia_credits`** — pool comum (ver §3). RLS: usuário lê o próprio saldo.
- **`ai_credit_usage_log`** — `credit_type` (`market_ia`), `credits_used`, `created_at`.

---

## 10. Consumo de créditos

`consumeIaCredit(userId)` em `creditUtils.ts`: usa a RPC atômica `consume_ia_credit` (v143); consome a cota mensal antes dos avulsos; registra em `ai_credit_usage_log`. **1 crédito por resposta válida do chat** (ver `ia-de-mercado-consumo-de-creditos.md` para as exceções).

**Referral:** trigger de `v142` concede +5 créditos IA ao indicador quando um indicado se cadastra.

---

## 11. Administração

- **Web:** `artifacts/web/src/pages/admin/AdminPlanBuilder.tsx` (`/admin/creditos-mercado` → aba "Pacotes"): listar/criar/editar/ativar/desativar pacotes.
- **API (requireAdmin):** `GET /admin/ia-credits/overview`, `POST /admin/ia-credits/packages`, `PATCH /admin/ia-credits/packages/:id`.
- **Ajuste manual:** CRM mobile (`artifacts/ibhub/app/admin/crm.tsx`) + rota de ajuste em `admin.ts`.

---

## 12. Como adicionar um novo pacote

**Web:** criar pelo painel admin (label, créditos IA, preço BRL, ordem) — disponível imediatamente para Stripe.

**Via SQL:** inserir em `credit_packages` e aplicar no SQL Editor.

**iOS (RevenueCat):** criar produto consumível no App Store Connect (`ibhub_credits_<n>`), adicionar ao offering, atualizar o `CREDIT_PACK_MAP` **no mobile** (`revenuecat.tsx`) e **no backend** (`revenuecat.ts`), e submeter à App Store. Para Stripe (web/Android) não há etapa extra — o preço é criado inline a partir de `price_brl`.

---

## 13. Arquivos relevantes

| Arquivo | Responsabilidade |
|---|---|
| `artifacts/ibhub/supabase/v142_ia_credit_packages.sql` | Seed dos pacotes + trigger de referral |
| `artifacts/ibhub/supabase/v143_ia_credit_packs_alignment.sql` | RPCs atômicos + colunas de rastreio/expiração |
| `artifacts/api-server/src/routes/stripe.ts` | credit-packages, create-session, webhook, rollback |
| `artifacts/api-server/src/routes/revenuecat.ts` | grant-credits (iOS), validação de non_subscriptions, rollback |
| `artifacts/api-server/src/lib/creditUtils.ts` | pool ai_ia_credits, consumeIaCredit, addOneTimeIaCredits |
| `artifacts/api-server/src/routes/admin.ts` | Admin CRUD de pacotes e overview |
| `artifacts/ibhub/app/credit-shop.tsx` | Tela de compra no mobile |
| `artifacts/web/src/components/CreditShopModal.tsx` | Modal de compra na web |
