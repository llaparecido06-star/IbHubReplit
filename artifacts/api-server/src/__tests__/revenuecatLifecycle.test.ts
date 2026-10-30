import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";
import { storeEvent, storeSnapshot, USER, OTHER_USER, WEBHOOK_AUTH } from "./fixtures/revenuecatLifecycle.js";

const { mockFetch, mockRpc, mockLease, activateEmail, cancelEmail, enqueue } = vi.hoisted(() => ({
  mockFetch: vi.fn(), mockRpc: vi.fn(), mockLease: vi.fn(),
  activateEmail: vi.fn(), cancelEmail: vi.fn(), enqueue: vi.fn(),
}));
vi.mock("../lib/artifactQueue.js", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/artifactQueue.js")>(), enqueueArtifact: enqueue,
}));
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({ rpc: mockRpc }) }));
vi.mock("../lib/distributedLease.js", () => ({ runWithDistributedLease: mockLease }));
vi.mock("../lib/subscriptionEmail.js", () => ({
  enqueueSubscriptionActivatedEmail: activateEmail, enqueueSubscriptionCancelledEmail: cancelEmail,
}));
vi.mock("../lib/planCheck", () => ({
  resolveUserId: async (req: express.Request, res: express.Response) => {
    if (req.get("authorization") === "Bearer fixture-user") return USER;
    res.status(401).json({ error: "Not authenticated" }); return null;
  },
  getCreditPurchaseEligibility: vi.fn(),
}));
import revenuecatRouter from "../routes/revenuecat.js";
import { revenuecatWebhookRouter } from "../routes/revenuecatWebhook.js";
import { verifyRevenueCatSnapshot } from "../lib/revenuecatSubscription.js";
import { handleRevenueCatDelivery, REVENUECAT_SYNC_JOB } from "../lib/revenuecatDelivery.js";
import type { ArtifactJob } from "../lib/artifactQueue.js";

const app = express();
app.use(express.json());
app.use("/api/revenuecat", revenuecatWebhookRouter);
app.use("/api/revenuecat", revenuecatRouter);
const request = supertest(app);

let plan: string, subscription: string | null, observed: number, remaining: number;
let receipts: Map<string, Record<string, unknown>>;
let lastWorkerError: unknown;
let deliveries: Map<string, ArtifactJob>;
const quota: Record<string, number> = { gratuito: 0, professional: 40, empresa: 75, executivo: 150 };

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY", "appl_fixture");
  vi.stubEnv("REVENUECAT_WEBHOOK_AUTHORIZATION", WEBHOOK_AUTH);
  vi.stubGlobal("fetch", mockFetch);
  vi.clearAllMocks();
  plan = "gratuito"; subscription = null; observed = 0; remaining = 7;
  receipts = new Map();
  deliveries = new Map();
  lastWorkerError = undefined;
  enqueue.mockImplementation(async args => {
    if (!deliveries.has(args.idempotencyKey)) deliveries.set(args.idempotencyKey, {
      ...args, id: args.idempotencyKey, status: "pending", attempts: 0,
    } as ArtifactJob);
    return deliveries.get(args.idempotencyKey);
  });
  mockLease.mockImplementation(async (_name, work) => { await work(); return true; });
  mockFetch.mockResolvedValue({ ok: true, json: async () => storeSnapshot(1000) });
  // Stateful RPC fixture models the transactional contract. The SQL itself has
  // separate rollback-only integration checks; these tests exercise real HTTP,
  // dispatch, provider verification, serialization arguments and retry behavior.
  mockRpc.mockImplementation(async (name, args) => {
    expect(name).toBe("apply_revenuecat_subscription_snapshot_v2");
    const key = `${args.p_user_id}:${args.p_event_id}`;
    if (receipts.has(key)) return { data: { ...receipts.get(key), replayed: true, changed: false }, error: null };
    const previous = plan;
    const protectedStripe = subscription?.startsWith("sub_") ?? false;
    if (!protectedStripe && args.p_observed_at_ms >= observed) {
      plan = args.p_plan;
      subscription = plan === "gratuito" ? null : `revenuecat:${plan}`;
      remaining = quota[plan] + 7;
      observed = args.p_observed_at_ms;
    }
    const result = { plan, previous_plan: previous, changed: previous !== plan, protected: protectedStripe };
    receipts.set(key, result);
    return { data: result, error: null };
  });
});
async function webhook(body: object, authorization = WEBHOOK_AUTH) {
  const response = await request.post("/api/revenuecat/webhook").set("Authorization", authorization).send(body);
  // Drain the actual registered handler separately, as the persistent worker
  // does after HTTP 202. A failure is retained for retry, never an HTTP success
  // claim that access was granted.
  lastWorkerError = undefined;
  if (response.status === 202) {
    const eventId = (body as { event: { id: string } }).event.id;
    const job = deliveries.get(`revenuecat:event:${eventId}`)!;
    expect(job.type).toBe(REVENUECAT_SYNC_JOB);
    try { await handleRevenueCatDelivery(job); } catch (error) { lastWorkerError = error; }
  }
  return response;
}

