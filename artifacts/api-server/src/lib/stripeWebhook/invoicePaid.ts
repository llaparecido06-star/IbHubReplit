// Webhook Stripe: invoice.paid.
import { type Request } from "express";
import Stripe from "stripe";
import { newPricePlanMap } from "../stripeAccounts.js";
import { recordLaunchInvoice } from "../launchAttribution.js";
import { enqueueSubscriptionActivatedEmail } from "../subscriptionEmail.js";
import { buildPriceToplanMap, getInvoiceSubscriptionId, getProfileSubscriptionState, resolvePlanFromSubscription, resolveUserId, supabaseAdmin } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleInvoicePaid({ stripe, account, event }: StripeWebhookContext): Promise<void> {
  await recordLaunchInvoice({
    stripe, db: supabaseAdmin, account, invoiceId: (event.data.object as Stripe.Invoice).id,
    resolveOwner: (userId, customerId) => resolveUserId(userId, customerId, account),
    resolvePlan: sub => resolvePlanFromSubscription(sub, newPricePlanMap(), account),
  });
  const invoice = event.data.object as Stripe.Invoice;
  // A paid first invoice also covers delayed subscription payments.
  // Renewals, prorations, zero-value invoices and credit packs do not
  // trigger onboarding. No benefit or balance is changed in this branch.
  if (invoice.status === "paid" && invoice.amount_paid > 0
    && invoice.billing_reason === "subscription_create") {
    const subId = getInvoiceSubscriptionId(invoice);
    if (!subId) return;
    const sub = await stripe.subscriptions.retrieve(subId, { expand: ["items.data.price"] });
    if (sub.status !== "active") return;
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const userId = await resolveUserId(sub.metadata?.supabase_user_id, customerId, account);
    if (!userId) return;
    const current = await getProfileSubscriptionState(userId);
    if (current.subscriptionId && (current.subscriptionId !== sub.id || current.account !== account)) return;
    const plan = resolvePlanFromSubscription(sub, await buildPriceToplanMap(account), account);
    if (!plan) throw new Error("Paid invoice onboarding requires a known plan");
    if (current.subscriptionId !== sub.id || current.status !== "active" || current.plan !== plan) {
      // Retry this authenticated event after the activation event lands;
      // never tell a customer their benefits are ready before they are.
      throw new Error("Paid invoice onboarding is awaiting benefit activation");
    }
    await enqueueSubscriptionActivatedEmail({
      userId, planId: plan,
      billingCycle: sub.items.data[0]?.price.recurring?.interval === "year" ? "anual" : "mensal",
      provider: "stripe", activationKey: `stripe:${sub.id}:${plan}`, paymentConfirmed: true,
    });
  }
}
