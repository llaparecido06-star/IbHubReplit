import Stripe from "stripe";
import { PROVIDER_TIMEOUTS_MS } from "./providerTimeouts.js";

export type StripeAccount = "legacy" | "new";
export const NEW_STRIPE_ACCOUNT_ID = "acct_1UQTTwQm4E2r8Aup";
export const NEW_STRIPE_PRICES: Record<string, { monthly: string; annual: string; cents: number; annualCents: number }> = {
  starter: { monthly: "price_1UVXrFQm4E2r8Aup6UpVi0FF", annual: "price_1UVXu0Qm4E2r8AupdDlvWnMK", cents: 7999, annualCents: 79999 },
  basico: { monthly: "price_1UVXroQm4E2r8Aup3Ndets5L", annual: "price_1UVXupQm4E2r8AupjsNQJQDg", cents: 14999, annualCents: 149999 },
  professional: { monthly: "price_1UVXsDQm4E2r8AupoIqQNDYQ", annual: "price_1UVXvTQm4E2r8Aupf9BtKgn5", cents: 24999, annualCents: 249999 },
  empresa: { monthly: "price_1UVXsZQm4E2r8AupeAfvMmWS", annual: "price_1UVXvwQm4E2r8AupS4JE2Wqy", cents: 37499, annualCents: 374999 },
  executivo: { monthly: "price_1UVXsrQm4E2r8AupBNjCC7El", annual: "price_1UVXwNQm4E2r8AupyBom6s7Y", cents: 74999, annualCents: 749999 },
};

/** Schema first; never query added columns on installations that have not opted in. */
export const dualStripeReady = () => process.env.STRIPE_DUAL_ACCOUNT_READY === "true";
export function subscriptionAccount(row: { stripe_subscription_account?: string | null }): StripeAccount {
  if (row.stripe_subscription_account === "new") return "new";
  if (row.stripe_subscription_account && row.stripe_subscription_account !== "legacy") {
    throw new Error("Conta da assinatura inválida.");
  }
  return "legacy";
}
export function salesStripeAccount(): StripeAccount {
  const value = process.env.STRIPE_CHECKOUT_ACCOUNT ?? "legacy";
  if (value === "legacy") return "legacy";
  if (value !== "new" || !dualStripeReady() || !process.env.STRIPE_NEW_SECRET_KEY
    || !process.env.STRIPE_NEW_WEBHOOK_SECRET || !process.env.STRIPE_NEW_PORTAL_CONFIGURATION_ID
    || process.env.STRIPE_NEW_ACCOUNT_VERIFIED !== NEW_STRIPE_ACCOUNT_ID
    || process.env.STRIPE_NEW_WEBHOOK_SECRET === process.env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("A nova conta Stripe ainda não está liberada. Nenhum pagamento foi iniciado.");
  }
  return "new";
}
export function stripeClient(account: StripeAccount = "legacy"): Stripe {
  const key = process.env[account === "new" ? "STRIPE_NEW_SECRET_KEY" : "STRIPE_SECRET_KEY"];
  if (!key) throw new Error("Conta Stripe indisponível.");
  return new Stripe(key, { apiVersion: "2026-03-25.dahlia", timeout: PROVIDER_TIMEOUTS_MS.stripe, maxNetworkRetries: 0 });
}
export async function verifyNewStripeIdentity(stripe: Stripe) {
  const account = await stripe.accounts.retrieve(null);
  if (account.id !== NEW_STRIPE_ACCOUNT_ID || !account.charges_enabled) {
    throw new Error("Identidade da conta de cobrança não confirmada. Nenhum pagamento foi iniciado.");
  }
}
export function customerColumn(account: StripeAccount) {
  return account === "new" ? "stripe_new_customer_id" : "stripe_customer_id";
}
export function portalConfiguration(account: StripeAccount) {
  if (account === "new") {
    if (!process.env.STRIPE_NEW_PORTAL_CONFIGURATION_ID) throw new Error("Portal da nova conta não configurado.");
    return process.env.STRIPE_NEW_PORTAL_CONFIGURATION_ID;
  }
  return process.env.STRIPE_PORTAL_CONFIGURATION_ID ?? "bpc_1U98rSHyY0Uat4N41SLL8r82";
}
export function newPricePlanMap() {
  return new Map(Object.entries(NEW_STRIPE_PRICES).flatMap(([id, p]) => [[p.monthly, id], [p.annual, id]]));
}

/** Real account authentication comes from the endpoint secret, never event metadata. */
export function verifyStripeWebhook(body: Buffer, signature: string) {
  if (dualStripeReady() && process.env.STRIPE_NEW_WEBHOOK_SECRET
    && process.env.STRIPE_NEW_WEBHOOK_SECRET === process.env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("Webhook secrets must be different for each account.");
  }
  for (const account of (dualStripeReady() ? ["legacy", "new"] : ["legacy"]) as StripeAccount[]) {
    const secret = process.env[account === "new" ? "STRIPE_NEW_WEBHOOK_SECRET" : "STRIPE_WEBHOOK_SECRET"];
    if (!secret) continue;
    try {
      const stripe = stripeClient(account);
      const event = stripe.webhooks.constructEvent(body, signature, secret);
      if (event.account) throw new Error("Connect events are not accepted on direct-account endpoints.");
      return { stripe, account, event };
    } catch { /* try the other independently configured signing secret */ }
  }
  throw new Error("Assinatura do webhook inválida.");
}

export async function validateNewPrice(stripe: Stripe, plan: string, cycle: "monthly" | "annual") {
  const configured = NEW_STRIPE_PRICES[plan];
  if (!configured) throw new Error("Plano não configurado na nova conta.");
  const price = await stripe.prices.retrieve(configured[cycle]);
  const expected = cycle === "monthly" ? configured.cents : configured.annualCents;
  if (!price.active || !price.livemode || price.currency !== "brl" || price.unit_amount !== expected
    || price.recurring?.interval !== (cycle === "monthly" ? "month" : "year")
    || price.recurring.interval_count !== 1) throw new Error("Preço da nova conta não confirmado.");
  return price;
}
