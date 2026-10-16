import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const { dbQueue, mockFetch, mockGetUser, mockUpdate, mockApplyPlanChange } = vi.hoisted(() => ({
  dbQueue: [] as Array<{ data: unknown; error: unknown }>,
  mockFetch: vi.fn(),
  mockGetUser: vi.fn(),
  mockUpdate: vi.fn(),
  mockApplyPlanChange: vi.fn(),
}));

vi.mock("../lib/creditUtils.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/creditUtils.js")>();
  return {
    ...actual,
    applyPlanChangeToAllCredits: mockApplyPlanChange,
  };
});

vi.mock("@supabase/supabase-js", () => {
  function chain(result: { data: unknown; error: unknown }) {
    const value: Record<string, unknown> = {};
    for (const method of ["select", "eq", "upsert", "delete"]) value[method] = () => value;
    value.update = (payload: unknown) => {
      mockUpdate(payload);
      return value;
    };
    value.maybeSingle = () => Promise.resolve(result);
    value.then = (resolve: (response: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return value;
  }

  return {
    createClient: () => ({
      auth: { getUser: mockGetUser },
      from: () => chain(dbQueue.shift() ?? { data: null, error: null }),
    }),
  };
});

process.env.REVENUECAT_SECRET_KEY = "rc_test_secret";
process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY = "appl_fixture";
vi.stubGlobal("fetch", mockFetch);

import revenuecatRouter from "../routes/revenuecat.js";

const app = express();
app.use(express.json());
app.use(revenuecatRouter);
const request = supertest(app);
const authHeader = { Authorization: "Bearer test-token" };

function authenticate() {
  mockGetUser.mockResolvedValueOnce({ data: { user: { id: "ios-user" } }, error: null });
}

function revenueCatResponse(entitlements: Record<string, unknown>, purchases: Record<string, unknown> = {}) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ subscriber: { entitlements, non_subscriptions: purchases } }),
  });
}

beforeEach(() => {
  dbQueue.length = 0;
  mockFetch.mockReset();
  mockGetUser.mockReset();
  mockUpdate.mockReset();
  mockApplyPlanChange.mockReset();
  mockApplyPlanChange.mockResolvedValue(undefined);
});

