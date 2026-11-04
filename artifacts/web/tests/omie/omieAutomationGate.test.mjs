// Fixture-only tests. Run: node --experimental-strip-types --test tests/omie/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { gateProblems, previewFreshness, canManageAutomation, canReadAutomation, recoverEligible, shouldPoll, cutoffMessage, buildConfigureBody, allowedActions, pinnedContext, codeText } from "../../src/lib/omieAutomationGate.ts";

const NOW = Date.parse("2025-03-10T12:00:00Z");
const ready = (min = 5, complete = true) => ({ id: "p1", status: "ready", result: { complete, asOf: new Date(NOW - min * 60000).toISOString() } });
const mgr = { is_super_admin: false, permissions: ["finance.read", "finance.manage"] };

test("permissions are raw", () => {
  assert.equal(canManageAutomation({ is_super_admin: false, permissions: ["finance.manage"] }), false);
  assert.equal(canManageAutomation(mgr), true);
  assert.equal(canManageAutomation({ is_super_admin: true, permissions: [] }), true);
  assert.equal(canReadAutomation({ is_super_admin: false, permissions: ["finance.read"] }), true);
});
test("freshness", () => {
  assert.equal(previewFreshness(null, NOW), "preview_missing");
  assert.equal(previewFreshness(ready(5), NOW), null);
  assert.equal(previewFreshness(ready(31), NOW), "preview_stale");
  assert.equal(previewFreshness(ready(5, false), NOW), "preview_incomplete");
  assert.equal(previewFreshness({ id: "p", status: "running", result: null }, NOW), "preview_not_ready");
});
test("activate gate", () => {
  const base = { action: "activate", mode: "off", access: mgr, preview: ready(), flowReviewed: true, phrase: "ATIVAR NOVAS VENDAS", now: NOW };
  assert.deepEqual(gateProblems(base), []);
  assert.ok(gateProblems({ ...base, phrase: "ativar novas vendas" }).includes("phrase_mismatch"));
  assert.ok(gateProblems({ ...base, flowReviewed: false }).includes("flow_not_reviewed"));
  assert.ok(gateProblems({ ...base, mode: "active" }).includes("mode_invalid"));
  assert.ok(gateProblems({ ...base, access: { is_super_admin: false, permissions: ["finance.read"] } }).includes("not_authorized"));
});
test("pause needs no preview", () => {
  assert.deepEqual(gateProblems({ action: "pause", mode: "active", access: mgr, preview: null, flowReviewed: false, phrase: "PAUSAR AUTOMACAO", now: NOW }), []);
  assert.deepEqual(buildConfigureBody("u", "pause", "p"), { request_id: "u", action: "pause", confirm: "PAUSAR AUTOMACAO" });
  assert.deepEqual(allowedActions("paused"), ["resume"]);
});
test("eligibility, polling, cutoff", () => {
  assert.equal(recoverEligible("active", "dead"), true);
  assert.equal(recoverEligible("paused", "dead"), false);
  assert.equal(recoverEligible("active", "historical"), false);
  assert.equal(shouldPoll([{ status: "held" }]), false);
  assert.equal(shouldPoll([{ status: "retry" }]), true);
  assert.match(cutoffMessage("off", null), /primeira ativação/);
  assert.match(cutoffMessage("paused", "2025-03-01T00:00:00Z"), /preservado/);
});

test("recover statuses and excluded codes", () => {
  for (const st of ["held", "retry", "review", "dead"]) assert.equal(recoverEligible("active", st), true);
  for (const st of ["queued", "processing", "completed", "historical"]) assert.equal(recoverEligible("active", st), false);
  assert.equal(recoverEligible("active", "held", "historical_payment"), false);
  assert.equal(recoverEligible("active", "review", "reserved_by_historical_batch"), false);
  assert.equal(recoverEligible("off", "held"), false);
});
test("pinned context exact keys", () => {
  assert.deepEqual(pinnedContext({ merchantId: "acct_1", companyFingerprint: "fp", clearingAccountId: 42, rawdoc: "x" }),
    { merchantId: "acct_1", companyFingerprint: "fp", clearingAccountId: "42" });
  assert.deepEqual(pinnedContext({ merchant: "a", fingerprint: "b" }), { merchantId: null, companyFingerprint: null, clearingAccountId: null });
  assert.equal(pinnedContext(null), null);
});
test("real backend codes mapped", () => {
  for (const c of ["fresh_preview_required","final_review_required","invalid_confirmation","automation_inactive","automation_state_changed","configuration_changed","original_approver_required","batch_busy","access_revoked","event_not_found","payment_requires_review","fees_unavailable","refund_or_dispute_requires_review","historical_payment","reserved_by_historical_batch","provider_read_unavailable","title_outcome_unknown","receipt_outcome_unknown","fee_outcome_unknown"])
    assert.ok(codeText(c), c);
  assert.equal(codeText("nope"), null);
});
