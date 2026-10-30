import { randomUUID } from "node:crypto";
import { createSupabaseClient } from "./supabase.js";
import { fetchRevenueCatSubscriber } from "./revenuecatClient.js";
import { runWithDistributedLease } from "./distributedLease.js";
import { enqueueSubscriptionActivatedEmail, enqueueSubscriptionCancelledEmail } from "./subscriptionEmail.js";
import { logger } from "./logger.js";
import { revenueCatBillingDay } from "./revenuecatBillingCycle.js";

const db = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export const REVENUECAT_PLAN_IDS: Record<string, string> = {
  premium: "professional", exclusivo: "empresa", business: "executivo",
};
const PRIORITY = ["business", "exclusivo", "premium"];
type Entitlement = { expires_date: string | null; grace_period_expires_date?: string | null; product_identifier: string };
export type SubscriberSnapshot = {
  request_date_ms: number;
  subscriber: {
    entitlements: Record<string, Entitlement>;
    subscriptions?: Record<string, {
      is_sandbox: boolean; store: string; refunded_at?: string | null;
      grace_period_expires_date?: string | null;
      purchase_date?: string; original_purchase_date?: string; expires_date?: string | null;
    }>;
  };
};
export interface SubscriptionSyncResult {
  plan: string;
  previous_plan: string;
  changed: boolean;
  replayed?: boolean;
  protected?: boolean;
  applied?: boolean;
  access_until?: string | null;
}

/** Invalid or incomplete provider replies are availability failures, not expiration. */
export function verifyRevenueCatSnapshot(value: unknown): {
  plan: string; observedAt: number; accessUntil: string | null; billingDay: number | null; snapshot: SubscriberSnapshot;
} {
  const data = value as SubscriberSnapshot;
  if (!data || !Number.isSafeInteger(data.request_date_ms) || data.request_date_ms <= 0
    || !data.subscriber?.entitlements || typeof data.subscriber.entitlements !== "object"
    || Array.isArray(data.subscriber.entitlements)) {
    throw new Error("Incomplete RevenueCat subscriber snapshot");
  }
  for (const id of PRIORITY) {
    const entitlement = data.subscriber.entitlements[id];
    if (!entitlement) continue;
    if (typeof entitlement.product_identifier !== "string"
      || !(entitlement.expires_date === null || typeof entitlement.expires_date === "string")) {
      throw new Error("Invalid RevenueCat entitlement");
    }
    const subscription = data.subscriber.subscriptions?.[entitlement.product_identifier];
    // This integration fulfills real Apple subscriptions only. A test purchase
    // must never unlock production access, nor be interpreted as an expiration.
    if (!subscription || subscription.is_sandbox !== false || subscription.store !== "app_store") {
      throw new Error("Production App Store subscription could not be verified");
    }
    let expiry = entitlement.expires_date;
    let endsAt = expiry === null ? Infinity : Date.parse(expiry);
    if (Number.isNaN(endsAt)) throw new Error("Invalid RevenueCat expiration");
    for (const grace of [entitlement.grace_period_expires_date, subscription.grace_period_expires_date]) {
      if (grace == null) continue;
      const graceAt = Date.parse(grace);
      if (!Number.isFinite(graceAt)) throw new Error("Invalid RevenueCat grace period");
      if (graceAt > endsAt) { expiry = grace; endsAt = graceAt; }
    }
    if (subscription.refunded_at != null) {
      const refundedAt = Date.parse(subscription.refunded_at);
      if (!Number.isFinite(refundedAt) || refundedAt > Date.now()) throw new Error("Invalid RevenueCat refund");
      continue;
    }
    if (endsAt <= Date.now()) continue;
    return { plan: REVENUECAT_PLAN_IDS[id], observedAt: data.request_date_ms, accessUntil: expiry,
      billingDay: revenueCatBillingDay(subscription), snapshot: data };
  }
  return { plan: "gratuito", observedAt: data.request_date_ms, accessUntil: null, billingDay: null, snapshot: data };
}

/**
 * All callers (signed-in app and provider webhook) share the same fenced,
 * transactional commit. A webhook's event name/date/plan never grants access.
 */
export async function synchronizeRevenueCatSubscription(
  userId: string, eventId?: string,
): Promise<SubscriptionSyncResult> {
  const owner = randomUUID();
  let result: SubscriptionSyncResult | undefined;
  const acquired = await runWithDistributedLease(`revenuecat:${userId}`, async () => {
    const response = await fetchRevenueCatSubscriber(userId);
    if (!response.ok) throw new Error(`RevenueCat verification unavailable (${response.status})`);
    const verified = verifyRevenueCatSnapshot(await response.json());
    const { data, error } = await db.rpc("apply_revenuecat_subscription_snapshot_v2", {
      p_user_id: userId,
      p_event_id: eventId ?? `client:${randomUUID()}`,
      p_plan: verified.plan,
      p_observed_at_ms: verified.observedAt,
      p_access_until: verified.accessUntil,
      p_lease_owner: owner,
      p_billing_day: verified.billingDay,
    });
    if (error) throw new Error(`RevenueCat subscription commit failed: ${error.message}`);
    if (!data || typeof data.plan !== "string") throw new Error("Invalid RevenueCat commit result");
    result = data as SubscriptionSyncResult;
    // Existing email enqueue helpers deduplicate their activation/cancellation keys.
    // Subscription access and credits never depend on email provider availability.
    if (result.changed && !result.protected && !result.replayed) {
      try {
        if (result.plan !== "gratuito" && result.plan !== result.previous_plan) {
          await enqueueSubscriptionActivatedEmail({
            userId, planId: result.plan, billingCycle: "mensal", provider: "apple",
            activationKey: `revenuecat:${userId}:${result.plan}:${verified.accessUntil ?? "lifetime"}`,
          });
        } else if (result.plan === "gratuito" && result.previous_plan !== "gratuito") {
          await enqueueSubscriptionCancelledEmail({
            userId, planId: result.previous_plan, provider: "apple",
            accessUntil: result.access_until ?? null,
            cancellationKey: `revenuecat:${userId}:${result.previous_plan}:${verified.observedAt}`,
          });
        }
      } catch (error) {
        logger.error({ err: error }, "RevenueCat subscription email enqueue failed");
      }
    }
  }, { ownerToken: owner, leaseSeconds: 120 });
  if (!acquired || !result) throw new Error("RevenueCat synchronization is busy; retry later");
  return result;
}
