import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const { dbQueue, mockGetUser, mockGetUserById, mockCheckoutCreate } = vi.hoisted(() => ({
  dbQueue: [] as Array<{ data: unknown; error: unknown }>,
  mockGetUser: vi.fn(),
  mockGetUserById: vi.fn(),
  mockCheckoutCreate: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => {
  function chain(result: { data: unknown; error: unknown }) {
    const value: Record<string, unknown> = {};
    for (const method of ["select", "eq", "gt", "not", "order", "update"]) {
      value[method] = () => value;
    }
    value.maybeSingle = () => Promise.resolve(result);
    value.then = (resolve: (result: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return value;
  }

  return {
    createClient: () => ({
      auth: {
        getUser: mockGetUser,
        admin: { getUserById: mockGetUserById },
      },
      from: () => chain(dbQueue.shift() ?? { data: null, error: null }),
    }),
  };
});

vi.mock("stripe", () => {
  class StripeMock {
    static errors = { StripeError: class StripeError extends Error {} };
    checkout = { sessions: { create: mockCheckoutCreate } };
    customers = {
      retrieve: vi.fn().mockResolvedValue({ deleted: false }),
      create: vi.fn(),
    };
    constructor(_key: string, _options: unknown) {}
  }
  return { default: StripeMock };
});

process.env.STRIPE_SECRET_KEY = "sk_test_credit-gate";
process.env.STRIPE_PRICE_EXCLUSIVE = "price_test_exclusive";
process.env.STRIPE_PRICE_BUSINESS = "price_test_business";
process.env.STRIPE_PRICE_PREMIUM = "price_test_premium";

import stripeRouter from "../routes/stripe.js";

const app = express();
app.use(express.json());
app.use(stripeRouter);
const request = supertest(app);
const authHeader = { Authorization: "Bearer test-token" };

function profile(overrides: Record<string, unknown> = {}) {
  return {
    plan: "gratuito",
    is_admin: false,
    courtesy_until: null,
    stripe_subscription_id: null,
    stripe_subscription_status: null,
    annual_plan: null,
    annual_plan_expires_at: null,
    ...overrides,
  };
}

function authAs(userId = "user-123") {
  mockGetUser.mockResolvedValueOnce({ data: { user: { id: userId } }, error: null });
}

function db(data: unknown, error: unknown = null) {
  dbQueue.push({ data, error });
}

beforeEach(() => {
  // Synthetic customer/checkout data belongs to the legacy account fixture.
  vi.stubEnv("STRIPE_CHECKOUT_ACCOUNT", "legacy");
  vi.stubEnv("STRIPE_DUAL_ACCOUNT_READY", "false");
  dbQueue.length = 0;
  mockGetUser.mockReset();
  mockGetUserById.mockReset();
  mockCheckoutCreate.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("credit purchase eligibility", () => {
  it("reports an ineligible free account without starting checkout", async () => {
    authAs();
    db(profile());

    const response = await request
      .post("/stripe/create-credit-checkout-session")
      .set(authHeader)
      .send({ packageId: "ia_20" });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      code: "CREDIT_PURCHASE_REQUIRES_PLAN",
      reason: "no_plan",
    });
    expect(mockCheckoutCreate).not.toHaveBeenCalled();
  });

  it("returns paid upgrade options for a free account", async () => {
    authAs();
    db(profile());
    db([]);

    const response = await request
      .get("/stripe/credit-purchase-eligibility")
      .set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ eligible: false, reason: "no_plan" });
    expect(response.body.plans.map((plan: { id: string }) => plan.id)).toEqual([
      "exclusive",
      "business",
      "premium",
    ]);
  });

  it("reports pending payment as ineligible", async () => {
    authAs();
    db(profile({ plan: "profissional", stripe_subscription_status: "past_due" }));
    db([]);

    const response = await request
      .get("/stripe/credit-purchase-eligibility")
      .set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ eligible: false, reason: "past_due" });
    expect(response.body.plans.map((plan: { id: string }) => plan.id)).toEqual(["exclusive", "business", "premium"]);
  });

  it.each([
    ["active subscription", profile({ plan: "profissional", stripe_subscription_status: "active" })],
    ["trial", profile({ plan: "profissional", stripe_subscription_status: "trialing" })],
    ["courtesy on a paid plan", profile({ plan: "profissional", courtesy_until: "2999-01-01T00:00:00.000Z" })],
    ["annual plan", profile({ annual_plan: "profissional", annual_plan_expires_at: "2999-01-01T00:00:00.000Z" })],
  ])("allows %s", async (_label, account) => {
    authAs();
    db(account);
    db([]);

    const response = await request
      .get("/stripe/credit-purchase-eligibility")
      .set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ eligible: true, reason: "eligible" });
    expect(response.body.plans.map((plan: { id: string }) => plan.id)).toEqual(["exclusive", "business", "premium"]);
  });

  it.each([
    ["free plan marked active", profile({ stripe_subscription_status: "active" })],
    ["free plan with a courtesy period", profile({ courtesy_until: "2999-01-01T00:00:00.000Z" })],
    ["free Community plan marked active", profile({ plan: "comunidade_ideal_bi", stripe_subscription_status: "active" })],
  ])("never allows %s to buy credit packs", async (_label, account) => {
    authAs();
    db(account);

    const response = await request
      .post("/stripe/create-credit-checkout-session")
      .set(authHeader)
      .send({ packageId: "ia_20" });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      code: "CREDIT_PURCHASE_REQUIRES_PLAN",
      reason: "no_plan",
    });
    expect(mockCheckoutCreate).not.toHaveBeenCalled();
  });

  it("does not treat an annual expiry date without an annual plan as eligible", async () => {
    authAs();
    db(profile({ annual_plan_expires_at: "2999-01-01T00:00:00.000Z" }));
    db([]);

    const response = await request
      .get("/stripe/credit-purchase-eligibility")
      .set(authHeader);

    expect(response.body).toMatchObject({ eligible: false, reason: "no_plan" });
  });

  it("creates checkout only after eligibility passes", async () => {
    authAs();
    db(profile({ plan: "profissional", stripe_subscription_status: "active" }));
    db({ id: "ia_20", label: "20 créditos", ai_credits: 0, ia_credits: 20, revelation_credits: 0, price_brl: 10000 });
    db({ stripe_customer_id: "cus_eligible", full_name: "Cliente Elegível" });
    mockGetUserById.mockResolvedValueOnce({ data: { user: { email: "eligible@example.test" } } });
    mockCheckoutCreate.mockResolvedValueOnce({ url: "https://checkout.stripe.test/session" });

    const response = await request
      .post("/stripe/create-credit-checkout-session")
      .set(authHeader)
      .send({ packageId: "ia_20" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ url: "https://checkout.stripe.test/session" });
    expect(mockCheckoutCreate).toHaveBeenCalledTimes(1);
  });
});