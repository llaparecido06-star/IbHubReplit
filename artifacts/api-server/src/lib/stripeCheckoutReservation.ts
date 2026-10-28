import type Stripe from "stripe";
import type { StripeAccount } from "./stripeAccounts.js";
import { randomUUID } from "node:crypto";

/** Only enabled after the additive migration. Unknown failures keep the reservation:
 * a timeout can mean Stripe created the session; retry with the SAME idempotency key. */
export async function createReservedStripeCheckout(
  db: any, stripe: Stripe, account: StripeAccount, userId: string,
  intent: string, params: Stripe.Checkout.SessionCreateParams,
) {
  const { data, error } = await db.rpc("reserve_stripe_checkout", {
    p_user_id: userId, p_account: account, p_intent: intent,
  });
  if (error || !data?.id) throw new Error("Contratação já em andamento ou indisponível. Tente novamente mais tarde.");
  const session = await stripe.checkout.sessions.create({
    ...params, expires_at: Math.floor(Date.parse(data.expires_at) / 1000),
  }, { idempotencyKey: `ibhub-checkout:${account}:${data.id}` });
  return session;
}

/** Persistent account/event deduplication with user-wide serialization. Fencing
 * token prevents an expired worker completing a newer lease. Failure is retryable. */
export async function claimStripeEvent(db: any, account: StripeAccount, eventId: string, userId: string) {
  const token = randomUUID();
  const { data, error } = await db.rpc("claim_stripe_account_event", {
    p_account: account, p_event_id: eventId, p_user_id: userId, p_token: token,
  });
  if (error || data === "busy") throw new Error("Stripe event is pending; retry later.");
  if (data !== "claimed" && data !== "done") throw new Error("Invalid Stripe event lease response.");
  return { duplicate: data === "done", token };
}
export async function finishStripeEvent(db: any, account: StripeAccount, eventId: string, token: string, success: boolean) {
  const { data, error } = await db.rpc("finish_stripe_account_event", {
    p_account: account, p_event_id: eventId, p_token: token, p_success: success,
  });
  if (error || data !== true) throw new Error("Stripe event completion not persisted.");
}
