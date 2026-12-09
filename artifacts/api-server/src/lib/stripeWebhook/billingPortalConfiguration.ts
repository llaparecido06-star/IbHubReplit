// Webhook Stripe: billing_portal.configuration.created e billing_portal.configuration.updated.
// Non-financial provider events allow a delivery probe without customers,
// payments, subscription changes or credit writes.
import { type Request } from "express";
import Stripe from "stripe";
import { salesStripeAccount } from "../stripeAccounts.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleBillingPortalConfiguration({ req, account, event }: StripeWebhookContext): Promise<void> {
  const object = event.data.object as unknown as { object?: string };
  if (object.object !== "billing_portal.configuration") {
    throw new Error("Invalid Stripe portal configuration snapshot.");
  }
  req.log.info({
    account, eventType: event.type, diagnosticEventId: event.id,
    checkoutAccount: salesStripeAccount(),
    apiVersion: event.api_version, liveMode: event.livemode,
    objectType: object.object, signatureVerified: true,
  }, "Stripe nonfinancial webhook delivery verified");
}
