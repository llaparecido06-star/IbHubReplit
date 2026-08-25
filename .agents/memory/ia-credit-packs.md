---
name: IA de Mercado credit packs
description: Source of truth and flows for one-time IA credit packs (Stripe + RevenueCat)
---

- Source of truth: `credit_packages` table (`ia_credits` column, ids `ia_20…ia_200`, seeded v142). There is NO separate `ia_credit_packages` table — an earlier draft used one and was removed.
- Checkout: single route `POST /stripe/create-credit-checkout-session` for ALL pack types; metadata carries `ia_credits`/`ai_credits`/`revelation_credits`; webhook (`completed` + `async_payment_succeeded`) grants from metadata. Inline `price_data` only; `stripe_price_id` column exists but is not used at checkout.
- iOS: RevenueCat consumables `ibhub_credits_20…200` (offering `credit_packs`) → `purchaseCreditPack` in `lib/revenuecat.tsx` → `POST /api/revenuecat/grant-credits`. **Why:** App Store rules bar Stripe steering. Server MUST match client `transactionId` against RC `non_subscriptions[].id` (forged-ID fraud otherwise); dedupe key = `rc_<txnId>` in `credit_purchase_log`.
- One-time credits: tracked in `ai_ia_credits.one_time_credits` + single `one_time_credits_expires_at` (1 year, aggregate per doc — new purchase extends all); survive monthly reset; monthly quota consumed first.
- Grant/consume go through atomic RPCs (`grant_one_time_ia_credits`, `consume_ia_credit`, v143) with read-modify-write fallback pre-migration. Webhook pattern: log row first for idempotency, DELETE it on grant failure so retries re-credit (else paid credits are silently lost).
- Plan quotas (fallback map): free 5, basico/profissional/premium 10, empresa/business 30, executivo/exclusive 80; `plans.ia_credits` overrides.
- Credit-pack eligibility requires both a current paid plan and a valid paid entitlement; `gratuito` and `comunidade_ideal_bi` never qualify, including with a courtesy flag. **Why:** extra credits are paid-plan add-ons, not a path to monetise or extend the free tier. **How to apply:** enforce before checkout, before iOS StoreKit purchase, and again before server-side credit grant.
- Any confirmed plan change must synchronize both independent monthly pools: search AI and Market AI. **Why:** a plan unlock without both balance updates creates mismatched entitlements. **How to apply:** run the shared all-credit adjustment after Stripe and RevenueCat plan updates, annual activation, downgrades, and cancellation.
