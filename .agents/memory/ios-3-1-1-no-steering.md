---
name: iOS 3.1.1 reader-style gating
description: App Store anti-steering decision — iOS must never show external purchase mentions, prices, or site URLs for plans/credits
---

# iOS follows the reader-app model (no IAP, no steering)

## Historical policy — superseded

The reader-only decision below is historical, not the current iOS purchase
policy. iOS now has RevenueCat in-app purchases; consult the current store
configuration and [purchase verification policy](revenuecat-iap-architecture.md).
Do not restore a blanket ban on iOS purchases based on this historical note.

**Why:** Preserving an earlier App Store rejection as if it were the current
commercial decision would incorrectly disable the subsequently adopted IAP flow.

**How to apply:** Keep the rejection details as context for external-purchase
steering, not as instructions to remove supported Apple in-app purchases.

## Original decision

**Rule:** On iOS (`Platform.OS === "ios"`), the app must never show: purchase buttons, plan/credit prices, discount badges, billing toggles, or ANY text directing users to the website ("acesse ibhub.com.br", "no seu navegador", etc.). Only neutral phrasing is allowed: "Não é possível assinar/comprar pelo aplicativo."

**Why:** Apple rejected v1.0 build 33 (July 2026) under Guideline 3.1.1 on the Brazil storefront — the External Purchase Link entitlement only exists for the US storefront, so even informational "buy on our site" texts are violations. The owner explicitly chose to remove steering (Spotify/Netflix model) instead of implementing IAP/RevenueCat, to avoid Apple's 15–30% commission.

**How to apply:** Any new screen or text touching plans, subscriptions, credits, upgrades, or paywalls must be iOS-gated. Registration shows only the free plan on iOS (no paid plan cards/prices). In-app navigation to the subscription screen is fine (it shows only the current plan on iOS). Content-sharing links (post/group/referral URLs) and legal contact emails are fine — the ban is on purchase direction only. Grep `navegador|ibhub.com.br` in the ibhub app before any App Store submission.

Related: account deletion (5.1.1) lives at Settings → Excluir Conta / Privacidade e Segurança → double-confirm → `DELETE /users/me`; it existed in build 33 but the reviewer missed it — respond with a screen recording.
