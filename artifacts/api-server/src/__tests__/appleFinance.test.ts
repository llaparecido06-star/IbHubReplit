import { describe, expect, it } from "vitest";
import { parseAppleFinance } from "../lib/appleFinance";
const now = Date.parse("2026-11-05T12:00:00Z");
function fixture() {
  return { request_date_ms: now, subscriber: {
    entitlements: { premium: { product_identifier: "ibhub_premium_monthly", expires_date: "2026-11-28T21:21:13Z" } },
    subscriptions: { ibhub_premium_monthly: {
      is_sandbox: false, store: "app_store", refunded_at: null as string | null,
      period_type: "normal", ownership_type: "PURCHASED", purchase_date: "2026-10-28T20:21:13Z",
      price: { amount: 149.9, currency: "BRL" },
      unsubscribe_detected_at: null as string | null,
    } },
  } };
}
describe("Apple financial display does not invent catalog prices or settlement", () => {
  it("uses the paid store price, not Professional's different web price", () => {
    expect(parseAppleFinance(fixture(), "professional", now)).toEqual({
      verified: true, amount_cents: 14990, mrr_cents: 14990, interval: "month",
      last_payment_at: "2026-10-28T20:21:13.000Z",
      next_invoice_at: "2026-11-28T21:21:13.000Z", cancel_at_period_end: false,
    });
  });
  it.each(["sandbox", "refund", "trial", "currency", "price", "expired", "product", "future", "shared"])(
    "leaves %s unverified rather than treating the account as free", reason => {
      const data = fixture(), sub = data.subscriber.subscriptions.ibhub_premium_monthly;
      if (reason === "sandbox") sub.is_sandbox = true;
      if (reason === "refund") sub.refunded_at = "2026-11-01T12:00:00Z";
      if (reason === "trial") sub.period_type = "trial";
      if (reason === "shared") sub.ownership_type = "FAMILY_SHARED";
      if (reason === "currency") sub.price.currency = "USD";
      if (reason === "price") sub.price.amount = NaN;
      if (reason === "expired") data.subscriber.entitlements.premium.expires_date = "2026-11-01T00:00:00Z";
      if (reason === "product") data.subscriber.entitlements.premium.product_identifier = "different_product";
      if (reason === "future") sub.purchase_date = "2026-12-01T00:00:00Z";
      expect(parseAppleFinance(data, "professional", now).verified).toBe(false);
      expect(parseAppleFinance(data, "professional", now).mrr_cents).toBe(0);
    },
  );
  it("does not project another renewal after store cancellation", () => {
    const data = fixture();
    data.subscriber.subscriptions.ibhub_premium_monthly.unsubscribe_detected_at = "2026-11-04T12:00:00Z";
    expect(parseAppleFinance(data, "professional", now)).toMatchObject({
      verified: true, next_invoice_at: null, cancel_at_period_end: true,
    });
  });
  it("does not use an entitlement from a different plan", () => {
    expect(parseAppleFinance(fixture(), "empresa", now).verified).toBe(false);
  });
  it("does not fabricate totals for incomplete provider responses", () => {
    for (const data of [null, {}, { subscriber: {} }]) {
      expect(parseAppleFinance(data, "professional", now).verified).toBe(false);
    }
  });
});
