// Webhook Stripe: customer.subscription.updated.
import { type Request } from "express";
import Stripe from "stripe";
import { applyPlanChangeToAllCredits } from "../creditUtils.js";
import { dualStripeReady } from "../stripeAccounts.js";
import { enqueueSubscriptionCancelledEmail } from "../subscriptionEmail.js";
import { buildPriceToplanMap, getBillingDay, getPeriodEnd, getProfileSubscriptionState, hasSubscriptionEntitlement, resolvePlanFromSubscription, resolveUserId, updateProfileOrThrow } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleCustomerSubscriptionUpdated({ req, stripe, account, event }: StripeWebhookContext): Promise<void> {
  const sub         = event.data.object as Stripe.Subscription;
  const custId      = typeof sub.customer === "string" ? sub.customer : undefined;
  const userId      = await resolveUserId(sub.metadata?.supabase_user_id, custId, account);
  const priceToplan = await buildPriceToplanMap(account);
  const plan        = resolvePlanFromSubscription(sub, priceToplan, account);
  if (userId) {
    const current = await getProfileSubscriptionState(userId);
    if (current.subscriptionId && (current.subscriptionId !== sub.id || current.account !== account)) {
      // Do not let another account's old event supersede the active owner.
      return;
    }
    // Out-of-order webhooks must not roll an entitlement back.
    const live = await stripe.subscriptions.retrieve(sub.id, { expand: ["items.data.price"] });
    if (live.status !== sub.status || live.items.data[0]?.price.id !== sub.items.data[0]?.price.id) return;
    const incomingEntitled = hasSubscriptionEntitlement(sub.status);
    const currentEntitled = current.status === "active"
      || current.status === "trialing"
      || current.status === "past_due";
    if (
      current.subscriptionId
      && current.subscriptionId !== sub.id
      && currentEntitled
      && !incomingEntitled
    ) {
      req.log.warn(
        {
          userId,
          ignoredSubscriptionId: sub.id,
          ignoredStatus: sub.status,
          activeSubscriptionId: current.subscriptionId,
        },
        "ignored stale inactive subscription update because another subscription is active",
      );
      return;
    }
    const periodEnd  = getPeriodEnd(live);
    const billingDay = getBillingDay(live);
    if (incomingEntitled && !plan) throw new Error("Unknown subscription price; no benefit changed");
    const update: Record<string, unknown> = {
      stripe_subscription_id:     sub.id,
      stripe_subscription_status: sub.status,
      ...(dualStripeReady() ? { stripe_subscription_account: account } : {}),
      ...(periodEnd  ? { stripe_current_period_end: periodEnd } : {}),
      ...(billingDay ? { billing_day: billingDay }               : {}),
    };
    if (incomingEntitled && plan) {
      update.plan = plan;
    } else {
      update.plan = "gratuito";
    }
    await updateProfileOrThrow(userId, update);
    // Adjust AI credits immediately on upgrade or downgrade
    if ((incomingEntitled && plan) || !incomingEntitled) {
      await applyPlanChangeToAllCredits(userId);
      req.log.info(
        { userId, plan: incomingEntitled ? plan : "gratuito", status: sub.status },
        "all credit pools synchronized after subscription update",
      );
    }
    if (sub.cancel_at_period_end) {
      const cancelledPlan = plan ?? current.plan;
      if (cancelledPlan && cancelledPlan !== "gratuito") {
        await enqueueSubscriptionCancelledEmail({
          userId,
          planId: cancelledPlan,
          accessUntil: periodEnd,
          provider: "stripe",
          cancellationKey: `stripe:${sub.id}:${periodEnd ?? "scheduled"}`,
        });
      }
    }
  }
}
