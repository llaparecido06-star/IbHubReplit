// Webhook Stripe: invoice.payment_failed.
import { type Request } from "express";
import Stripe from "stripe";
import { enqueueSubscriptionPaymentFailedEmail } from "../subscriptionEmail.js";
import { getInvoiceSubscriptionId, getProfileSubscriptionState, resolveUserId, updateProfileOrThrow } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleInvoicePaymentFailed({ req, stripe, account, event }: StripeWebhookContext): Promise<void> {
  const inv      = event.data.object as Stripe.Invoice;
  const custId   = typeof inv.customer === "string" ? inv.customer : undefined;
  const userId   = await resolveUserId(undefined, custId, account);
  if (userId) {
    const current = await getProfileSubscriptionState(userId);
    const failedSubscriptionId = getInvoiceSubscriptionId(inv);
    if (!failedSubscriptionId || failedSubscriptionId !== current.subscriptionId || current.account !== account) {
      req.log.warn(
        {
          userId,
          ignoredSubscriptionId: failedSubscriptionId,
          activeSubscriptionId: current.subscriptionId,
        },
        "ignored failed invoice from a non-current subscription",
      );
      return;
    }
    const live = await stripe.subscriptions.retrieve(failedSubscriptionId);
    if (live.status !== "past_due") return;
    await updateProfileOrThrow(userId, { stripe_subscription_status: "past_due" });
    if (current.plan && current.plan !== "gratuito") {
      const paymentUrl = typeof (inv as any).hosted_invoice_url === "string"
        ? (inv as any).hosted_invoice_url
        : null;
      await enqueueSubscriptionPaymentFailedEmail({
        userId,
        planId: current.plan,
        paymentUrl,
        failureKey: `stripe:${inv.id}`,
      });
    }
  } else if (custId) {
    throw new Error(`Could not resolve profile for failed invoice customer ${custId}`);
  }
}
