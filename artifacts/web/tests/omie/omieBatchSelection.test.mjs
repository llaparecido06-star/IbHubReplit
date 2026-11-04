// Fixture-only tests. Run: node --experimental-strip-types --test tests/omie/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { rowLocks, draftErrors, totals, previewProblems, emptyDraft } from "../../src/lib/omieBatchSelection.ts";

const row = (o = {}) => ({
  paymentId: "pi_fixture", customerId: null, invoiceIds: [], profileId: null, purchaseType: "subscription",
  planCode: null, billingInterval: null, customerName: "Fixture", profileName: null, emailMasked: null,
  amountCents: 18790, currency: "brl", feeCents: 812, settlementCurrency: "brl", netCents: 17978,
  paidAt: "2024-03-02T10:00:00Z", document: { status: "historical", maskedValue: null }, country: "BR",
  clientMatch: { status: "matched", reason: "matched", candidateCount: 1 },
  financialMatch: { status: "review", reason: "no_verified_financial_link", candidateCount: 0 },
  blockers: ["no_verified_financial_link"], omieClientId: 41, manualCandidates: [], existingOmieTitleId: null, ...o,
});

test("hard blocker locks row", () => {
  assert.deepEqual(rowLocks(row({ blockers: ["fees_unavailable"] })), ["fees_unavailable"]);
  assert.deepEqual(rowLocks(row()), []);
});
test("client without omie id locks row", () => {
  assert.ok(rowLocks(row({ omieClientId: null })).includes("client_not_linked"));
});
test("explicit action required", () => {
  assert.ok(draftErrors(row(), emptyDraft()).includes("action_required"));
  assert.deepEqual(draftErrors(row(), { ...emptyDraft(), action: "create" }), []);
});
test("candidates require note; link only to supplied ids", () => {
  const r = row({ manualCandidates: [{ id: 77, amountCents: 18790, status: "aberto", date: null, reference: null }] });
  assert.ok(draftErrors(r, { ...emptyDraft(), action: "create", note: "curta" }).includes("note_required_candidates"));
  assert.ok(draftErrors(r, { ...emptyDraft(), action: "link", omieTitleId: 99 }).includes("link_title_invalid"));
  assert.deepEqual(draftErrors(r, { ...emptyDraft(), action: "link", omieTitleId: 77 }), []);
});
test("foreign country and missing doc need acks", () => {
  const e = draftErrors(row({ country: "PT", document: { status: "missing", maskedValue: null } }), { ...emptyDraft(), action: "create" });
  assert.ok(e.includes("country_ack_required") && e.includes("note_required_country") && e.includes("fiscal_ack_required"));
});
test("totals per currency", () => {
  const t = totals([row(), row({ amountCents: 10, feeCents: 1, netCents: 9 })]);
  assert.deepEqual(t.brl, { gross: 18800, fee: 813, net: 17987, feeKnown: true });
});
test("legacy cached preview rejected", () => {
  const now = Date.parse("2024-03-02T10:10:00Z");
  const p = { id: "x", status: "ready", created_at: "", expires_at: "", error_code: null, result: {
    asOf: "2024-03-02T10:00:00Z", complete: true, rows: [{ paymentId: "a" }],
    sources: { stripeNew: { fiscalBinding: "operator_confirmed" }, omie: { clearingAccountVerified: true, feeCategoryVerified: true, revenueCategoryVerified: true } } } };
  assert.deepEqual(previewProblems(p, now), ["preview_legacy_format"]);
  assert.ok(previewProblems(p, now + 40 * 60000).includes("preview_too_old"));
});

const cand = (id, reference) => ({ id, amountCents: 18790, status: "aberto", date: null, reference });
test("referenced candidate not linkable unless it is the existing title", () => {
  const r = row({ manualCandidates: [cand(5, "pi_other"), cand(6, null)] });
  assert.ok(draftErrors(r, { ...emptyDraft(), action: "link", omieTitleId: 5 }).includes("link_title_invalid"));
  assert.deepEqual(draftErrors(r, { ...emptyDraft(), action: "link", omieTitleId: 6 }), []);
  const own = row({ manualCandidates: [cand(5, "pi_fixture")], existingOmieTitleId: 5 });
  assert.deepEqual(draftErrors(own, { ...emptyDraft(), action: "link", omieTitleId: 5 }), []);
});
test("existing match without id and undefined candidates lock row", () => {
  assert.ok(rowLocks(row({ financialMatch: { status: "existing", reason: "matched", candidateCount: 1 }, manualCandidates: [cand(6, null)] })).includes("existing_without_title"));
  assert.ok(rowLocks(row({ manualCandidates: undefined })).includes("candidates_unknown"));
  const ex = row({ financialMatch: { status: "existing", reason: "matched", candidateCount: 1 }, existingOmieTitleId: 9, manualCandidates: [cand(6, null)] });
  assert.ok(draftErrors(ex, { ...emptyDraft(), action: "link", omieTitleId: 6 }).includes("link_title_invalid"));
});
