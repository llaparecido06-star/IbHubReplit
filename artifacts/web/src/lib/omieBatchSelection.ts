/* Pure selection/validation logic for historical Omie batches. No runtime imports (tested via node). */
import type { OmiePaymentRow, OmiePreview } from "../services/omieApi";

export const MAX_ITEMS = 25;
export const PREVIEW_MAX_AGE_MS = 30 * 60 * 1000;
export const MIN_NOTE = 20;
export const ACKABLE = new Set([
  "no_verified_financial_link", "possible_manual_entry", "pending_fiscal_document",
  "historical_fiscal_snapshot_missing", "country_requires_review",
]);

export interface ManualCandidate { id: number; amountCents: number; status: string; date: string | null; reference: string | null }
export type BatchRow = OmiePaymentRow & {
  omieClientId?: number | null; manualCandidates?: ManualCandidate[]; existingOmieTitleId?: number | null;
};
export interface Draft {
  action: "create" | "link" | null; omieTitleId: number | null; note: string;
  countryReviewed: boolean; fiscalPendingAccepted: boolean;
}
export const emptyDraft = (): Draft => ({ action: null, omieTitleId: null, note: "", countryReviewed: false, fiscalPendingAccepted: false });

/** Returns reason codes why the preview cannot seed a draft; empty = usable. */
export function previewProblems(p: OmiePreview | null | undefined, now: number): string[] {
  if (!p || p.status !== "ready" || !p.result) return ["preview_not_ready"];
  const r = p.result; const out: string[] = [];
  if (!r.complete) out.push("preview_incomplete");
  const age = now - new Date(r.asOf).getTime();
  if (!(age >= 0 && age <= PREVIEW_MAX_AGE_MS)) out.push("preview_too_old");
  const fb = r.sources.stripeNew?.fiscalBinding;
  if (fb !== "operator_confirmed" && fb !== "provider_verified") out.push("fiscal_binding_unverified");
  const o = r.sources.omie;
  if (!o?.clearingAccountVerified) out.push("clearing_unverified");
  if (!o?.feeCategoryVerified) out.push("fee_category_unverified");
  if (!o?.revenueCategoryVerified) out.push("revenue_category_unverified");
  if (r.rows.some((row) => !("manualCandidates" in row))) out.push("preview_legacy_format");
  return out;
}

export const hardBlockers = (row: BatchRow) => row.blockers.filter((b) => !ACKABLE.has(b));
export const needsCountryAck = (row: BatchRow) => row.country !== "BR";
export const needsFiscalAck = (row: BatchRow) => row.document.status !== "historical";
export const candidates = (row: BatchRow) => row.manualCandidates ?? [];
/** Candidates carrying another reference may only be linked when they are this payment's own existing title. */
export const allowedLinkIds = (row: BatchRow) => {
  const ids = candidates(row)
    .filter((c) => !(c.reference && c.reference.trim()) || c.id === row.existingOmieTitleId)
    .map((c) => c.id);
  if (row.existingOmieTitleId && row.existingOmieTitleId > 0) ids.push(row.existingOmieTitleId);
  return Array.from(new Set(ids.filter((i) => Number.isInteger(i) && i > 0)));
};

/** Why a row can't be selected at all. Empty = selectable. */
export function rowLocks(row: BatchRow): string[] {
  const out = [...hardBlockers(row)];
  if (row.manualCandidates === undefined) out.push("candidates_unknown");
  if (row.financialMatch.status === "excluded") out.push("excluded");
  if (row.clientMatch.status !== "matched" || !(typeof row.omieClientId === "number" && row.omieClientId > 0)) out.push("client_not_linked");
  if (row.financialMatch.status === "existing" && !(typeof row.existingOmieTitleId === "number" && row.existingOmieTitleId > 0)) out.push("existing_without_title");
  return out;
}

/** Validation errors for a selected row's draft. Empty = valid. */
export function draftErrors(row: BatchRow, d: Draft): string[] {
  const out: string[] = [];
  const note = d.note.trim();
  if (!d.action) out.push("action_required");
  if (d.action === "create" && row.financialMatch.status === "existing") out.push("existing_must_link");
  if (d.action === "link" && row.financialMatch.status === "existing" && d.omieTitleId !== row.existingOmieTitleId) out.push("link_title_invalid");
  if (d.action === "link" && (d.omieTitleId == null || !allowedLinkIds(row).includes(d.omieTitleId))) out.push("link_title_invalid");
  if (d.action === "create" && candidates(row).length > 0 && note.length < MIN_NOTE) out.push("note_required_candidates");
  if (needsCountryAck(row)) {
    if (!d.countryReviewed) out.push("country_ack_required");
    if (note.length < MIN_NOTE) out.push("note_required_country");
  }
  if (needsFiscalAck(row) && !d.fiscalPendingAccepted) out.push("fiscal_ack_required");
  return out;
}

export function totals(rows: BatchRow[]) {
  const t: Record<string, { gross: number; fee: number; net: number; feeKnown: boolean }> = {};
  for (const r of rows) {
    const k = r.currency.toLowerCase();
    t[k] ??= { gross: 0, fee: 0, net: 0, feeKnown: true };
    t[k].gross += r.amountCents;
    if (r.feeCents == null || r.netCents == null) t[k].feeKnown = false;
    else { t[k].fee += r.feeCents; t[k].net += r.netCents; }
  }
  return t;
}

export function toInput(row: BatchRow, d: Draft) {
  return {
    payment_id: row.paymentId, action: d.action as "create" | "link",
    ...(d.action === "link" && d.omieTitleId != null ? { omie_title_id: d.omieTitleId } : {}),
    review_note: d.note.trim(), country_reviewed: d.countryReviewed, fiscal_pending_accepted: d.fiscalPendingAccepted,
  };
}