describe("RevenueCat real HTTP lifecycle contract with provider/database fixtures", () => {
  it("authenticates the provider independently from an app user's JWT", async () => {
    expect((await webhook(storeEvent("first"), "Bearer fixture-user")).status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    expect((await webhook(storeEvent("first"))).status).toBe(202);
  });

  it("fails closed when the webhook credential is missing", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTHORIZATION", "");
    expect((await webhook(storeEvent("first"))).status).toBe(503);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([["premium", "professional"], ["exclusivo", "empresa"], ["business", "executivo"]])(
    "maps verified %s to catalog plan %s, not the event's alleged plan",
    async (entitlement, expectedPlan) => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => storeSnapshot(1000, entitlement) });
      expect((await webhook(storeEvent("first", "INITIAL_PURCHASE", { plan: "forged" }))).status).toBe(202);
      expect(plan).toBe(expectedPlan);
      expect(mockRpc.mock.calls[0][1]).toMatchObject({
        p_user_id: USER, p_plan: expectedPlan, p_event_id: "first", p_observed_at_ms: 1000,
        p_billing_day: 1,
      });
      expect(mockRpc.mock.calls[0][1].p_lease_owner).toMatch(/^[0-9a-f-]{36}$/);
      expect(remaining).toBe(quota[expectedPlan] + 7);
    },
  );

  it("deduplicates repeated events without granting monthly credits twice", async () => {
    await webhook(storeEvent("same"));
    remaining -= 3; // customer usage in the DB fixture, not a real account
    await webhook(storeEvent("same"));
    expect(remaining).toBe(79);
    expect(activateEmail).toHaveBeenCalledTimes(1);
    expect(receipts.size).toBe(1);
    expect(deliveries.size).toBe(1);
  });

  it("uses the current provider state for an old expiration delivered after renewal", async () => {
    await webhook(storeEvent("renewal", "RENEWAL"));
    expect((await webhook(storeEvent("old-expiration", "EXPIRATION", { expiration_at_ms: 1 }))).status).toBe(202);
    expect(plan).toBe("empresa");
  });

  it("passes provider observation time so a stale snapshot cannot overwrite a newer commit", async () => {
    await webhook(storeEvent("renewal", "RENEWAL"));
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => storeSnapshot(900, null) });
    await webhook(storeEvent("older-state", "EXPIRATION"));
    expect(plan).toBe("empresa");
    expect(mockRpc.mock.calls[1][1].p_observed_at_ms).toBe(900);
  });

  it.each(["EXPIRATION", "CANCELLATION", "REFUND"])("revokes only after the provider confirms no current access (%s)", async type => {
    await webhook(storeEvent("first"));
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => storeSnapshot(2000, null) });
    expect((await webhook(storeEvent("expired", type))).status).toBe(202);
    expect(plan).toBe("gratuito");
    expect(remaining).toBe(7);
    expect(cancelEmail).toHaveBeenCalledTimes(1);
  });

  it("keeps access after renewal cancellation while the paid period is still active", async () => {
    expect((await webhook(storeEvent("cancel-auto-renew", "CANCELLATION"))).status).toBe(202);
    expect(plan).toBe("empresa");
  });

  it("does not resend onboarding or cancellation on a same-plan status refresh", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { plan: "professional", previous_plan: "professional", changed: true, protected: false },
      error: null,
    });
    expect((await webhook(storeEvent("same-plan-refresh", "RENEWAL"))).status).toBe(202);
    expect(activateEmail).not.toHaveBeenCalled();
    expect(cancelEmail).not.toHaveBeenCalled();
  });
  it("updates changed products using the catalog mapping", async () => {
    await webhook(storeEvent("first"));
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => storeSnapshot(2000, "business") });
    await webhook(storeEvent("upgrade", "PRODUCT_CHANGE"));
    expect(plan).toBe("executivo");
  });

  it("durably accepts provider downtime without mutating access, and permits replaying the queued delivery", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 503 });
    expect((await webhook(storeEvent("retry"))).status).toBe(202);
    expect(lastWorkerError).toBeInstanceOf(Error);
    expect(deliveries.size).toBe(1);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(plan).toBe("gratuito");
    expect((await webhook(storeEvent("retry"))).status).toBe(202);
    expect(lastWorkerError).toBeUndefined();
    expect(plan).toBe("empresa");
  });

  it("rejects malformed provider JSON instead of interpreting it as expiration", async () => {
    plan = "empresa"; subscription = "revenuecat:empresa";
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ subscriber: {} }) });
    expect((await webhook(storeEvent("bad"))).status).toBe(202);
    expect(lastWorkerError).toBeInstanceOf(Error);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(plan).toBe("empresa");
  });

  it("retains a delivery for retry after a failed atomic credit/plan commit", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: "wallet unavailable" } });
    expect((await webhook(storeEvent("retry-commit"))).status).toBe(202);
    expect(lastWorkerError).toBeInstanceOf(Error);
    expect(plan).toBe("gratuito");
    expect(receipts.size).toBe(0);
    expect((await webhook(storeEvent("retry-commit"))).status).toBe(202);
  });

  it("preserves active Stripe subscriptions even if Apple has expired", async () => {
    plan = "executivo"; subscription = "sub_fixture"; remaining = 120;
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => storeSnapshot(1000, null) });
    expect((await webhook(storeEvent("apple-expired", "EXPIRATION"))).status).toBe(202);
    expect(plan).toBe("executivo");
    expect(subscription).toBe("sub_fixture");
    expect(remaining).toBe(120);
  });

  it("returns a retryable failure when another instance owns the customer's lease", async () => {
    mockLease.mockResolvedValueOnce(false);
    expect((await webhook(storeEvent("busy"))).status).toBe(202);
    expect(lastWorkerError).toBeInstanceOf(Error);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("ignores sandbox, other stores and unlinked anonymous accounts", async () => {
    for (const changes of [
      { environment: "SANDBOX" }, { store: "PLAY_STORE" },
      { app_user_id: "$RCAnonymousID:fixture", aliases: [] },
    ]) expect((await webhook(storeEvent("ignored", "INITIAL_PURCHASE", changes))).status).toBe(200);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("reconciles both linked accounts in a transfer even without a store field", async () => {
    await webhook(storeEvent("transfer", "TRANSFER", { store: undefined, transferred_from: [USER], transferred_to: [OTHER_USER] }));
    expect(mockRpc.mock.calls.map(([, args]) => args.p_user_id)).toEqual([USER, OTHER_USER]);
  });

  it("requires user authentication for client sync and shares the same atomic commit", async () => {
    expect((await request.post("/api/revenuecat/sync")).status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
    const response = await request.post("/api/revenuecat/sync").set("Authorization", "Bearer fixture-user");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ plan: "empresa" });
    expect(mockRpc.mock.calls[0][1].p_event_id).toMatch(/^client:/);
  });

  it("does not turn a sandbox subscription into production access", () => {
    expect(() => verifyRevenueCatSnapshot(storeSnapshot(1000, "exclusivo", { sandbox: true }))).toThrow(/Production/);
  });
  it("passes only the verified nominal Apple anniversary to the atomic commit", async () => {
    const data = storeSnapshot(1000);
    Object.assign(Object.values(data.subscriber.subscriptions)[0], {
      purchase_date: "2026-09-16T13:00:00Z", expires_date: "2026-10-16T13:00:00Z",
      original_purchase_date: "2026-09-16T13:00:00Z",
      grace_period_expires_date: "2999-01-23T00:00:00Z",
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => data });
    const response = await request.post("/api/revenuecat/sync")
      .set("Authorization", "Bearer fixture-user").send({ billing_day: 1 });
    expect(response.status).toBe(200);
    expect(mockRpc.mock.calls[0][1]).toMatchObject({
      p_billing_day: 16, p_access_until: "2999-01-23T00:00:00Z",
    });
  });
  it("keeps access unchanged and permits retry when store cycle dates are missing", async () => {
    const data = storeSnapshot(1000);
    Object.assign(Object.values(data.subscriber.subscriptions)[0], { purchase_date: undefined });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => data });
    const response = await request.post("/api/revenuecat/sync").set("Authorization", "Bearer fixture-user");
    expect(response.status).toBe(503);
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it("removes access when the verified subscription was refunded despite a future nominal expiry", () => {
    const data = storeSnapshot(1000);
    const subscription = Object.values(data.subscriber.subscriptions)[0];
    Object.assign(subscription, { refunded_at: "2000-01-01T00:00:00Z" });
    expect(verifyRevenueCatSnapshot(data).plan).toBe("gratuito");
  });
  it("keeps paid access during the provider's billing grace period", () => {
    const data = storeSnapshot(1000, "exclusivo", { expired: true });
    Object.assign(Object.values(data.subscriber.subscriptions)[0], { grace_period_expires_date: "2999-01-01T00:00:00Z" });
    expect(verifyRevenueCatSnapshot(data)).toMatchObject({ plan: "empresa", accessUntil: "2999-01-01T00:00:00Z" });
  });
  it("prioritizes Business over Exclusive when both verified entitlements are active", () => {
    const business = storeSnapshot(1000, "business");
    const exclusive = storeSnapshot(1000, "exclusivo");
    Object.assign(business.subscriber.entitlements, exclusive.subscriber.entitlements);
    Object.assign(business.subscriber.subscriptions, exclusive.subscriber.subscriptions);
    expect(verifyRevenueCatSnapshot(business).plan).toBe("executivo");
  });
  it("does not ACK if the durable queue cannot save the event", async () => {
    enqueue.mockRejectedValueOnce(new Error("Database unavailable"));
    expect((await webhook(storeEvent("unsaved"))).status).toBe(503);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(deliveries.size).toBe(0);
  });
  it("rejects invalid payloads and acknowledges provider test events without granting access", async () => {
    expect((await webhook({ event: {} })).status).toBe(400);
    expect((await webhook(storeEvent("test", "TEST"))).status).toBe(200);
    expect(enqueue).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
