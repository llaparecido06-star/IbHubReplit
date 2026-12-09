// Webhook Stripe: customer.subscription.deleted.
import { type Request } from "express";
import Stripe from "stripe";
import { applyPlanChangeToAllCredits } from "../creditUtils.js";
import { enqueueSubscriptionCancelledEmail } from "../subscriptionEmail.js";
import { getPeriodEnd, getProfileSubscriptionState, hasSubscriptionEntitlement, normalizePlanId, resolveUserId, updateProfileOrThrow } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleCustomerSubscriptionDeleted({ req, stripe, account, event }: StripeWebhookContext): Promise<void> {
  const sub    = event.data.object as Stripe.Subscription;
  const custId = typeof sub.customer === "string" ? sub.customer : undefined;
  const userId = await resolveUserId(sub.metadata?.supabase_user_id, custId, account);
  if (userId) {
    const current = await getProfileSubscriptionState(userId);
    if (current.subscriptionId !== sub.id || current.account !== account) {
      req.log.warn(
        {
          userId,
          ignoredSubscriptionId: sub.id,
          activeSubscriptionId: current.subscriptionId,
        },
        "ignored deletion of a non-current subscription",
      );
      return;
    }
    const live = await stripe.subscriptions.retrieve(sub.id);
    if (hasSubscriptionEntitlement(live.status)) return;
    const periodEnd = getPeriodEnd(live);
    await updateProfileOrThrow(userId, {
      plan: current.annualUntil && Date.parse(current.annualUntil) > Date.now() ? current.plan : "gratuito",
      stripe_subscription_status: "canceled",
      ...(periodEnd ? { stripe_current_period_end: periodEnd } : {}),
    });
    // Revert credits to the free plan allocation
     await applyPlanChangeToAllCredits(userId);
     const cancelledPlan = normalizePlanId(sub.metadata?.plan) ?? current.plan;
     if (cancelledPlan && cancelledPlan !== "gratuito") {
       await enqueueSubscriptionCancelledEmail({
         userId,
         planId: cancelledPlan,
         accessUntil: periodEnd,
         provider: "stripe",
         cancellationKey: `stripe:${sub.id}:${periodEnd ?? "ended"}`,
       });
     }
     req.log.info({ userId }, "all credit pools synchronized after subscription cancellation");
  }
}
