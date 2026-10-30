import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import * as launchAttribution from "../lib/launchAttribution.js";
import { enqueueSubscriptionActivatedEmail } from "../lib/subscriptionEmail.js";

const m = vi.hoisted(() => ({
  profile: {
    id: "11111111-1111-4111-8111-111111111111", plan: "gratuito",
    stripe_customer_id: "cus_old", stripe_new_customer_id: "cus_new",
    stripe_subscription_id: null as string | null, stripe_subscription_status: null as string | null,
    stripe_subscription_account: null as string | null, annual_plan_expires_at: null as string | null,
  },
  events: new Map<string, string>(), reservation: "22222222-2222-4222-8222-222222222222",
  rpcFailure: false, providerFailure: false, profileWriteFailure: false, profileWriteMissing: false,
  legacyOpen: false, created: vi.fn(), portal: vi.fn(), grant: vi.fn(),
  records: [] as Array<Record<string, unknown>>,
  event: null as null | { id: string; type: string; data: { object: Record<string, unknown> } },
}));
const price = (id: string, amount = 14999) => ({
  id, active: true, livemode: true, currency: "brl",
  unit_amount: id === "price_1UVXupQm4E2r8AupjsNQJQDg" ? 149999 : amount,
  product: "prod_new_basic", recurring: {
    interval: id === "price_1UVXupQm4E2r8AupjsNQJQDg" ? "year" : "month", interval_count: 1,
  },
});
const subscription = (status = "active", id = "sub_new") => ({
  id, status, customer: "cus_new", metadata: { supabase_user_id: m.profile.id, plan: "basico" },
  items: { data: [{ id: "si_new", price: price("price_1UVXroQm4E2r8Aup3Ndets5L"),
    current_period_end: 1800000000 }] },
  billing_cycle_anchor: 1790000000, cancel_at_period_end: false,
});
const db = {
  auth: {
    getUser: vi.fn(async () => ({ data: { user: { id: m.profile.id } }, error: null })),
    admin: { getUserById: vi.fn(async () => ({ data: { user: { email: "fixture@example.test" } } })) },
  },
  from(table: string) {
    let column = ""; let match = ""; let target = ""; let values: Record<string, unknown> | null = null;
    const chain: any = {
      select(cols: string) { column = cols; return chain; },
      eq(key: string, value: string) { if (key === "stripe_new_customer_id" || key === "stripe_customer_id" || key === "id") { match = key; target = value; } return chain; },
      is() { return chain; }, not() { return chain; },
      update(update: Record<string, unknown>) { values = update; return chain; },
      async maybeSingle() {
        if (table === "credit_packages") return { data: {
          id: "pack_fixture", label: "Fixture", price_brl: 9900, ai_credits: 5, ia_credits: 5, revelation_credits: 1,
        }, error: null };
        if (table === "profiles") {
          if (values) {
            if (m.profileWriteFailure) return { data: null, error: { code: "42703", message: 'record "c" has no field "one_time_credits"' } };
            if (m.profileWriteMissing) return { data: null, error: null };
            Object.assign(m.profile, values); m.records.push(values); return { data: { id: m.profile.id }, error: null };
          }
          if (match === "stripe_new_customer_id" && target !== m.profile.stripe_new_customer_id
            || match === "stripe_customer_id" && target !== m.profile.stripe_customer_id) return { data: null, error: null };
          return { data: column === "id" ? { id: m.profile.id } : { ...m.profile }, error: null };
        }
        return { data: null, error: null };
      },
      async single() {
        if (table === "plans") return { data: { id: "basico", stripe_price_id: "price_legacy",
          price_cents: 14999, is_active: true }, error: null };
        return { data: { ...m.profile }, error: null };
      },
      then(resolve: any) {
        if (values) { Object.assign(m.profile, values); m.records.push(values); }
        return Promise.resolve({ data: null, error: null }).then(resolve);
      },
    };
    return chain;
  },
  async rpc(name: string, args: Record<string, string>) {
    if (m.rpcFailure) return { data: null, error: { message: "fixture unavailable" } };
    if (name === "reserve_stripe_checkout") return { data: { id: m.reservation,
      expires_at: new Date(Date.now() + 31 * 60000).toISOString() }, error: null };
    if (name === "claim_stripe_account_event") {
      const k = `${args.p_account}:${args.p_event_id}`;
      if (m.events.get(k) === "done") return { data: "done", error: null };
      m.events.set(k, "processing");
      return { data: "claimed", error: null };
    }
    if (name === "finish_stripe_account_event") {
      m.events.set(`${args.p_account}:${args.p_event_id}`, args.p_success ? "done" : "retry");
      return { data: true, error: null };
    }
    return { data: true, error: null };
  },
};
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({
  from: (...args: Parameters<typeof db.from>) => db.from(...args),
  rpc: (...args: Parameters<typeof db.rpc>) => db.rpc(...args),
  auth: {
    getUser: (_token: string) => db.auth.getUser(),
    admin: { getUserById: (_id: string) => db.auth.admin.getUserById() },
  },
}) }));
vi.mock("../lib/creditUtils.js", () => ({ applyPlanChangeToAllCredits: (...args: unknown[]) => m.grant(...args) }));
vi.mock("../lib/subscriptionEmail.js", () => ({
  enqueueSubscriptionActivatedEmail: vi.fn(), enqueueSubscriptionCancelledEmail: vi.fn(),
  enqueueSubscriptionPaymentFailedEmail: vi.fn(),
}));
vi.mock("../lib/planCheck.js", () => ({ getCreditPurchaseEligibility: vi.fn(async () => ({ eligible: true })) }));
vi.mock("stripe", () => ({
  default: class {
    private account: string;
    static errors = { StripeError: class StripeError extends Error {} };
    constructor(key: string) { this.account = key.includes("new") ? "new" : "legacy"; }
    get accounts() { return { retrieve: vi.fn(async () => ({
      id: this.account === "new" ? "acct_1UQTTwQm4E2r8Aup" : "acct_legacy", charges_enabled: true,
    })) }; }
    get customers() { return { retrieve: vi.fn(async () => ({ id: "cus_" + (this.account === "new" ? "new" : "old") })) }; }
    get prices() { return { retrieve: vi.fn(async (id: string) => price(id)) }; }
    get subscriptions() { return {
      retrieve: vi.fn(async () => {
        if (m.providerFailure) throw new Error("provider offline");
        return subscription();
      }),
      list: vi.fn(async () => ({
        data: this.account === "legacy" && m.legacyOpen ? [{ status: "active" }] : [], has_more: false,
      })),
    }; }
    get checkout() { return { sessions: { create: (...args: unknown[]) => m.created(this.account, ...args) } }; }
    get billingPortal() { return { sessions: { create: (...args: unknown[]) => m.portal(this.account, ...args) } }; }
    get webhooks() { return { constructEvent: (_body: Buffer, signature: string, secret: string) => {
      if (secret !== `whsec_${signature}` || signature !== this.account || !m.event) throw new Error("invalid signature");
      return m.event;
    } }; }
  },
}));
import router from "../routes/stripe.js";
const app = express();
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use((req, _res, next) => { req.log = { warn: vi.fn(), info: vi.fn(), error: vi.fn() } as any; next(); });
app.use("/api", router);
const checkout = () => request(app).post("/api/stripe/create-checkout-session")
  .set("Authorization","Bearer fixture").send({ plan: "basico" });
