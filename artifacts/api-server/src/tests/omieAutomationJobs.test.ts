import { describe, it, expect, vi } from "vitest";
import { makeOmieAutomaticHandler } from "../lib/omieAutomationJobs.js";
import { captureOmieSale, resolveAutomaticCharge, verifyAutomaticDestination, OMIE_REQUIRED_TOPICS } from "../lib/omieAutomation.js";
import { OMIE_AUTO_JOB } from "../lib/omieAutomationModel.js";
import { BatchError } from "../lib/omieBatchModel.js";
import { NEW_STRIPE_ACCOUNT_ID } from "../lib/stripeAccounts.js";
import { ACTOR, ID, batchFixture, previewFixture } from "./omieBatchFixtures.js";
import type { ArtifactJob } from "../lib/artifactQueue.js";
function setup() {
  const batch = batchFixture(); batch.origin = "automatic";
  const cutoff = new Date(Date.now() - 60000).toISOString(), epoch = ID;
  const control = { mode: "active", cutoff, epoch, activated_by: ACTOR, context: batch.plan.context,
    webhook: { endpointId: "we_fixture", urlFingerprint: "a".repeat(64), host: "fixture.invalid" } };
  const event = { id: ID, epoch, status: "queued", event_type: "invoice.paid", object_id: "in_fixture", batch_id: null, code: null };
  const row = previewFixture(); row.rows[0]!.document.status = "historical"; row.rows[0]!.blockers = ["no_verified_financial_link"];
  const db = {
    from: vi.fn((table: string) => {
      const c: any = { select: () => c, eq: () => c,
        single: async () => ({ data: control, error: null }),
        maybeSingle: async () => ({ data: table === "omie_finance_events" ? event : table === "omie_finance_batches" ? batch : null, error: null }) };
      return c;
    }),
    rpc: vi.fn(async (name: string, args: any) => ({ data: name === "omie_automation_prepare"
      ? { ...event, status: "processing", batch_id: ID } : { ...event, status: args.p_status }, error: null })),
  };
  const charge = { id: "ch_fixtureA", paid: true, captured: true, status: "succeeded", amount: 10000,
    created: Math.floor(Date.now()/1000), amount_refunded: 0, disputed: false, livemode: true };
  const resolve = vi.fn(async () => charge as any), build = vi.fn(async () => row);
  const verifyDestination = vi.fn(async () => control.webhook);
  const execute = vi.fn(async () => { batch.status = "completed"; });
  const handler = makeOmieAutomaticHandler({ db: db as any, resolve, build, execute, verifyDestination });
  const job = { id: ID, type: OMIE_AUTO_JOB, payload: { eventId: ID }, lease_owner: ID, attempts: 1, max_attempts: 5 } as ArtifactJob;
  return { handler, job, db, control, event, charge, batch, row, build, resolve, execute, verifyDestination };
}
describe("New-sale worker fixtures only", () => {
  it("resolves confirmed charge and runs the exact shared importer before reporting completion", async () => {
    const h = setup(); await h.handler(h.job);
    expect(h.execute).toHaveBeenCalledWith(expect.objectContaining({ payload: { batchId: ID }, type: "omieApprovedHistoricalBatch" }));
    expect(h.db.rpc.mock.calls.at(-1)?.[1].p_status).toBe("completed");
  });
  it("pause holds cases without provider calls or financial work", async () => {
    const h = setup(); h.control.mode = "paused"; await h.handler(h.job);
    expect(h.resolve).not.toHaveBeenCalled(); expect(h.execute).not.toHaveBeenCalled();
    expect(h.db.rpc.mock.calls.at(-1)?.[1]).toMatchObject({ p_status: "held" });
  });
  it("event replay does not execute a completed case again", async () => {
    const h = setup(); h.event.status = "completed"; await h.handler(h.job); expect(h.execute).not.toHaveBeenCalled();
  });
  it("old confirmed charge is historical, not a newly approved automatic purchase", async () => {
    const h = setup(); h.charge.created = 1; await h.handler(h.job);
    expect(h.execute).not.toHaveBeenCalled(); expect(h.db.rpc.mock.calls.at(-1)?.[1].p_status).toBe("historical");
  });
  it.each(["refund", "dispute", "unpaid"])("reviews %s without changing money or benefits", async reason => {
    const h = setup(); if (reason === "refund") h.charge.amount_refunded = 1;
    if (reason === "dispute") h.charge.disputed = true; if (reason === "unpaid") h.charge.captured = false;
    await h.handler(h.job); expect(h.execute).not.toHaveBeenCalled();
    expect(h.db.rpc.mock.calls.at(-1)?.[1].p_status).toBe("review");
  });
  it.each(["title_outcome_unknown","receipt_outcome_unknown","fee_outcome_unknown","provider_result_not_confirmed"])("retries %s by consulting the same shared checkpoint flow", async code => {
    const h = setup(); h.execute.mockRejectedValue(new BatchError(code));
    await expect(h.handler(h.job)).rejects.toThrow(code);
    expect(h.db.rpc.mock.calls.at(-1)?.[1]).toMatchObject({ p_status: "retry", p_code: code });
  });
  it("unavailable fee reaches dead-letter at the bounded attempt limit without zero-fee fabrication", async () => {
    const h = setup(); h.row.rows[0]!.blockers.push("fees_unavailable"); h.row.rows[0]!.feeCents = null;
    h.job.attempts = 5; await expect(h.handler(h.job)).rejects.toThrow("fees_unavailable");
    expect(h.execute).not.toHaveBeenCalled(); expect(h.db.rpc.mock.calls.at(-1)?.[1].p_status).toBe("dead");
  });
  it("a changed provider company blocks writing and leaves a review case", async () => {
    const h = setup(); h.verifyDestination.mockRejectedValue(new BatchError("financial_configuration_requires_review"));
    await h.handler(h.job); expect(h.execute).not.toHaveBeenCalled();
    expect(h.db.rpc.mock.calls.at(-1)?.[1].p_code).toBe("financial_configuration_requires_review");
  });
  it("raw provider bodies never reach durable audit or thrown queue errors", async () => {
    const h = setup(); h.resolve.mockRejectedValue(Error("FIXTURE_SECRET private@example.invalid"));
    await expect(h.handler(h.job)).rejects.toThrow("provider_read_unavailable");
    expect(JSON.stringify(h.db.rpc.mock.calls)).not.toContain("FIXTURE_SECRET");
  });
  it("legacy and unrelated events never touch the financial journal", async () => {
    const db = { rpc: vi.fn() };
    await captureOmieSale("legacy", { type: "invoice.paid" } as any, db as any);
    await captureOmieSale("new", { type: "customer.subscription.updated" } as any, db as any);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("new authenticated journal stores only event/object identities, not message/customer data", async () => {
    const db = { rpc: vi.fn(async () => ({ data: null, error: null })) };
    await captureOmieSale("new", { id: "evt_fixture", type: "invoice.paid", created: 200, livemode: true,
      data: { object: { id: "in_fixture", customer_email: "private@example.invalid" } } } as any, db as any);
    expect(JSON.stringify(db.rpc.mock.calls)).not.toContain("private@");
    expect(db.rpc.mock.calls[0]).toMatchObject(["omie_automation_capture", { p_merchant: NEW_STRIPE_ACCOUNT_ID }]);
  });
  it("missing refund/dispute topics or multiple destinations prevent activation", async () => {
    const endpoint = { id: "we_fixture", status: "enabled", url: "https://fixture.invalid/api/stripe/webhook", enabled_events: ["invoice.paid"] };
    const sdk = { accounts: { retrieve: vi.fn(async () => ({ id: NEW_STRIPE_ACCOUNT_ID, charges_enabled: true })) },
      webhookEndpoints: { list: vi.fn(async () => ({ has_more: false, data: [endpoint] })) } };
    await expect(verifyAutomaticDestination(undefined, sdk as any)).rejects.toThrow("webhook_configuration_requires_review");
    endpoint.enabled_events = [...OMIE_REQUIRED_TOPICS];
    expect((await verifyAutomaticDestination(undefined, sdk as any)).host).toBe("fixture.invalid");
    sdk.webhookEndpoints.list.mockResolvedValueOnce({ has_more: false, data: [endpoint, endpoint] });
    await expect(verifyAutomaticDestination(undefined, sdk as any)).rejects.toThrow();
  });
  it("checkout cannot guess the current invoice of an old subscription", async () => {
    const sdk = { accounts: { retrieve: vi.fn(async () => ({ id: NEW_STRIPE_ACCOUNT_ID, charges_enabled: true })) },
      checkout: { sessions: { retrieve: vi.fn(async () => ({ status: "complete", payment_status: "paid",
        invoice: null, payment_intent: null, subscription: "sub_other" })) } } };
    await expect(resolveAutomaticCharge({ event_type: "checkout.session.completed", object_id: "cs_fixture" } as any, sdk as any))
      .rejects.toThrow("payment_identity_requires_review");
  });
  it("resolves one paid invoice link to its exact charge, never to a different current renewal", async () => {
    const invoice = { status: "paid", amount_paid: 10000 };
    const links = { has_more: false, data: [{ status: "paid", payment: { charge: "ch_fixtureA" } }] };
    const sdk = { accounts: { retrieve: vi.fn(async () => ({ id: NEW_STRIPE_ACCOUNT_ID, charges_enabled: true })) },
      invoices: { retrieve: vi.fn(async () => invoice) }, invoicePayments: { list: vi.fn(async () => links) },
      charges: { retrieve: vi.fn(async () => ({ id: "ch_fixtureA", paid: true, captured: true })) } };
    expect((await resolveAutomaticCharge({ event_type: "invoice.paid", object_id: "in_fixture" } as any, sdk as any)).id).toBe("ch_fixtureA");
    links.data[0]!.status = "open";
    await expect(resolveAutomaticCharge({ event_type: "invoice.paid", object_id: "in_fixture" } as any, sdk as any)).rejects.toThrow();
  });
});
