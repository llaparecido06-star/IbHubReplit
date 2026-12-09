// Webhook Stripe: checkout.session.async_payment_succeeded.
// Delayed payment methods (e.g. boleto) complete asynchronously — same credit logic
import { type Request } from "express";
import Stripe from "stripe";
import { applyPlanChangeToAllCredits } from "../creditUtils.js";
import { dualStripeReady } from "../stripeAccounts.js";
import { enqueueSubscriptionActivatedEmail } from "../subscriptionEmail.js";
import { canFulfillCreditPurchase, fulfillCreditPurchase, getProfileSubscriptionState, normalizePlanId, resolveUserId, updateProfileOrThrow } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleCheckoutSessionAsyncPaymentSucceeded({ req, account, event }: StripeWebhookContext): Promise<void> {
  const sess   = event.data.object as Stripe.Checkout.Session;
  const custId = typeof sess.customer === "string" ? sess.customer : undefined;
  const userId = await resolveUserId(sess.metadata?.supabase_user_id, custId, account);
  if (!userId) return;

  if (sess.metadata?.credit_package_id) {
    if (!await canFulfillCreditPurchase(userId, sess.id, req.log)) return;

    const iaCredits         = parseInt(sess.metadata.ia_credits         ?? "0", 10);
    const aiCredits         = parseInt(sess.metadata.ai_credits         ?? "0", 10);
    const revelationCredits = parseInt(sess.metadata.revelation_credits ?? "0", 10);
    const unifiedAiCredits = Math.max(iaCredits, aiCredits);
    if (!await fulfillCreditPurchase(sess.id, userId, unifiedAiCredits, revelationCredits)) {
      req.log.info({ sessionId: sess.id }, "async credit purchase already processed — skipping");
      return;
    }
    req.log.info({ sessionId: sess.id, userId, iaCredits, aiCredits, revelationCredits }, "async one-time credits granted");
  } else if (sess.metadata?.annual_mode === "onetime" && sess.payment_status === "paid") {
    const plan = normalizePlanId(sess.metadata?.plan);
    if (!plan) return;
    const current = await getProfileSubscriptionState(userId);
    if (current.subscriptionId && ["active","trialing","past_due"].includes(current.status ?? "")) return;
    const expiresAt = new Date(sess.created * 1000);
    expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    await updateProfileOrThrow(userId, {
      annual_plan: plan, annual_plan_expires_at: expiresAt.toISOString(), plan,
      ...(dualStripeReady() ? { stripe_annual_account: account } : {}),
    });
    await applyPlanChangeToAllCredits(userId);
    await enqueueSubscriptionActivatedEmail({
      userId, planId: plan, billingCycle: "anual", provider: "stripe",
      activationKey: `stripe-annual:${sess.id}:${plan}`,
      paymentConfirmed: true,
    });
  }
}
