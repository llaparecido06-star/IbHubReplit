import { describe, it, expect } from "vitest";
import { automaticPlan, assertNewCapturedPayment, automaticRetryable } from "../lib/omieAutomationModel.js";
import { previewFixture } from "./omieBatchFixtures.js";
const charge = () => ({ id: "ch_fixtureA", paid: true, captured: true, status: "succeeded", amount: 10000,
  created: 200, amount_refunded: 0, disputed: false, livemode: true });
describe("Automatic eligibility fixtures", () => {
  it.each(["subscription", "annual_onetime", "credit_pack"] as const)("keeps %s gross intact, without monthly splitting", purchaseType => {
    const p = previewFixture(); Object.assign(p.rows[0]!, { purchaseType, amountCents: 120000, feeCents: 3000, netCents: 117000,
      billingInterval: purchaseType === "credit_pack" ? null : "year", document: { status: "historical", maskedValue: "••••1234" },
      blockers: ["no_verified_financial_link"] });
    const plan = automaticPlan(p, "ch_fixtureA");
    expect(plan.items[0]!.payment.amountCents).toBe(120000); expect(plan.items).toHaveLength(1);
  });
  it("old payment is excluded even when a new event references it", () => {
    expect(() => assertNewCapturedPayment(charge(), new Date(201000).toISOString())).toThrow("historical_payment");
  });
  it.each(["uncaptured", "refund", "dispute"])("places %s in review", reason => {
    const c = charge(); if (reason === "uncaptured") c.captured = false;
    if (reason === "refund") c.amount_refunded = 1; if (reason === "dispute") c.disputed = true;
    expect(() => assertNewCapturedPayment(c, new Date(100000).toISOString())).toThrow();
  });
  it.each(["document", "country", "customer", "manual", "unknown"])("cannot bypass %s uncertainty with global activation", reason => {
    const p = previewFixture(); p.rows[0]!.document.status = "historical"; p.rows[0]!.blockers = ["no_verified_financial_link"];
    if (reason === "document") p.rows[0]!.document.status = "missing";
    if (reason === "country") p.rows[0]!.country = null;
    if (reason === "customer") p.rows[0]!.omieClientId = null;
    if (reason === "manual") p.rows[0]!.manualCandidates = [{ id: 42, amountCents: 10000, status: "EMABERTO", date: null, reference: null }];
    if (reason === "unknown") p.rows[0]!.purchaseType = "unknown";
    expect(() => automaticPlan(p, "ch_fixtureA")).toThrow("payment_requires_review");
  });
  it("unavailable fee is retryable, never replaced by zero or the gross value", () => {
    const p = previewFixture(); p.rows[0]!.feeCents = null; p.rows[0]!.blockers.push("fees_unavailable");
    expect(() => automaticPlan(p, "ch_fixtureA")).toThrow("fees_unavailable");
    expect(automaticRetryable("fees_unavailable")).toBe(true);
    expect(automaticRetryable("refund_or_dispute_requires_review")).toBe(false);
  });
});
