import { fetchRevenueCatSubscriber } from "./revenuecatClient.js";

export interface AppleFinance {
  verified: boolean;
  amount_cents: number;
  mrr_cents: number;
  interval: "month" | null;
  last_payment_at: string | null;
  next_invoice_at: string | null;
  cancel_at_period_end: boolean;
}
const unavailable = (): AppleFinance => ({
  verified: false, amount_cents: 0, mrr_cents: 0, interval: null,
  last_payment_at: null, next_invoice_at: null, cancel_at_period_end: false,
});
const products: Record<string, { entitlement: string; product: string }> = {
  professional: { entitlement: "premium", product: "ibhub_premium_monthly" },
  empresa: { entitlement: "exclusivo", product: "ibhub_exclusivo_monthly" },
  executivo: { entitlement: "business", product: "ibhub_business_monthly" },
};
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

/** Latest paid monthly cycle, NOT lifetime revenue, store proceeds or bank settlement.
 * Prices come from the store report, never the website's mutable plan catalog.
 * Unsupported currencies/products and incomplete reports remain unverified.
 */
export function parseAppleFinance(value: unknown, plan: string, now = Date.now()): AppleFinance {
  if (!object(value) || !Number.isSafeInteger(value.request_date_ms) || !object(value.subscriber)) return unavailable();
  const product = products[plan];
  if (!product) return unavailable();
  const entitlement = value.subscriber.entitlements?.[product.entitlement];
  const sub = value.subscriber.subscriptions?.[product.product];
  if (!object(entitlement) || entitlement.product_identifier !== product.product
    || !object(sub) || sub.is_sandbox !== false || sub.store !== "app_store"
    || sub.refunded_at != null || sub.period_type !== "normal" || sub.ownership_type !== "PURCHASED" || !object(sub.price)
    || sub.price.currency !== "BRL" || typeof sub.price.amount !== "number"
    || !Number.isFinite(sub.price.amount) || sub.price.amount <= 0) return unavailable();
  const purchased = Date.parse(sub.purchase_date), expires = Date.parse(entitlement.expires_date);
  const cents = Math.round(sub.price.amount * 100);
  if (!Number.isFinite(purchased) || purchased > now || !Number.isFinite(expires) || expires <= now
    || !Number.isSafeInteger(cents) || Math.abs(sub.price.amount * 100 - cents) > 0.000001) return unavailable();
  const canceling = sub.unsubscribe_detected_at != null;
  return { verified: true, amount_cents: cents, mrr_cents: cents, interval: "month",
    last_payment_at: new Date(purchased).toISOString(),
    next_invoice_at: canceling || sub.billing_issues_detected_at != null ? null : new Date(expires).toISOString(),
    cancel_at_period_end: canceling };
}

export async function fetchAppleFinance(userId: string, plan: string): Promise<AppleFinance> {
  try {
    const response = await fetchRevenueCatSubscriber(userId);
    return response.ok ? parseAppleFinance(await response.json(), plan) : unavailable();
  } catch { return unavailable(); }
}
