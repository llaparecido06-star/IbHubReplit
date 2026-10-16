---
name: RevenueCat purchase verification
description: Provider authentication pitfalls and the separation between store entitlements, catalog plans and purchase settlement.
---

## Server verification must not identify itself as an iOS SDK
Do not combine a RevenueCat server secret with the `X-Platform: ios` header.

**Why:** The provider rejects this combination with error 7243 ("Secret API keys should not be used in your app"), even though the request originates on our server. OAuth/v2 credentials also do not necessarily work with the v1 subscriber endpoint.
**How to apply:** Use authentication supported by the specific endpoint. The read-only v1 subscriber endpoint accepts the existing app public SDK key; never log authorization headers.

## A failed app synchronization does not undo a store purchase
Verify the store transaction and entitlement before suggesting that the customer pays again.

**Why:** A production store purchase can succeed before the separate backend synchronization fails. Treating the resulting app error as a payment failure risks charging the customer twice.
**How to apply:** Check production versus sandbox, account linkage, pending payment and active access. Distinguish the transaction record from Apple financial settlement and delayed reporting.

## Store lifecycle delivery needs durable acceptance
Persist authenticated lifecycle events before acknowledging them; current provider state, not the event's alleged plan, controls access.

**Why:** RevenueCat stops webhook delivery after five retries, while a purchase or renewal may occur with the app closed. An in-memory callback or client-only recovery cannot guarantee eventual reconciliation after an outage.
**How to apply:** Reuse the durable queue, user leases and atomic plan/credit commit. Publish database claim compatibility before introducing new job types, because old published workers share the external Supabase queue.

## Store entitlement names and catalog IDs are separate namespaces
Never assume the RevenueCat entitlement lookup key is a valid database plan ID.

**Why:** Product branding has been renamed independently of historical database IDs. Persisting the store's label can grant a nominal paid plan while leaving its catalog-based features and monthly credits at zero.
**How to apply:** Verify the live catalog and the store product's actual commercial tier before mapping entitlements. Keep the mapping explicit; synchronize credits using the existing central RPC rather than assigning guessed quotas.

## Apple credits follow the subscription anniversary
The user explicitly chose to renew Apple credits with the subscription, not on the first day of the calendar month. Moving that anniversary must preserve remaining balances, spent usage and valid extras.

**Why:** A calendar-default credit cycle can replenish credits before the corresponding Apple renewal. Simply changing the anchor can also look like a new credit period and wrongly restore already spent credits.
**How to apply:** Verify the nominal store dates, preserve end-of-month anniversaries, and never derive the anchor from a grace-period extension. Rebase wallet period markers atomically when moving the anchor, then let subsequent cycles renew normally. Preserve Stripe accounts and idempotent event handling.
