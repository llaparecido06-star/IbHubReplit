---
name: Atomic paid-plan credit synchronization
description: Rules for synchronizing search and Market AI wallets after subscription changes.
---

Paid-plan changes must synchronize the search and Market AI wallets in one database transaction, using the plan read under the same profile lock.

**Why:** Provider webhooks can be retried, concurrent purchases/consumption can happen, and Supabase query errors do not reject automatically. Fire-and-forget or application-side read/compute/write can acknowledge payment while one wallet fails or overwrite fresh credits.

**How to apply:** Await synchronization before acknowledging Stripe or RevenueCat; make retries idempotent; preserve one-time credits; renew overdue periods atomically; throw every Supabase error. Resolve aliases to the actual Plan Builder ID instead of assuming the Portuguese ID is canonical.

Stripe customers may have multiple subscriptions after a failed checkout followed by a successful retry. Events from an older inactive subscription or invoice must never overwrite the current active subscription recorded on the profile.

**Why:** Delayed `incomplete_expired`, deletion, and failed-invoice events from an abandoned checkout can arrive after a different subscription is already active and paid.

**How to apply:** Compare the event's subscription ID with the profile's current subscription ID. Ignore inactive/deletion/payment-failure events for non-current subscriptions; write the configured Plan Builder ID to the profile. In this project, `professional` is real and must not be rewritten to nonexistent `profissional`.