import { createHash } from "node:crypto";
import { z } from "zod";
import { NEW_STRIPE_ACCOUNT_ID } from "./stripeAccounts.js";
import { OMIE_CONFIGURATION } from "./omieFinanceConfig.js";
import type { OmiePaymentRow, OmiePreviewResult } from "./omiePreviewTypes.js";

export const OMIE_BATCH_JOB = "omieApprovedHistoricalBatch";
export const BATCH_FRESH_MS = 30 * 60_000;
export const selectionSchema = z.object({
  payment_id: z.string().regex(/^ch_[a-zA-Z0-9]+$/),
  action: z.enum(["create", "link"]),
  omie_title_id: z.number().int().positive().safe().optional(),
  review_note: z.string().trim().max(1000),
  country_reviewed: z.boolean(),
  fiscal_pending_accepted: z.boolean(),
}).strict();
export const createBatchSchema = z.object({
  request_id: z.string().uuid(), preview_id: z.string().uuid(),
  items: z.array(selectionSchema).min(1).max(25),
}).strict();
export type BatchSelection = z.infer<typeof selectionSchema>;
export interface BatchCheckpoint {
  titleAttempted?: boolean; titleId?: number; receiptAttempted?: boolean;
  receiptId?: number; feeAttempted?: boolean; feeId?: number; done?: boolean; errorCode?: string;
}
export interface BatchItem {
  payment: OmiePaymentRow; action: "create" | "link"; omieTitleId: number | null;
  reviewNote: string; countryReviewed: boolean; fiscalPendingAccepted: boolean; checkpoint: BatchCheckpoint;
}
export interface BatchPlan {
  version: 1; context: NonNullable<OmiePreviewResult["financialContext"]>;
  configuration: typeof OMIE_CONFIGURATION; items: BatchItem[];
}
export interface BatchRecord {
  origin?: "historical" | "automatic"; automation_epoch?: string | null;
  id: string; requested_by: string; request_id: string; preview_id: string;
  status: "draft" | "approved" | "processing" | "review" | "completed";
  created_at: string; expires_at: string; approved_by: string | null; approved_at: string | null;
  fingerprint: string; plan: BatchPlan; events: { actor: string; action: string; at: string; code?: string }[];
  lease_owner?: string | null; lease_until?: string | null;
}
export class BatchError extends Error {
  constructor(public code: string, public status = 409) { super(code); }
}
export const batchDto = (b: BatchRecord) => ({
  id: b.id, status: b.status, createdAt: b.created_at, expiresAt: b.expires_at,
  createdBy: b.requested_by, approvedBy: b.approved_by, approvedAt: b.approved_at,
  fingerprint: b.fingerprint, items: b.plan.items, events: b.events,
});
export const canonicalJson = (v: unknown) => JSON.stringify(v, (_key, value) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
export const fingerprintPlan = (p: BatchPlan) => createHash("sha256").update(canonicalJson(p)).digest("hex");
const acknowledged = new Set(["pending_fiscal_document", "historical_fiscal_snapshot_missing",
  "country_requires_review", "no_verified_financial_link", "possible_manual_entry"]);
export function assertPreviewUsable(p: OmiePreviewResult, now = Date.now()) {
  const age = now - Date.parse(p.asOf);
  if (!p.complete || p.unavailable.length || !Number.isFinite(age) || age < -60_000 || age > BATCH_FRESH_MS)
    throw new BatchError("fresh_preview_required");
  if (p.financialContext?.merchantId !== NEW_STRIPE_ACCOUNT_ID
    || !/^[a-f0-9]{64}$/.test(p.financialContext.companyFingerprint)
    || !Number.isSafeInteger(p.financialContext.clearingAccountId) || p.financialContext.clearingAccountId <= 0
    || !p.sources.stripeNew?.identityVerified
    || !["operator_confirmed", "provider_verified"].includes(p.sources.stripeNew.fiscalBinding)
    || !p.sources.omie?.feeCategoryVerified || !p.sources.omie.clearingAccountVerified || !p.sources.omie.revenueCategoryVerified)
    throw new BatchError("financial_configuration_requires_review");
}
export function buildBatchPlan(p: OmiePreviewResult, selected: BatchSelection[], now = Date.now()): BatchPlan {
  assertPreviewUsable(p, now);
  if (!selected.length || selected.length > 25 || new Set(selected.map(s => s.payment_id)).size !== selected.length)
    throw new BatchError("duplicate_or_invalid_selection", 400);
  const items = selected.map(s => {
    const matches = p.rows.filter(r => r.paymentId === s.payment_id);
    const row = matches.length === 1 ? matches[0] : undefined;
    if (!row || row.clientMatch.status !== "matched" || !Number.isSafeInteger(row.omieClientId) || row.omieClientId! <= 0
      || !Array.isArray(row.manualCandidates)
      || row.financialMatch.status === "existing" && !row.existingOmieTitleId
      || row.financialMatch.status === "excluded" || row.blockers.some(b => !acknowledged.has(b)))
      throw new BatchError("payment_requires_review");
    if (row.currency !== "brl" || row.settlementCurrency !== "brl"
      || !Number.isSafeInteger(row.amountCents) || row.amountCents <= 0
      || !Number.isSafeInteger(row.feeCents) || row.feeCents! < 0
      || !Number.isSafeInteger(row.netCents) || row.netCents! < 0
      || row.amountCents - row.feeCents! !== row.netCents)
      throw new BatchError("amounts_require_review");
    if (row.country !== "BR" && (!s.country_reviewed || s.review_note.length < 20))
      throw new BatchError("country_review_required");
    if (row.document.status !== "historical" && !s.fiscal_pending_accepted)
      throw new BatchError("fiscal_acknowledgement_required");
    const candidates = row.manualCandidates ?? [];
    if (candidates.some(c => !Number.isSafeInteger(c.id) || c.id <= 0)) throw new BatchError("manual_entry_invalid");
    if (candidates.length && s.review_note.length < 20) throw new BatchError("manual_reconciliation_required");
    if (s.action === "link" && (!s.omie_title_id
      || ![...candidates.map(c => c.id), row.existingOmieTitleId].includes(s.omie_title_id)))
      throw new BatchError("manual_link_not_in_preview");
    if (s.action === "link" && candidates.some(c => c.id === s.omie_title_id && c.reference
      && c.id !== row.existingOmieTitleId)) throw new BatchError("incompatible_financial_reference");
    if (s.action === "create" && (s.omie_title_id || row.existingOmieTitleId
      || candidates.some(c => c.reference))) throw new BatchError("existing_reference_requires_link");
    return { payment: structuredClone(row), action: s.action, omieTitleId: s.omie_title_id ?? null,
      reviewNote: s.review_note, countryReviewed: s.country_reviewed,
      fiscalPendingAccepted: s.fiscal_pending_accepted, checkpoint: {} };
  });
  return { version: 1, context: p.financialContext!, configuration: OMIE_CONFIGURATION, items };
}
// Check monetary and identity facts, not expected changes caused by our own partially
// completed import (a previously absent title may now have our deterministic reference).
export function paymentFacts(r: OmiePaymentRow) {
  return canonicalJson([r.paymentId, r.customerId, r.profileId, r.invoiceIds.slice().sort(),
    r.purchaseType, r.planCode, r.billingInterval, r.amountCents, r.currency, r.feeCents,
    r.settlementCurrency, r.netCents, r.paidAt, r.country, r.document, r.omieClientId]);
}
export function assertCurrentPlan(plan: BatchPlan, current: OmiePreviewResult) {
  assertPreviewUsable(current);
  if (canonicalJson(plan.context) !== canonicalJson(current.financialContext)
    || canonicalJson(plan.configuration) !== canonicalJson(OMIE_CONFIGURATION)) throw new BatchError("configuration_changed");
  for (const item of plan.items) {
    const rows = current.rows.filter(r => r.paymentId === item.payment.paymentId);
    if (rows.length !== 1 || paymentFacts(rows[0]!) !== paymentFacts(item.payment)
      || rows[0]!.blockers.some(b => !acknowledged.has(b))
      || rows[0]!.clientMatch.status !== "matched") throw new BatchError("payment_changed");
    const oldIds = new Set((item.payment.manualCandidates ?? []).map(c => c.id));
    if ((rows[0]!.manualCandidates ?? []).some(c => !oldIds.has(c.id)
      && c.id !== item.checkpoint.titleId && c.id !== rows[0]!.existingOmieTitleId))
      throw new BatchError("manual_entries_changed");
  }
}
