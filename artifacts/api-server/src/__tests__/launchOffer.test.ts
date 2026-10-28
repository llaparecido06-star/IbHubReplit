import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { LAUNCH_OFFER_END, prepareLaunchOffer } from "../lib/launchOffer.js";

const now = Date.parse("2026-10-28T15:00:00Z");
function fixture() {
  const coupon = {
    id: "coupon_fixture", valid: true, percent_off: 50, amount_off: null,
    duration: "repeating", duration_in_months: 1, redeem_by: LAUNCH_OFFER_END / 1000,
    applies_to: { products: ["prod_fixture"] },
  };
  const price = {
    active: true, currency: "brl", unit_amount: 14999, product: "prod_fixture",
    recurring: { interval: "month", interval_count: 1 },
  };
  const stripe = {
    subscriptions: { list: vi.fn().mockResolvedValue({ data: [], has_more: false }) },
    prices: { retrieve: vi.fn().mockResolvedValue(price) },
    promotionCodes: { list: vi.fn().mockResolvedValue({ data: [{
      id: "promo_fixture", code: "OFERTA50OFF", active: true, expires_at: LAUNCH_OFFER_END / 1000,
      promotion: { coupon }, restrictions: { first_time_transaction: true },
    }] }) },
    coupons: { retrieve: vi.fn().mockResolvedValue(coupon) },
  };
  return { coupon, price, stripe, input: {
    stripe: stripe as unknown as Stripe, plan: "basico", customerId: "cus_fixture", now,
    catalog: { price_cents: 14999, is_active: true, stripe_price_id: "price_fixture" },
    subscription: { subscriptionId: null as string | null, status: null as string | null },
  } };
}
let f: ReturnType<typeof fixture>;
beforeEach(() => { f = fixture(); });
describe("launch first-month offer, provider fixtures only", () => {
  it.each(["JEAN50", "BRUNO50", "PROWINE50", "KARINE50", "ABSRS50"])(
    "applies %s by promotion ID so Stripe displays the representative code, not the generic coupon",
    async code => {
      f.stripe.promotionCodes.list.mockResolvedValue({ data: [{
        id: "promo_" + code, code, active: true, expires_at: LAUNCH_OFFER_END / 1000,
        promotion: { coupon: f.coupon }, restrictions: { first_time_transaction: false },
      }] });
      const result = await prepareLaunchOffer({ ...f.input, promotionCode: code });
      expect(result.discounts).toEqual([{ promotion_code: "promo_" + code }]);
      expect(result.metadata.launch_offer).toBe(code);
      expect(f.stripe.promotionCodes.list).toHaveBeenCalledWith(expect.objectContaining({ code }));
    },
  );
  it("uses the existing one-month coupon without changing it or imposing first-ever purchase", async () => {
    expect(await prepareLaunchOffer(f.input)).toEqual({
      discounts: [{ coupon: "coupon_fixture" }],
      metadata: { campaign: "launch_2026", launch_offer: "OFERTA50OFF" },
    });
    expect(f.stripe.coupons.retrieve).toHaveBeenCalledWith("coupon_fixture", { expand: ["applies_to"] });
  });
  it("checks expanded product eligibility even when the promotion snapshot omits applies_to", async () => {
    f.stripe.coupons.retrieve.mockResolvedValue(Object.assign({}, f.coupon, {
      applies_to: { products: ["prod_not_eligible"] },
    }));
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
  });
  it("refuses an unrestricted coupon rather than discounting credit packs", async () => {
    f.stripe.coupons.retrieve.mockResolvedValue(Object.assign({}, f.coupon, { applies_to: null }));
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
  });
  it("accepts a cancelled previous subscription", async () => {
    f.input.subscription = { subscriptionId: "sub_old", status: "canceled" };
    f.stripe.subscriptions.list.mockResolvedValue({ data: [{ status: "canceled" }], has_more: false });
    await expect(prepareLaunchOffer(f.input)).resolves.toBeTruthy();
  });
  it("rejects RevenueCat and Stripe active subscriptions before discount retrieval", async () => {
    for (const id of ["revenuecat:fixture", "sub_fixture"]) {
      f.input.subscription = { subscriptionId: id, status: "active" };
      await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 409 });
    }
    expect(f.stripe.prices.retrieve).not.toHaveBeenCalled();
  });
  it("rejects a provider subscription missing from local state", async () => {
    f.stripe.subscriptions.list.mockResolvedValue({ data: [{ status: "trialing" }], has_more: false });
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 409 });
  });
  it("fails closed on incomplete provider pagination", async () => {
    f.stripe.subscriptions.list.mockResolvedValue({ data: [], has_more: true });
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 409 });
  });
  it("expires at the fixed deadline", async () => {
    await expect(prepareLaunchOffer({ ...f.input, now: LAUNCH_OFFER_END })).rejects.toMatchObject({ status: 410 });
    expect(f.stripe.subscriptions.list).not.toHaveBeenCalled();
  });
  it("rejects inactive or unlisted plans", async () => {
    await expect(prepareLaunchOffer({ ...f.input, plan: "unknown" })).rejects.toMatchObject({ status: 400 });
    f.input.catalog.is_active = false;
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 400 });
  });
  it("rejects annual prices and catalog mismatches", async () => {
    f.price.recurring.interval = "year";
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
    f.price.recurring.interval = "month"; f.price.unit_amount = 29999;
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
  });
  it("rejects missing, expired, wrong percentage or permanent discounts", async () => {
    f.coupon.percent_off = 25;
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
    f.coupon.percent_off = 50; f.coupon.duration = "forever";
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
    f.coupon.duration = "repeating"; f.coupon.redeem_by = now / 1000 - 1;
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
    f.stripe.promotionCodes.list.mockResolvedValue({ data: [] });
    await expect(prepareLaunchOffer(f.input)).rejects.toMatchObject({ status: 503 });
  });
  it("never substitutes full-price checkout on provider outage", async () => {
    f.stripe.promotionCodes.list.mockRejectedValue(new Error("Provider timeout"));
    await expect(prepareLaunchOffer(f.input)).rejects.toThrow("Provider timeout");
  });
});