const webhook = (signature: string) => request(app).post("/api/stripe/webhook")
  .set("stripe-signature", signature).set("Content-Type", "application/json").send(JSON.stringify(m.event));
beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY","sk_live_legacy_fixture");
  vi.stubEnv("STRIPE_NEW_SECRET_KEY","sk_live_new_fixture");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET","whsec_legacy");
  vi.stubEnv("STRIPE_NEW_WEBHOOK_SECRET","whsec_new");
  vi.stubEnv("STRIPE_NEW_PORTAL_CONFIGURATION_ID","bpc_new_fixture");
  vi.stubEnv("STRIPE_NEW_ACCOUNT_VERIFIED","acct_1UQTTwQm4E2r8Aup");
  vi.stubEnv("STRIPE_DUAL_ACCOUNT_READY","true");
  vi.stubEnv("STRIPE_CHECKOUT_ACCOUNT","new");
  vi.stubEnv("WEB_BASE_URL","https://example.test");
  m.profile.plan = "gratuito"; m.profile.stripe_subscription_id = null;
  m.profile.stripe_subscription_status = null; m.profile.stripe_subscription_account = null;
  m.profile.annual_plan_expires_at = null;
  m.events.clear(); m.records.length = 0; m.rpcFailure = false; m.providerFailure = false; m.legacyOpen = false;
  m.profileWriteFailure = false; m.profileWriteMissing = false;
  m.event = null; m.created.mockReset().mockResolvedValue({ url: "https://checkout.stripe.test/fixture" });
  m.portal.mockReset().mockResolvedValue({ url: "https://billing.stripe.test/fixture" });
  m.grant.mockReset();
  vi.mocked(enqueueSubscriptionActivatedEmail).mockReset();
});
describe("two merchant accounts, HTTP fixtures only", () => {
  it("publishes only non-personal effective prices for new sales without touching contracts", async () => {
    const result = await request(app).get("/api/stripe/sales-catalog");
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(result.body.account).toBe("new");
    expect(result.body.plans).toHaveLength(5);
    expect(result.body.plans.find((p: any) => p.id === "basico")).toMatchObject({
      annualPriceId: "price_1UVXupQm4E2r8AupjsNQJQDg", annualCents: 149999,
    });
    expect(JSON.stringify(result.body)).not.toMatch(/secret|customer|subscription|sk_live|whsec/);
    expect(m.records).toHaveLength(0);
    expect(m.created).not.toHaveBeenCalled();
  });
  it("preserves the legacy catalogue and fails closed if the new account is not released", async () => {
    vi.stubEnv("STRIPE_CHECKOUT_ACCOUNT", "legacy");
    expect((await request(app).get("/api/stripe/sales-catalog")).body).toEqual({ account: "legacy", plans: [] });
    vi.stubEnv("STRIPE_CHECKOUT_ACCOUNT", "new");
    vi.stubEnv("STRIPE_DUAL_ACCOUNT_READY", "false");
    expect((await request(app).get("/api/stripe/sales-catalog")).status).toBe(503);
    expect(m.created).not.toHaveBeenCalled();
  });
  it("charges the full year once per annual subscription period on the new account, without a monthly launch discount", async () => {
    const result = await request(app).post("/api/stripe/create-annual-checkout-session")
      .set("Authorization", "Bearer fixture").send({ planId: "basico", mode: "recurring" });
    expect(result.status).toBe(200);
    expect(m.created).toHaveBeenCalledTimes(1);
    const [account, params] = m.created.mock.calls[0];
    expect(account).toBe("new");
    expect(params.mode).toBe("subscription");
    expect(params.line_items).toEqual([{ price: "price_1UVXupQm4E2r8AupjsNQJQDg", quantity: 1 }]);
    expect(params.subscription_data.metadata.annual_mode).toBe("recurring");
    expect(params.discounts).toBeUndefined();
    expect(params.payment_intent_data).toBeUndefined();
    expect(m.records).toHaveLength(0);
    expect(m.grant).not.toHaveBeenCalled();
  });
  it("cannot start a second annual purchase when a legacy subscription is still active", async () => {
    m.legacyOpen = true;
    const result = await request(app).post("/api/stripe/create-annual-checkout-session")
      .set("Authorization", "Bearer fixture").send({ planId: "basico", mode: "recurring" });
    expect(result.status).toBe(409);
    expect(m.created).not.toHaveBeenCalled();
    expect(m.grant).not.toHaveBeenCalled();
  });
  it("accepts a nonfinancial portal snapshot without touching profiles, credits or event leases", async () => {
    m.event = { id: "evt_probe_fixture", type: "billing_portal.configuration.updated",
      data: { object: { id: "bpc_fixture", object: "billing_portal.configuration", active: true } } };
    expect((await webhook("new")).status).toBe(200);
    expect(m.records).toHaveLength(0);
    expect(m.events.size).toBe(0);
    expect(m.grant).not.toHaveBeenCalled();
  });
  it("never opens new checkout without a verified webhook and migration gate", async () => {
    vi.stubEnv("STRIPE_NEW_WEBHOOK_SECRET", "");
    expect((await checkout()).status).toBe(503);
    expect(m.created).not.toHaveBeenCalled();
  });
  it("reuses the same reservation on retry; only the new account's customer is used", async () => {
    const first = await checkout(); const second = await checkout();
    expect(first.status).toBe(200); expect(second.status).toBe(200);
    expect(m.created).toHaveBeenCalledTimes(2);
    expect(m.created.mock.calls.map(c => [c[0], c[1].customer, c[1].line_items[0].price, c[2].idempotencyKey]))
      .toEqual(Array(2).fill(["new","cus_new","price_1UVXroQm4E2r8Aup3Ndets5L",
        `ibhub-checkout:new:${m.reservation}`]));
    expect(m.profile.stripe_customer_id).toBe("cus_old");
  });
  it("retries a timed-out provider call with the identical account-scoped key", async () => {
    m.created.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({ url: "https://checkout.stripe.test/fixture" });
    expect((await checkout()).status).toBe(500);
    expect((await checkout()).status).toBe(200);
    expect(m.created).toHaveBeenCalledTimes(2);
    expect(m.created.mock.calls[0][2].idempotencyKey).toBe(m.created.mock.calls[1][2].idempotencyKey);
  });
  it("fails closed on a reservation failure or an active subscription in either account", async () => {
    m.rpcFailure = true;
    expect((await checkout()).status).toBe(500);
    m.rpcFailure = false; m.profile.stripe_subscription_id = "sub_old";
    m.profile.stripe_subscription_status = "active";
    expect((await checkout()).status).toBe(409);
    expect(m.created).not.toHaveBeenCalled();
  });
  it("checks the old merchant for paid subscriptions even if the profile has no current marker", async () => {
    m.legacyOpen = true;
    expect((await checkout()).status).toBe(409);
    expect(m.created).not.toHaveBeenCalled();
  });
  it("sells a new credit pack on the new merchant without moving an existing legacy subscription", async () => {
    m.profile.stripe_subscription_id = "sub_old"; m.profile.stripe_subscription_status = "active";
    m.profile.stripe_subscription_account = "legacy"; m.profile.plan = "basico";
    const result = await request(app).post("/api/stripe/create-credit-checkout-session")
      .set("Authorization","Bearer fixture").send({ packageId: "pack_fixture" });
    expect(result.status).toBe(200);
    expect(m.created).toHaveBeenCalledWith("new", expect.objectContaining({
      customer: "cus_new", mode: "payment", metadata: expect.objectContaining({ credit_package_id: "pack_fixture" }),
    }), expect.objectContaining({ idempotencyKey: expect.stringContaining("ibhub-checkout:new:") }));
    expect(m.profile.stripe_subscription_id).toBe("sub_old");
    expect(m.profile.stripe_subscription_account).toBe("legacy");
  });
  it("does not reuse an annual recurring price for a one-time payment on the new merchant", async () => {
    const result = await request(app).post("/api/stripe/create-annual-checkout-session")
      .set("Authorization","Bearer fixture").send({ planId: "basico", mode: "onetime" });
    expect(result.status).toBe(503);
    expect(m.created).not.toHaveBeenCalled();
  });
  it("accepts a new subscription once; stale legacy deletion and repeated event cannot revoke it", async () => {
    m.event = { id: "evt_new", type: "checkout.session.completed", data: { object: {
      id: "cs_new", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
      metadata: { supabase_user_id: m.profile.id, plan: "basico" },
    } } };
    expect((await webhook("new")).status).toBe(200);
    expect(m.profile.stripe_subscription_account).toBe("new");
    expect(m.profile.plan).toBe("basico");
    expect(m.grant).toHaveBeenCalledTimes(1);
    const portal = await request(app).post("/api/stripe/create-portal-session")
      .set("Authorization","Bearer fixture").send({});
    expect(portal.status).toBe(200);
    expect(m.portal).toHaveBeenCalledWith("new", expect.objectContaining({
      customer: "cus_new", configuration: "bpc_new_fixture",
    }));
    expect((await webhook("new")).status).toBe(200);
    expect(m.grant).toHaveBeenCalledTimes(1);
    m.event = { id: "evt_old", type: "customer.subscription.deleted", data: { object: {
      ...subscription("canceled","sub_old"), customer: "cus_old",
    } } };
    expect((await webhook("legacy")).status).toBe(200);
    expect(m.profile.plan).toBe("basico");
    expect(m.grant).toHaveBeenCalledTimes(1);
  });
  it("retries after provider outage without granting access or acknowledging success", async () => {
    m.event = { id: "evt_offline", type: "checkout.session.completed", data: { object: {
      id: "cs_new", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
      metadata: { supabase_user_id: m.profile.id },
    } } };
    m.providerFailure = true;
    expect((await webhook("new")).status).toBe(500);
    expect(m.events.get("new:evt_offline")).toBe("retry");
    expect(m.grant).not.toHaveBeenCalled();
    m.providerFailure = false;
    expect((await webhook("new")).status).toBe(200);
    expect(m.grant).toHaveBeenCalledTimes(1);
  });
  it("keeps a failed database activation retryable and activates once after recovery", async () => {
    m.event = { id: "evt_schema_failure", type: "checkout.session.completed", data: { object: {
      id: "cs_schema_fixture", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
      metadata: { supabase_user_id: m.profile.id },
    } } };
    m.profileWriteFailure = true;
    expect((await webhook("new")).status).toBe(500);
    expect(m.events.get("new:evt_schema_failure")).toBe("retry");
    expect(m.profile.plan).toBe("gratuito");
    expect(m.profile.stripe_subscription_id).toBeNull();
    expect(m.grant).not.toHaveBeenCalled();
    m.profileWriteFailure = false;
    expect((await webhook("new")).status).toBe(200);
    expect(m.profile.plan).toBe("basico");
    expect(m.events.get("new:evt_schema_failure")).toBe("done");
    expect((await webhook("new")).status).toBe(200);
    expect(m.grant).toHaveBeenCalledTimes(1);
  });
  it("does not acknowledge an activation when no profile row was updated", async () => {
    m.event = { id: "evt_missing_update", type: "checkout.session.completed", data: { object: {
      id: "cs_missing_fixture", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
      metadata: { supabase_user_id: m.profile.id },
    } } };
    m.profileWriteMissing = true;
    expect((await webhook("new")).status).toBe(500);
    expect(m.events.get("new:evt_missing_update")).toBe("retry");
    expect(m.profile.plan).toBe("gratuito");
    expect(m.grant).not.toHaveBeenCalled();
    m.profileWriteMissing = false;
    expect((await webhook("new")).status).toBe(200);
    expect(m.profile.plan).toBe("basico");
    expect(m.grant).toHaveBeenCalledTimes(1);
  });
  it("ignores an out-of-order expired notification while provider still reports active", async () => {
    m.profile.plan = "basico"; m.profile.stripe_subscription_id = "sub_new";
    m.profile.stripe_subscription_status = "active"; m.profile.stripe_subscription_account = "new";
    m.event = { id: "evt_stale", type: "customer.subscription.updated",
      data: { object: subscription("canceled") } };
    expect((await webhook("new")).status).toBe(200);
    expect(m.profile.plan).toBe("basico");
    expect(m.grant).not.toHaveBeenCalled();
  });
  it("rejects customer metadata claiming a different profile", async () => {
    m.event = { id: "evt_impersonate", type: "checkout.session.completed", data: { object: {
      id: "cs_impersonate", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
      metadata: { supabase_user_id: "33333333-3333-4333-8333-333333333333" },
    } } };
    expect((await webhook("new")).status).toBe(500);
    expect(m.grant).not.toHaveBeenCalled();
  });
  it("routes authenticated paid-invoice events to read-only provider verification without credit grants", async () => {
    const handler = vi.spyOn(launchAttribution, "recordLaunchInvoice").mockResolvedValue(undefined);
    try {
      m.event = { id: "evt_invoice_fixture", type: "invoice.paid", data: { object: { id: "in_fixture" } } };
      expect((await webhook("new")).status).toBe(200);
      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ account: "new", invoiceId: "in_fixture" }));
      expect(m.grant).not.toHaveBeenCalled();
      handler.mockRejectedValueOnce(new Error("provider timeout"));
      expect((await webhook("new")).status).toBe(500);
      expect(m.grant).not.toHaveBeenCalled();
    } finally { handler.mockRestore(); }
  });
  it("uses the same onboarding key for the checkout and paid first invoice, without new credits", async () => {
    const handler = vi.spyOn(launchAttribution, "recordLaunchInvoice").mockResolvedValue(undefined);
    try {
      m.event = { id: "evt_welcome_checkout", type: "checkout.session.completed", data: { object: {
        id: "cs_welcome", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
        metadata: { supabase_user_id: m.profile.id },
      } } };
      expect((await webhook("new")).status).toBe(200);
      const firstCall = vi.mocked(enqueueSubscriptionActivatedEmail).mock.calls[0][0];
      m.grant.mockClear();
      m.event = { id: "evt_welcome_invoice", type: "invoice.paid", data: { object: {
        id: "in_welcome", status: "paid", amount_paid: 14999, billing_reason: "subscription_create",
        parent: { subscription_details: { subscription: "sub_new" } },
      } } };
      expect((await webhook("new")).status).toBe(200);
      expect(enqueueSubscriptionActivatedEmail).toHaveBeenLastCalledWith(expect.objectContaining({
        activationKey: firstCall.activationKey, paymentConfirmed: true, billingCycle: "mensal",
      }));
      expect(m.grant).not.toHaveBeenCalled();
    } finally { handler.mockRestore(); }
  });
  it.each(["subscription_cycle", "subscription_update"])("does not send onboarding for %s invoices", async billingReason => {
    const handler = vi.spyOn(launchAttribution, "recordLaunchInvoice").mockResolvedValue(undefined);
    try {
      m.event = { id: `evt_${billingReason}`, type: "invoice.paid", data: { object: {
        id: "in_fixture", status: "paid", amount_paid: 14999, billing_reason: billingReason,
        parent: { subscription_details: { subscription: "sub_new" } },
      } } };
      expect((await webhook("new")).status).toBe(200);
      expect(enqueueSubscriptionActivatedEmail).not.toHaveBeenCalled();
      expect(m.grant).not.toHaveBeenCalled();
    } finally { handler.mockRestore(); }
  });
  it("waits for benefits before onboarding a paid invoice and permits a retry", async () => {
    const handler = vi.spyOn(launchAttribution, "recordLaunchInvoice").mockResolvedValue(undefined);
    try {
      m.event = { id: "evt_waiting_benefits", type: "invoice.paid", data: { object: {
        id: "in_waiting", status: "paid", amount_paid: 14999, billing_reason: "subscription_create",
        parent: { subscription_details: { subscription: "sub_new" } },
      } } };
      expect((await webhook("new")).status).toBe(500);
      expect(enqueueSubscriptionActivatedEmail).not.toHaveBeenCalled();
      expect(m.grant).not.toHaveBeenCalled();
      m.profile.plan = "basico"; m.profile.stripe_subscription_id = "sub_new";
      m.profile.stripe_subscription_status = "active"; m.profile.stripe_subscription_account = "new";
      expect((await webhook("new")).status).toBe(200);
      expect(enqueueSubscriptionActivatedEmail).toHaveBeenCalledOnce();
    } finally { handler.mockRestore(); }
  });
  it("does not prevent activated benefits if the email queue is temporarily unavailable", async () => {
    vi.mocked(enqueueSubscriptionActivatedEmail).mockRejectedValueOnce(new Error("queue unavailable"));
    m.event = { id: "evt_email_failure", type: "checkout.session.completed", data: { object: {
      id: "cs_email_failure", customer: "cus_new", subscription: "sub_new", payment_status: "paid",
      metadata: { supabase_user_id: m.profile.id },
    } } };
    expect((await webhook("new")).status).toBe(500);
    expect(m.profile.plan).toBe("basico");
    expect(m.profile.stripe_subscription_status).toBe("active");
    expect((await webhook("new")).status).toBe(200);
    expect(m.profile.plan).toBe("basico");
  });
  it("does not send a payment confirmation for an unpaid checkout", async () => {
    m.event = { id: "evt_unpaid_onboarding", type: "checkout.session.completed", data: { object: {
      id: "cs_unpaid_onboarding", customer: "cus_new", subscription: "sub_new", payment_status: "unpaid",
      metadata: { supabase_user_id: m.profile.id },
    } } };
    expect((await webhook("new")).status).toBe(200);
    expect(enqueueSubscriptionActivatedEmail).not.toHaveBeenCalled();
  });
  it("routes authenticated refund events without changing plans or credits", async () => {
    const handler = vi.spyOn(launchAttribution, "recordLaunchRefund").mockResolvedValue(undefined);
    try {
      m.event = { id: "evt_refund_fixture", type: "charge.refunded", data: { object: { id: "ch_fixture" } } };
      expect((await webhook("new")).status).toBe(200);
      expect(handler).toHaveBeenCalledWith(expect.anything(), expect.anything(), "new", "ch_fixture");
      expect(m.grant).not.toHaveBeenCalled();
      expect(m.records).toHaveLength(0);
    } finally { handler.mockRestore(); }
  });
  it("rejects a signature from an untrusted account", async () => {
    m.event = { id: "evt_invalid", type: "customer.subscription.deleted", data: { object: {
      ...subscription("canceled"), customer: "cus_new",
    } } };
    expect((await webhook("invalid")).status).toBe(400);
    expect(m.records).toHaveLength(0);
  });
});
