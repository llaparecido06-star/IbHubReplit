import { BatchError, buildBatchPlan, type BatchPlan } from "./omieBatchModel.js";
import type { OmiePreviewResult } from "./omiePreviewTypes.js";
export const OMIE_AUTO_JOB = "omieNewSaleFinance";
export interface AutoControl {
  mode: "off" | "active" | "paused"; cutoff: string | null; epoch: string | null;
  activated_by: string | null; context: BatchPlan["context"] | null; preview_id: string | null;
  history: { actor: string; action: string; at: string }[];
  webhook?: { endpointId: string; urlFingerprint: string; host: string } | null;
}
export interface AutoCase {
  id: string; provider_event_id: string; event_type: string; event_created: string; object_id: string;
  epoch: string; payment_id: string | null; batch_id: string | null;
  status: "queued" | "held" | "processing" | "retry" | "review" | "completed" | "dead" | "historical";
  code: string | null; history: { actor?: string; action: string; at: string; code?: string }[];
}
export const acceptedAutoEvents = new Set(["invoice.paid", "checkout.session.completed",
  "checkout.session.async_payment_succeeded", "charge.succeeded", "charge.refunded",
  "charge.dispute.created", "charge.dispute.updated"]);
export function assertNewCapturedPayment(
  charge: { id: string; paid: boolean; captured: boolean; status: string; amount: number;
    created: number; amount_refunded: number; disputed: boolean; livemode: boolean }, cutoff: string,
) {
  if (!/^ch_[a-zA-Z0-9]+$/.test(charge.id) || !Number.isSafeInteger(charge.created)
    || !charge.livemode || !Number.isSafeInteger(charge.amount_refunded) || charge.amount_refunded < 0
    || typeof charge.disputed !== "boolean" || !Number.isFinite(Date.parse(cutoff))) throw new BatchError("payment_identity_requires_review");
  if (charge.amount_refunded > 0 || charge.disputed) throw new BatchError("refund_or_dispute_requires_review");
  if (charge.created * 1000 < Date.parse(cutoff)) throw new BatchError("historical_payment");
  if (charge.paid !== true || charge.captured !== true || charge.status !== "succeeded"
    || !Number.isSafeInteger(charge.amount) || charge.amount <= 0)
    throw new BatchError("payment_not_captured");
}
export function automaticPlan(p: OmiePreviewResult, paymentId: string) {
  const row = p.rows.find(r => r.paymentId === paymentId);
  if (p.unavailable.length || !p.complete) throw new BatchError("provider_read_unavailable", 503);
  if (row?.blockers.includes("fees_unavailable")) throw new BatchError("fees_unavailable", 503);
  if (!row || row.document.status !== "historical" || row.country !== "BR" || row.manualCandidates?.length
    || row.existingOmieTitleId || row.blockers.some(b => b !== "no_verified_financial_link")
    || !["subscription", "annual_onetime", "credit_pack"].includes(row.purchaseType))
    throw new BatchError("payment_requires_review");
  return buildBatchPlan(p, [{ payment_id: paymentId, action: "create", review_note: "",
    country_reviewed: false, fiscal_pending_accepted: false }]);
}
export function automaticRetryable(code: string) {
  return ["provider_read_unavailable", "fees_unavailable", "provider_result_not_confirmed", "processing_not_confirmed",
    "fresh_preview_required", "batch_storage_unavailable", "checkpoint_not_confirmed", "batch_busy",
    "title_outcome_unknown", "receipt_outcome_unknown", "fee_outcome_unknown", "payment_already_reserved"].includes(code);
}
export function autoCaseDto(e: AutoCase) {
  return { id: e.id, event_type: e.event_type, event_created: e.event_created,
    payment_id: e.payment_id, batch_id: e.batch_id, status: e.status, code: e.code, history: e.history };
}
