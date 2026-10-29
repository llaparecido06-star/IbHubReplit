---
name: Atomic shared AI credit synchronization
description: Rules for the single wallet consumed by search and Market AI.
---

Search and Market AI consume one shared wallet. The plan's `ai_search_credits`
quota is canonical; Professional grants 40 total credits usable on either front.
The free/Gratuito plan grants no recurring credits; see
market-ai-free-credit-renewal.md for the owner's policy and extra-credit exception.
The former IA wallet is only a temporary compatibility mirror and must never be
treated as a second entitlement.

**Why:** Separate quotas incorrectly showed Professional users as having 10 IA
credits in addition to 40 search credits. Combining balances also requires
preserving usage already spent on both fronts without restoring or double
counting credits.

**How to apply:** Debit, renew, grant and adjust the canonical wallet through
row-locking RPCs. Paid purchase idempotency and all grants must share one
transaction. Preserve valid one-time credits and expiry, fail closed on
concurrent exhaustion, and mirror only for legacy readers.

Stripe customers may have multiple subscriptions after a failed checkout followed by a successful retry. Events from an older inactive subscription or invoice must never overwrite the current active subscription recorded on the profile.

A successful payment and synchronized AI wallet do not prove that reveal
benefits are available. A persisted zero reveal override takes precedence over
the paid catalogue; the AI synchronization does not remove it.

**Why:** A real first purchase on the new merchant correctly activated Basic
and its ten shared AI credits, but a zero override still blocked the two
catalogue revelations. The missing reveal-wallet row alone was not the cause.

**How to apply:** Verify both wallet families and effective overrides after
paid activation. Distinguish a free-plan legacy restriction from an intentional
administrative restriction before removing it; never clear all paid-user
overrides indiscriminately. Authorized repairs must preserve consumed credits,
valid extras and unrelated wallets, and be idempotent.

Paid activation must synchronize reveal benefits in the same database
transaction as the profile transition and canonical AI synchronization.

**Why:** A separate post-update AI call can succeed while the paid reveal
entitlement remains unavailable. Enforcing activation centrally covers Stripe,
RevenueCat and authorized CRM changes without depending on opening a wallet
screen. A wallet failure must roll the activation back so provider delivery can
retry; acknowledging a partially activated purchase is not success.

**How to apply:** Preserve the published AI authorization function and its
ownership. Release mandatory free-policy zeros only on a qualifying transition,
preserve explicit administrative zeros, and never use a new rollout to
reinterpret or refill existing paid wallets in bulk.

The published reveal wallet can lack the explicit one-time-credit columns
present in the AI wallet. Do not infer the reveal schema from the AI schema or
from a newer migration file.

**Why:** A trigger tested against a fixture with extra reveal columns failed
against production's actual row type and rolled back paid activations. An
installation preserving all existing rows did not prove the trigger could run.

**How to apply:** Read the live column contract before changing financial
triggers, test the actual legacy baseline as well as the newer schema, and
validate the executed activation path in an isolated clone. Do not repair this
by inventing extra balances or silently changing the wallet representation.
Include the legacy SQL contract in the default automated validation, not only
an optional manual check.

A successful database request is not sufficient proof of a profile update;
require the affected profile identity before acknowledging a paid activation.

**Why:** A filtered update can affect no rows without returning a database error.
Treating that as activation would conceal a missing profile or a concurrent change.

**How to apply:** Missing affected-row evidence must leave the provider event
retryable, without reporting success or proceeding to activation notifications.

Manual access recovery is not evidence that the provider's webhook succeeded.
Never mark a failed payment event complete merely because its profile was repaired.

**Why:** Stripe accepts a redelivery request before asynchronous processing
finishes. Treating that acceptance as delivery can conceal another activation
failure or skip the existing idempotent post-activation work.

**How to apply:** Prefer provider-originated redelivery of the original event,
not synthetic signatures. Verify server completion, provider delivery state and
unchanged consumption/extras afterward. A financial schema fix applied directly
to the external database does not require publishing unchanged application code.

**Why:** Delayed `incomplete_expired`, deletion, and failed-invoice events from an abandoned checkout can arrive after a different subscription is already active and paid.

**How to apply:** Compare the event's subscription ID with the profile's current subscription ID. Ignore inactive/deletion/payment-failure events for non-current subscriptions; write the configured Plan Builder ID to the profile. In this project, `professional` is real and must not be rewritten to nonexistent `profissional`.

Company sharing is permission to spend the contracting owner's remaining canonical wallet, not a transfer or copy of credits to the company or its members. A member must choose the company wallet explicitly; missing or unvalidated selections must not silently spend personal credits.

**Why:** Copying a balance restores already-spent credits, while silently falling back after an authorization or options failure can charge the wrong person.

**How to apply:** Validate current company ownership, active subscription and membership at debit time in a transactional RPC; keep the actor/session distinct from the wallet owner. Block spending while a previously selected wallet cannot be validated.

The requested company-sharing flow is for IA de Mercado credits. Importer lists remain free, and reveal actions retain their existing personal-credit rules; do not change BI/reveal billing as a side effect of improving company sharing.

This constraint applies to the existing company-sharing flow and legacy contracts. For the separately authorized new individual top-tier guest offer, the owner explicitly approved sharing both AI and reveal wallets; see [the new access model](enterprise-per-access-model.md). Do not extend that new offer to legacy companies or existing individual subscribers automatically.

**Why:** The owner clarified this distinction after a review mistakenly treated free BI lists and reveal billing as part of the company-wallet charging issue.

**How to apply:** Scope changes to company-wallet selection and debits in IA de Mercado; confirm any proposed extension to other search surfaces before changing their billing or wallet routing.