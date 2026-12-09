import type { Request } from "express";
import type Stripe from "stripe";
import type { StripeAccount } from "../stripeAccounts.js";

/** What every webhook handler receives, after signature and ownership checks. */
export interface StripeWebhookContext {
  req: Request;
  stripe: Stripe;
  account: StripeAccount;
  event: Stripe.Event;
}
