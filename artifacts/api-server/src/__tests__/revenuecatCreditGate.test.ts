import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

// Subscription HTTP/atomic-commit regressions live in revenuecatLifecycle.
// Keep the separate existing consumable purchase policy unchanged here.
const { dbQueue, mockFetch, mockGetUser } = vi.hoisted(() => ({
  dbQueue: [] as Array<{ data: unknown; error: unknown }>,
  mockFetch: vi.fn(), mockGetUser: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => {
  function chain(result: { data: unknown; error: unknown }) {
    const value: Record<string, unknown> = {};
    for (const method of ["select", "eq", "upsert", "delete", "update"]) value[method] = () => value;
    value.maybeSingle = () => Promise.resolve(result);
    value.then = (resolve: (response: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return value;
  }
  return { createClient: () => ({
    auth: { getUser: mockGetUser }, from: () => chain(dbQueue.shift() ?? { data: null, error: null }),
  }) };
});
import revenuecatRouter from "../routes/revenuecat.js";
const app = express();
app.use(express.json());
app.use(revenuecatRouter);
const request = supertest(app);
const authHeader = { Authorization: "Bearer test-token" };
beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY", "appl_fixture");
  vi.stubGlobal("fetch", mockFetch);
  vi.clearAllMocks(); dbQueue.length = 0;
  mockGetUser.mockResolvedValue({ data: { user: { id: "ios-user" } }, error: null });
  mockFetch.mockResolvedValue({ ok: true, json: async () => ({ subscriber: { entitlements: {}, non_subscriptions: {} } }) });
});
describe("RevenueCat consumable credit purchase gate", () => {
  it("rejects credit grants without a verified paid subscription", async () => {
    dbQueue.push({ data: { plan: "gratuito", stripe_subscription_id: null, stripe_subscription_status: null }, error: null });
    dbQueue.push({ data: { plan: "gratuito", stripe_subscription_id: null, stripe_subscription_status: null, stripe_current_period_end: null }, error: null });
    const response = await request.post("/grant-credits").set(authHeader).send({
      productIdentifier: "ibhub_credits_20", transactionId: "fixture-transaction",
    });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CREDIT_PURCHASE_REQUIRES_PLAN");
  });
  it("keeps allowing a verified active Stripe subscriber to reach transaction verification", async () => {
    const stripe = { plan: "profissional", stripe_subscription_id: "sub_fixture", stripe_subscription_status: "active", stripe_current_period_end: "2999-01-01T00:00:00Z" };
    dbQueue.push({ data: stripe, error: null }, { data: stripe, error: null });
    const response = await request.post("/grant-credits").set(authHeader).send({
      productIdentifier: "ibhub_credits_20", transactionId: "fixture-transaction",
    });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Compra não encontrada na RevenueCat");
  });
});
