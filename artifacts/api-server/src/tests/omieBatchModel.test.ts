import { describe, it, expect } from "vitest";
import { assertCurrentPlan, buildBatchPlan, fingerprintPlan, BATCH_FRESH_MS } from "../lib/omieBatchModel.js";
import { omiePaymentIntegrationCode } from "../lib/omieReadOnly.mjs";
import { previewFixture, selection } from "./omieBatchFixtures.js";
describe("Historical batch decisions, fixtures only", () => {
  it("separates missing Stripe fiscal evidence from an existing verified Omie client", () => {
    const p = previewFixture(), plan = buildBatchPlan(p, [selection()]);
    expect(plan.items[0]!.payment.document.status).toBe("missing");
    expect(plan.items[0]!.payment.omieClientId).toBe(900);
    expect(plan.configuration.generateCollections).toBe(false);
    expect(plan.configuration.issueInvoices).toBe(false);
    expect(fingerprintPlan(plan)).toHaveLength(64);
    expect(p.rows[0]!.blockers).toContain("pending_fiscal_document");
  });
  it.each(["merchant", "fiscal", "wallet", "fee", "revenue", "partial", "old", "no_context"])("blocks invalid %s preflight", reason => {
    const p = previewFixture();
    if (reason === "merchant") p.financialContext!.merchantId = "acct_legacy";
    if (reason === "fiscal") p.sources.stripeNew!.fiscalBinding = "unverified";
    if (reason === "wallet") p.sources.omie!.clearingAccountVerified = false;
    if (reason === "fee") p.sources.omie!.feeCategoryVerified = false;
    if (reason === "revenue") p.sources.omie!.revenueCategoryVerified = false;
    if (reason === "partial") p.complete = false;
    if (reason === "old") p.asOf = new Date(Date.now() - BATCH_FRESH_MS - 1).toISOString();
    if (reason === "no_context") delete p.financialContext;
    expect(() => buildBatchPlan(p, [selection()])).toThrow();
  });
  it("rejects repeated selection, fabricated payment, over-limit and client not linked", () => {
    const p = previewFixture();
    expect(() => buildBatchPlan(p, [selection(), selection()])).toThrow("duplicate_or_invalid_selection");
    expect(() => buildBatchPlan(p, [{ ...selection(), payment_id: "ch_other" }])).toThrow();
    p.rows[0]!.omieClientId = null;
    expect(() => buildBatchPlan(p, [selection()])).toThrow("payment_requires_review");
  });
  it.each(["null", "foreign"])("requires explicit country review for %s", country => {
    const p = previewFixture(); p.rows[0]!.country = country === "null" ? null : "AR";
    expect(() => buildBatchPlan(p, [selection()])).toThrow("country_review_required");
    expect(buildBatchPlan(p, [{ ...selection(), country_reviewed: true, review_note: "País e vínculo fiscal revisados pelo responsável." }]).items).toHaveLength(1);
  });
  it("requires fiscal acknowledgement without inventing a document", () => {
    expect(() => buildBatchPlan(previewFixture(), [{ ...selection(), fiscal_pending_accepted: false }]))
      .toThrow("fiscal_acknowledgement_required");
  });
  it("manual entries require explanation and explicit create or proven candidate link", () => {
    const p = previewFixture();
    p.rows[0]!.manualCandidates = [{ id: 12, amountCents: 10000, status: "RECEBIDO", date: "28/10/2026", reference: null }];
    expect(() => buildBatchPlan(p, [selection()])).toThrow("manual_reconciliation_required");
    const s = { ...selection(), review_note: "Revisei o lançamento e comprovante do pagamento." };
    expect(buildBatchPlan(p, [{ ...s, action: "link", omie_title_id: 12 }]).items[0]!.omieTitleId).toBe(12);
    expect(() => buildBatchPlan(p, [{ ...s, action: "link", omie_title_id: 99 }])).toThrow("manual_link_not_in_preview");
    p.rows[0]!.manualCandidates[0]!.reference = "ch_other";
    expect(() => buildBatchPlan(p, [{ ...s, action: "link", omie_title_id: 12 }])).toThrow("incompatible_financial_reference");
    expect(() => buildBatchPlan(p, [s])).toThrow("existing_reference_requires_link");
  });
  it("cannot waive technical blockers or settle mismatched financial amounts", () => {
    const p = previewFixture();
    p.rows[0]!.blockers.push("refund_or_dispute");
    expect(() => buildBatchPlan(p, [selection()])).toThrow();
    p.rows[0]!.blockers.pop(); p.rows[0]!.netCents = 9600;
    expect(() => buildBatchPlan(p, [selection()])).toThrow("amounts_require_review");
  });
  it("fresh execution detects changed facts/configuration and newly seen manual entries", () => {
    const p = previewFixture(), plan = buildBatchPlan(p, [selection()]);
    assertCurrentPlan(plan, p);
    p.rows[0]!.feeCents = 400;
    expect(() => assertCurrentPlan(plan, p)).toThrow("payment_changed");
    p.rows[0]!.feeCents = 300;
    p.rows[0]!.manualCandidates!.push({ id: 9, amountCents: 10000, status: "EMABERTO", date: null, reference: null });
    expect(() => assertCurrentPlan(plan, p)).toThrow("manual_entries_changed");
  });
  it("JSONB object key reordering does not invalidate an approved plan or its fingerprint", () => {
    const p = previewFixture(), plan = buildBatchPlan(p, [selection()]);
    const shuffled = JSON.parse(JSON.stringify(plan, (_k, v) => v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).reverse()) : v));
    expect(fingerprintPlan(shuffled)).toBe(fingerprintPlan(plan));
    expect(() => assertCurrentPlan(shuffled, p)).not.toThrow();
  });
  it("references are stable, alphanumeric, account scoped and within provider limits", () => {
    const refs = (["title", "receipt", "fee"] as const).map(kind => omiePaymentIntegrationCode("ch_fixtureA", kind));
    expect(new Set(refs).size).toBe(3);
    for (const ref of refs) expect(ref).toMatch(/^[A-Z0-9]{20}$/);
    expect(omiePaymentIntegrationCode("ch_fixtureA")).toBe(refs[0]);
    expect(() => omiePaymentIntegrationCode("acct_old")).toThrow();
  });
});
