// Webhook Stripe: charge.refunded.
import { type Request } from "express";
import Stripe from "stripe";
import { recordLaunchRefund } from "../launchAttribution.js";
import { supabaseAdmin } from "../stripeBilling.js";
import type { StripeWebhookContext } from "./context.js";

export async function handleChargeRefunded({ stripe, account, event }: StripeWebhookContext): Promise<void> {
  await recordLaunchRefund(stripe, supabaseAdmin, account, (event.data.object as Stripe.Charge).id);
}
