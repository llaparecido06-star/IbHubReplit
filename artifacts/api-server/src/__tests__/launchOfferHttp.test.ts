import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const mock = vi.hoisted(() => ({
  create: vi.fn(), prepare: vi.fn(), status: null as string | null,
  profileError: false, priceType: "recurring" as "recurring" | "one_time",
}));
vi.mock("../lib/creditUtils.js", () => ({ applyPlanChangeToAllCredits: vi.fn() }));
vi.mock("../lib/planCheck.js", () => ({
  getCreditPurchaseEligibility: vi.fn().mockResolvedValue({ eligible: true }),
}));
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
    prices = { retrieve: vi.fn(async () => ({
      type: mock.priceType, recurring: mock.priceType === "recurring" ? { interval: "year" } : null,
    })) };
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
        data: {
          id: "basico", price_cents: 14999, is_active: true, stripe_price_id: "price_fixture",
          stripe_price_id_annual_onetime: "price_fixture_onetime",
          stripe_price_id_annual_recurring: "price_fixture_annual",
        }, error: null,
      });
      chain.maybeSingle = async () => table === "credit_packages"
        ? { data: { id: "pack_fixture", label: "Fixture", price_brl: 9900,
          ai_credits: 5, ia_credits: 10, revelation_credits: 2 }, error: null }
        : table === "plans"
        ? { data: { id: "basico", stripe_price_id_annual_onetime: "price_fixture_onetime",
          stripe_price_id_annual_recurring: "price_fixture_annual" }, error: null }
        : columns.includes("full_name")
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
  mock.create.mockReset();
  // These fixtures exercise legacy catalogue prices; do not inherit the live sales switch.
  vi.stubEnv("STRIPE_CHECKOUT_ACCOUNT", "legacy");
  vi.stubEnv("STRIPE_DUAL_ACCOUNT_READY", "false");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture_not_real");
  vi.stubEnv("WEB_BASE_URL", "https://www.ibhub.com.br");
  vi.stubEnv("STRIPE_CHECKOUT_TERMS_READY", "");
  mock.priceType = "recurring";
  mock.profileError = false; mock.status = null;
  mock.prepare.mockResolvedValue({
    discounts: [{ coupon: "coupon_fixture" }], metadata: { campaign: "launch_2026" },
  });
  mock.create.mockResolvedValue({ url: "https://checkout.stripe.com/fixture" });
});
afterEach(() => vi.unstubAllEnvs());

const checkoutCases = [
  { label: "monthly", path: endpoint, body: { plan: "basico" }, mode: "subscription" },
  { label: "annual recurring", path: "/api/stripe/create-annual-checkout-session",
    body: { planId: "basico", mode: "recurring" }, mode: "subscription" },
  { label: "annual one-time", path: "/api/stripe/create-annual-checkout-session",
    body: { planId: "basico", mode: "onetime" }, mode: "payment" },
  { label: "credit pack", path: "/api/stripe/create-credit-checkout-session",
    body: { packageId: "pack_fixture" }, mode: "payment" },
] as const;

describe.each(checkoutCases)("Checkout Studio adaptation: $label", scenario => {
  beforeEach(() => {
    mock.priceType = scenario.mode === "payment" ? "one_time" : "recurring";
  });

  it("preserves fulfillment identity and real URLs with supported hosted options", async () => {
    const response = await request(app).post(scenario.path).auth("fixture", { type: "bearer" })
      .send(scenario.body);
    expect(response.status).toBe(200);
    expect(mock.create).toHaveBeenCalledTimes(1);
    const params = mock.create.mock.calls[0][0];
    expect(params).toMatchObject({
      customer: "cus_fixture",
      mode: scenario.mode,
      ui_mode: "hosted_page",
      billing_address_collection: "auto",
      automatic_tax: { enabled: false },
      allow_promotion_codes: true,
      submit_type: "auto",
      tax_id_collection: { enabled: true, required: "if_supported" },
      phone_number_collection: { enabled: true },
      name_collection: { individual: { enabled: true }, business: { enabled: true } },
      saved_payment_method_options: { payment_method_save: "enabled" },
      integration_identifier: "hosted_web_0001",
      origin_context: "web",
      customer_update: { address: "auto", name: "auto" },
      metadata: { supabase_user_id: "user_fixture" },
    });
    expect(params.success_url).toMatch(/^https:\/\/www\.ibhub\.com\.br\//);
    expect(params.cancel_url).toMatch(/^https:\/\/www\.ibhub\.com\.br\//);
    expect(params.line_items).toHaveLength(1);
    expect(params).not.toHaveProperty("consent_collection");
    expect(params).not.toHaveProperty("discounts");
    if (scenario.mode === "subscription") {
      expect(params.payment_method_collection).toBe("always");
      expect(params.subscription_data.metadata).toMatchObject({ supabase_user_id: "user_fixture", plan: "basico" });
    } else {
      expect(params).not.toHaveProperty("payment_method_collection");
      expect(params).not.toHaveProperty("subscription_data");
    }
    if (scenario.label === "annual one-time") {
      expect(params.metadata).toMatchObject({ plan: "basico", annual_mode: "onetime" });
      expect(params.line_items[0].price).toBe("price_fixture_onetime");
    } else if (scenario.label === "annual recurring") {
      expect(params.metadata).toMatchObject({ plan: "basico", annual_mode: "recurring" });
      expect(params.line_items[0].price).toBe("price_fixture_annual");
    } else if (scenario.label === "credit pack") {
      expect(params.metadata).toMatchObject({
        credit_package_id: "pack_fixture", ia_credits: "10", ai_credits: "5", revelation_credits: "2",
      });
      expect(params.line_items[0].price_data.unit_amount).toBe(9900);
    }
  });

  it("requires terms acceptance only after explicit account configuration confirmation", async () => {
    vi.stubEnv("STRIPE_CHECKOUT_TERMS_READY", "true");
    const response = await request(app).post(scenario.path).auth("fixture", { type: "bearer" })
      .send(scenario.body);
    expect(response.status).toBe(200);
    expect(mock.create.mock.calls[0][0].consent_collection).toEqual({ terms_of_service: "required" });
  });

  it("returns provider failure without retrying or creating another checkout", async () => {
    mock.create.mockRejectedValueOnce(new Error("Fixture provider unavailable"));
    const response = await request(app).post(scenario.path).auth("fixture", { type: "bearer" })
      .send(scenario.body);
    expect(response.status).toBe(500);
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(response.body).not.toHaveProperty("url");
  });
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
