// Webhook Stripe: checkout.session.completed.
import { type Request } from "express";
import Stripe from "stripe";
import { applyPlanChangeToAllCredits } from "../creditUtils.js";
import { dualStripeReady } from "../stripeAccounts.js";
import { enqueueSubscriptionActivatedEmail } from "../subscriptionEmail.js";
import { isPaidOnboardingCheckout } from "../subscriptionOnboarding.js";
import { buildPriceToplanMap, canFulfillCreditPurchase, fulfillCreditPurchase, getBillingDay, getPeriodEnd, getProfileSubscriptionState, hasSubscriptionEntitlement, normalizePlanId, resolvePlanFromSubscription, resolveUserId, updateProfileOrThrow } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleCheckoutSessionCompleted({ req, stripe, account, event }: StripeWebhookContext): Promise<void> {
  const sess   = event.data.object as Stripe.Checkout.Session;
  const custId = typeof sess.customer === "string" ? sess.customer : undefined;
  const userId = await resolveUserId(sess.metadata?.supabase_user_id, custId, account);
  if (!userId) return;

  // ── One-time credit purchase ──────────────────────────────────────────
  if (sess.metadata?.credit_package_id) {
    // Require confirmed payment before granting credits
    if (sess.payment_status !== "paid") {
      req.log.warn({ sessionId: sess.id, payment_status: sess.payment_status },
        "credit checkout session not yet paid — deferring to async_payment_succeeded");
      return;
    }

    if (!await canFulfillCreditPurchase(userId, sess.id, req.log)) return;

    const iaCredits         = parseInt(sess.metadata.ia_credits         ?? "0", 10);
    const aiCredits         = parseInt(sess.metadata.ai_credits         ?? "0", 10);
    const revelationCredits = parseInt(sess.metadata.revelation_credits ?? "0", 10);
    const unifiedAiCredits = Math.max(iaCredits, aiCredits);
    if (!await fulfillCreditPurchase(sess.id, userId, unifiedAiCredits, revelationCredits)) {
      req.log.info({ sessionId: sess.id }, "credit purchase already processed — skipping duplicate webhook");
      return;
    }
    req.log.info({ sessionId: sess.id, userId, iaCredits, aiCredits, revelationCredits }, "one-time credits granted");
    return;
  }

  // ── One-time annual payment ───────────────────────────────────────────
  if (sess.metadata?.annual_mode === "onetime") {
    if (sess.payment_status !== "paid") return;
    const plan = normalizePlanId(sess.metadata?.plan);
    if (plan) {
      const current = await getProfileSubscriptionState(userId);
      if (current.subscriptionId && ["active","trialing","past_due"].includes(current.status ?? "")) return;
      const expiresAt = new Date(sess.created * 1000);
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
      await updateProfileOrThrow(userId, {
        annual_plan:            plan,
        annual_plan_expires_at: expiresAt.toISOString(),
        ...(dualStripeReady() ? { stripe_annual_account: account } : {}),
        plan,
      });
      await applyPlanChangeToAllCredits(userId);
      await enqueueSubscriptionActivatedEmail({
        userId,
        planId: plan,
        billingCycle: "anual",
        provider: "stripe",
        activationKey: `stripe-annual:${sess.id}:${plan}`,
        paymentConfirmed: true,
      });
      req.log.info({ userId, plan }, "all credit pools synchronized after annual payment");
    }
    return;
  }

  // ── Subscription checkout ─────────────────────────────────────────────
  if (sess.subscription) {
    const priceToplan = await buildPriceToplanMap(account);
    // Expand items so we can resolve plan from price IDs (portal upgrades have no metadata)
    const sub  = await stripe.subscriptions.retrieve(sess.subscription as string, {
      expand: ["items.data.price"],
    });
    if (!hasSubscriptionEntitlement(sub.status)) {
      req.log.warn(
        { userId, subscriptionId: sub.id, status: sub.status, paymentStatus: sess.payment_status },
        "subscription checkout completed without an active entitlement",
      );
      return;
    }
    const current = await getProfileSubscriptionState(userId);
    if (current.subscriptionId && current.subscriptionId !== sub.id
      && ["active","trialing","past_due"].includes(current.status ?? "")) {
      req.log.warn({ account, status: sub.status }, "different active subscription owns this profile");
      return;
    }
    const plan      = resolvePlanFromSubscription(sub, priceToplan, account);
    if (!plan) {
      throw new Error("Unknown subscription price; no benefit granted");
    }
    const periodEnd = getPeriodEnd(sub);
    const billingDay = getBillingDay(sub);
    const update: Record<string, unknown> = {
      stripe_subscription_id:     sub.id,
      stripe_subscription_status: sub.status,
      ...(dualStripeReady() ? { stripe_subscription_account: account } : {}),
      ...(periodEnd   ? { stripe_current_period_end: periodEnd } : {}),
      ...(billingDay  ? { billing_day: billingDay }               : {}),
    };
    if (plan) update.plan = plan;
    await updateProfileOrThrow(userId, update);
    // Adjust AI credits immediately so the user doesn't wait for next month's reset
      if (plan) {
        await applyPlanChangeToAllCredits(userId);
        if (isPaidOnboardingCheckout(sess, sub)) await enqueueSubscriptionActivatedEmail({
          userId,
          planId: plan,
          billingCycle: sess.metadata?.annual_mode === "recurring" ? "anual" : "mensal",
          provider: "stripe",
          activationKey: `stripe:${sub.id}:${plan}`,
          paymentConfirmed: true,
        });
        req.log.info({ userId, plan }, "all credit pools synchronized after subscription checkout");
      }
  }
}
