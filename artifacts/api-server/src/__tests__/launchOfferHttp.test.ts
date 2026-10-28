import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const mock = vi.hoisted(() => ({
  create: vi.fn(), prepare: vi.fn(), status: null as string | null,
  profileError: false,
}));
vi.mock("../lib/creditUtils.js", () => ({ applyPlanChangeToAllCredits: vi.fn() }));
vi.mock("../lib/subscriptionEmail.js", () => ({
  enqueueSubscriptionActivatedEmail: vi.fn(), enqueueSubscriptionCancelledEmail: vi.fn(),
  enqueueSubscriptionPaymentFailedEmail: vi.fn(),
}));
vi.mock("../lib/launchOffer.js", async importOriginal => {
  const original = await importOriginal<typeof import("../lib/launchOffer.js")>();
  return { ...original, prepareLaunchOffer: mock.prepare };
});
vi.mock("stripe", () => ({
  default: class {
    customers = { retrieve: vi.fn().mockResolvedValue({ id: "cus_fixture" }) };
    checkout = { sessions: { create: mock.create } };
  },
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user_fixture" } }, error: null }),
      admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "fixture@example.test" } } }) },
    },
    from: (table: string) => {
      let columns = "";
      const chain: Record<string, unknown> = {};
      chain.select = (s: string) => { columns = s; return chain; };
      chain.eq = () => chain;
      chain.not = async () => ({ data: [{ id: "basico", stripe_price_id: "price_fixture" }], error: null });
      chain.single = async () => ({
        data: { price_cents: 14999, is_active: true, stripe_price_id: "price_fixture" }, error: null,
      });
      chain.maybeSingle = async () => columns.includes("full_name")
        ? { data: { stripe_customer_id: "cus_fixture", full_name: "Fixture" }, error: null }
        : { data: { stripe_subscription_id: null, stripe_subscription_status: mock.status, plan: "gratuito" },
          error: table === "profiles" && mock.profileError ? { message: "fixture failure" } : null };
      return chain;
    },
  }),
}));
import router from "../routes/stripe.js";
import { LaunchOfferError } from "../lib/launchOffer.js";
const app = express().use(express.json()).use("/api", router);
const endpoint = "/api/stripe/create-checkout-session";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture_not_real");
  mock.profileError = false; mock.status = null;
  mock.prepare.mockResolvedValue({
    discounts: [{ coupon: "coupon_fixture" }], metadata: { campaign: "launch_2026" },
  });
  mock.create.mockResolvedValue({ url: "https://checkout.stripe.com/fixture" });
});
describe("launch checkout HTTP contract, no real accounts or payments", () => {
  it("requires authentication", async () => {
    expect((await request(app).post(endpoint).send({ plan: "basico", launchOffer: true })).status).toBe(401);
    expect(mock.create).not.toHaveBeenCalled();
  });
  it("applies only server-validated discount and metadata", async () => {
    const result = await request(app).post(endpoint).auth("fixture", { type: "bearer" })
      .send({ plan: "basico", launchOffer: true, percentOff: 100, coupon: "attacker" });
    expect(result.status).toBe(200);
    expect(result.body.url).toContain("checkout.stripe.com");
    expect(mock.prepare).toHaveBeenCalledWith(expect.objectContaining({ plan: "basico", customerId: "cus_fixture" }));
    expect(mock.create).toHaveBeenCalledWith(expect.objectContaining({
      mode: "subscription", line_items: [{ price: "price_fixture", quantity: 1 }],
      discounts: [{ coupon: "coupon_fixture" }],
      metadata: expect.objectContaining({ campaign: "launch_2026", supabase_user_id: "user_fixture" }),
    }), expect.objectContaining({ idempotencyKey: expect.any(String) }));
    expect(mock.create.mock.calls[0][0]).not.toHaveProperty("allow_promotion_codes");
  });
  it("preserves ordinary checkout without applying launch discount", async () => {
    const result = await request(app).post(endpoint).auth("fixture", { type: "bearer" }).send({ plan: "basico" });
    expect(result.status).toBe(200);
    expect(mock.prepare).not.toHaveBeenCalled();
    expect(mock.create.mock.calls[0][0]).toMatchObject({ allow_promotion_codes: true });
    expect(mock.create.mock.calls[0][0]).not.toHaveProperty("discounts");
  });
  it.each([409, 410, 503])("does not open full-price checkout on validation failure %i", async status => {
    mock.prepare.mockRejectedValue(new LaunchOfferError("Fixture refusal", status));
    const result = await request(app).post(endpoint).auth("fixture", { type: "bearer" })
      .send({ plan: "basico", launchOffer: true });
    expect(result.status).toBe(status);
    expect(mock.create).not.toHaveBeenCalled();
  });
  it("rejects invalid offer flags", async () => {
    const result = await request(app).post(endpoint).auth("fixture", { type: "bearer" })
      .send({ plan: "basico", launchOffer: "true" });
    expect(result.status).toBe(400);
    expect(mock.create).not.toHaveBeenCalled();
  });
  it("fails closed if the local subscription cannot be checked", async () => {
    mock.profileError = true;
    const result = await request(app).post(endpoint).auth("fixture", { type: "bearer" })
      .send({ plan: "basico", launchOffer: true });
    expect(result.status).toBe(500);
    expect(mock.create).not.toHaveBeenCalled();
  });
  it("reuses the same provider idempotency key on a prompt retry", async () => {
    for (let n = 0; n < 2; n++) {
      expect((await request(app).post(endpoint).auth("fixture", { type: "bearer" })
        .send({ plan: "basico", launchOffer: true })).status).toBe(200);
    }
    expect(mock.create.mock.calls[0][1].idempotencyKey).toBe(mock.create.mock.calls[1][1].idempotencyKey);
  });
});