describe("RevenueCat credit purchase gate", () => {
  it("syncs a verified native entitlement into the shared active subscription state", async () => {
    authenticate();
    dbQueue.push({
      data: { plan: "gratuito", stripe_subscription_id: null, stripe_subscription_status: null },
      error: null,
    });
    dbQueue.push({ data: null, error: null });
    revenueCatResponse({
      premium: { expires_date: "2999-01-01T00:00:00.000Z", product_identifier: "ibhub_premium" },
    });

    const response = await request.post("/sync").set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ plan: "professional" });
    expect(mockUpdate).toHaveBeenCalledWith({
      plan: "professional",
      stripe_subscription_id: "revenuecat:professional",
      stripe_subscription_status: "active",
    });
    expect(mockApplyPlanChange).toHaveBeenCalledWith("ios-user");
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.revenuecat.com/v1/subscribers/ios-user",
      expect.objectContaining({
        headers: {
          Authorization: "Bearer appl_fixture",
          "Content-Type": "application/json",
        },
      }),
    );
  });

  it("does not change plans or credits when RevenueCat rejects verification", async () => {
    authenticate();
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => '{"code":7243}',
    });

    const response = await request.post("/sync").set(authHeader);

    expect(response.status).toBe(502);
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockApplyPlanChange).not.toHaveBeenCalled();
  });

  it("returns the verified Exclusive plan for repeated syncs without buying again", async () => {
    for (let i = 0; i < 2; i++) {
      authenticate();
      dbQueue.push({
        data: {
          plan: "empresa",
          stripe_subscription_id: "revenuecat:empresa",
          stripe_subscription_status: "active",
        },
        error: null,
      });
      dbQueue.push({ data: null, error: null });
      revenueCatResponse({
        exclusivo: {
          expires_date: "2999-01-01T00:00:00.000Z",
          product_identifier: "ibhub_exclusivo_monthly",
        },
      });

      const response = await request.post("/sync").set(authHeader);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ plan: "empresa" });
    }
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls.every(([url, options]) =>
      url.includes("/v1/subscribers/") && !options.method
    )).toBe(true);
  });

  it.each([
    ["premium", "professional"],
    ["exclusivo", "empresa"],
    ["business", "executivo"],
  ])("maps the %s entitlement to the live catalog plan %s", async (entitlementId, planId) => {
    authenticate();
    dbQueue.push({
      data: { plan: "gratuito", stripe_subscription_id: null, stripe_subscription_status: null },
      error: null,
    });
    dbQueue.push({ data: null, error: null });
    revenueCatResponse({
      [entitlementId]: { expires_date: "2999-01-01T00:00:00.000Z", product_identifier: `ibhub_${entitlementId}_monthly` },
    });

    const response = await request.post("/sync").set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ plan: planId });
    expect(mockUpdate).toHaveBeenCalledWith({
      plan: planId,
      stripe_subscription_id: `revenuecat:${planId}`,
      stripe_subscription_status: "active",
    });
    expect(mockApplyPlanChange).toHaveBeenCalledWith("ios-user");
  });

  it("keeps Enterprise above Exclusive when both store entitlements are active", async () => {
    authenticate();
    dbQueue.push({
      data: { plan: "gratuito", stripe_subscription_id: null, stripe_subscription_status: null },
      error: null,
    });
    dbQueue.push({ data: null, error: null });
    revenueCatResponse({
      exclusivo: { expires_date: "2999-01-01T00:00:00.000Z", product_identifier: "ibhub_exclusivo_monthly" },
      business: { expires_date: "2999-01-01T00:00:00.000Z", product_identifier: "ibhub_business_monthly" },
    });

    const response = await request.post("/sync").set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ plan: "executivo" });
  });

  it("does not cancel a valid Stripe subscription when RevenueCat has no entitlement", async () => {
    authenticate();
    dbQueue.push({
      data: { plan: "profissional", stripe_subscription_id: "sub_stripe_123", stripe_subscription_status: "active" },
      error: null,
    });
    revenueCatResponse({});

    const response = await request.post("/sync").set(authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ plan: "profissional" });
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockFetch.mock.calls[0][1].headers).not.toHaveProperty("X-Platform");
  });

  it("rejects a valid consumable receipt when there is no active native subscription", async () => {
    authenticate();
    dbQueue.push({ data: { stripe_subscription_id: null, stripe_subscription_status: null }, error: null });
    dbQueue.push({
      data: {
        plan: "gratuito",
        is_admin: false,
        courtesy_until: null,
        stripe_subscription_id: null,
        stripe_subscription_status: null,
        annual_plan: null,
        annual_plan_expires_at: null,
      },
      error: null,
    });
    revenueCatResponse({}, {
      ibhub_credits_20: [{ id: "transaction-1", purchase_date: "2026-08-21T00:00:00.000Z" }],
    });

    const response = await request
      .post("/grant-credits")
      .set(authHeader)
      .send({ productIdentifier: "ibhub_credits_20", transactionId: "transaction-1" });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      code: "CREDIT_PURCHASE_REQUIRES_PLAN",
      reason: "no_plan",
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("allows a Stripe-active account through the native receipt gate", async () => {
    authenticate();
    dbQueue.push({ data: { stripe_subscription_id: "sub_stripe_123", stripe_subscription_status: "active" }, error: null });
    dbQueue.push({
      data: {
        plan: "profissional",
        is_admin: false,
        courtesy_until: null,
        stripe_subscription_id: "sub_stripe_123",
        stripe_subscription_status: "active",
        annual_plan: null,
        annual_plan_expires_at: null,
      },
      error: null,
    });
    revenueCatResponse({}, {});

    const response = await request
      .post("/grant-credits")
      .set(authHeader)
      .send({ productIdentifier: "ibhub_credits_20", transactionId: "missing-transaction" });

    // The transaction is rejected only because it is absent, proving that the
    // shared entitlement gate accepted the active Stripe subscription.
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/Compra não encontrada/);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});