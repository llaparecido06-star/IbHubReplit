import { createHash } from "node:crypto";
import { canonicalJson } from "./omieBatchModel.js";
import { NEW_STRIPE_ACCOUNT_ID } from "./stripeAccounts.js";

export interface PayoutComponent {
  id: string; sourceId: string | null; type: string; currency: string;
  grossCents: number; feeCents: number; netCents: number; linked: boolean;
}
export interface BankTransfer {
  groupId: number; debitId: number; creditId: number; bankAccountId: number;
  statementId: string; date: string;
}
export interface PayoutSnapshot {
  merchantId: string; companyFingerprint: string; clearingAccountId: number;
  bankAccountId: number; bankLabel: string; destinationId: string | null;
  payoutId: string; payoutStatus: string; arrivalDate: string; currency: string;
  amountCents: number; grossCents: number; feeCents: number; adjustmentCents: number;
  virtualNetCents: number; bankCreditCents: number | null;
  components: PayoutComponent[]; transfer: BankTransfer | null; reasons: string[];
}
export interface PayoutCase {
  id: string; merchant_id: string; company_fingerprint: string; payout_id: string;
  requested_by: string; approved_by: string | null; approved_at: string | null;
  created_at: string; updated_at: string; expires_at: string;
  status: "draft" | "review" | "reconciled"; fingerprint: string; snapshot: PayoutSnapshot;
  history: { actor: string; action: string; at: string; code?: string; note?: string }[];
}
export const payoutFingerprint = (s: PayoutSnapshot) => createHash("sha256").update(canonicalJson(s)).digest("hex");
export const payoutReference = (id: string) => "OP" + createHash("sha256").update(`${NEW_STRIPE_ACCOUNT_ID}:${id}`).digest("hex").slice(0, 18);
export type CashEntry = {
  nCodLanc: number; nCodAgrup?: number; cCodIntLanc?: string;
  cabecalho?: { nCodCC?: number; dDtLanc?: string; nValorLanc?: number };
  transferencia?: { nCodCCDestino?: number }; detalhes?: { cObs?: string };
  diversos?: { cOrigem?: string; cNatureza?: string; cIdentLanc?: string; dDtConc?: string };
};
const id = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const money = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : NaN;
const calendar = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{2}\/\d{2}\/\d{4}$/.test(v)) return false;
  const [d, m, y] = v.split("/").map(Number), date = new Date(Date.UTC(y!, m! - 1, d!));
  return date.getUTCFullYear() === y && date.getUTCMonth() + 1 === m && date.getUTCDate() === d;
};
/** Link a complete, statement-conciliated transfer only. Never infer a deposit from a sale net.
 * A lone OFXR credit is deliberately NOT converted into another bank credit. */
export function matchPayoutTransfer(s: PayoutSnapshot, cash: CashEntry[]): BankTransfer | null {
  const token = new RegExp(`(^|[^a-zA-Z0-9_])${s.payoutId}($|[^a-zA-Z0-9_])`);
  const refs = cash.filter(e => e.cCodIntLanc === payoutReference(s.payoutId) || token.test(e.detalhes?.cObs ?? ""));
  const groups = [...new Set(refs.map(e => e.nCodAgrup).filter(id))];
  if (groups.length !== 1) { s.reasons.push(groups.length ? "ambiguous_transfer" : "bank_transfer_not_proven"); return null; }
  const pair = cash.filter(e => e.nCodAgrup === groups[0]);
  const debits = pair.filter(e => e.diversos?.cOrigem === "TRAP");
  const credits = pair.filter(e => e.diversos?.cOrigem === "TRAR");
  if (pair.length !== 2 || debits.length !== 1 || credits.length !== 1) {
    s.reasons.push("partial_or_duplicate_transfer"); return null;
  }
  const d = debits[0]!, c = credits[0]!;
  if (!id(d.nCodLanc) || !id(c.nCodLanc) || d.nCodLanc === c.nCodLanc
    || d.cabecalho?.nCodCC !== s.clearingAccountId || c.cabecalho?.nCodCC !== s.bankAccountId
    || d.transferencia?.nCodCCDestino !== s.bankAccountId
    || d.diversos?.cNatureza !== "P" || c.diversos?.cNatureza !== "R"
    || Math.abs(money(d.cabecalho?.nValorLanc)) !== s.amountCents
    || money(c.cabecalho?.nValorLanc) !== s.amountCents
    || !calendar(d.cabecalho?.dDtLanc) || !calendar(c.cabecalho?.dDtLanc)
    || !calendar(c.diversos?.dDtConc) || !c.diversos?.cIdentLanc?.trim()) {
    s.reasons.push("bank_evidence_conflict"); return null;
  }
  s.bankCreditCents = money(c.cabecalho?.nValorLanc);
  return { groupId: groups[0]!, debitId: d.nCodLanc, creditId: c.nCodLanc,
    bankAccountId: s.bankAccountId, statementId: c.diversos.cIdentLanc, date: c.cabecalho!.dDtLanc! };
}
export function assessPayout(s: PayoutSnapshot) {
  if (s.merchantId !== NEW_STRIPE_ACCOUNT_ID) s.reasons.push("wrong_stripe_account");
  if (s.payoutStatus !== "paid") s.reasons.push("payout_not_paid");
  if (s.currency !== "brl" || !Number.isSafeInteger(s.amountCents) || s.amountCents <= 0)
    s.reasons.push("payout_amount_or_currency_invalid");
  if (!s.destinationId) s.reasons.push("destination_not_proven");
  if (!s.components.length) s.reasons.push("empty_payout");
  if (new Set(s.components.map(c => c.id)).size !== s.components.length) s.reasons.push("duplicate_balance_transaction");
  const sources = s.components.filter(c => c.type === "charge").map(c => c.sourceId);
  if (new Set(sources).size !== sources.length) s.reasons.push("duplicate_charge");
  s.grossCents = 0; s.feeCents = 0; s.adjustmentCents = 0; s.virtualNetCents = 0;
  for (const c of s.components) {
    if (![c.grossCents, c.feeCents, c.netCents].every(Number.isSafeInteger)
      || c.grossCents - c.feeCents !== c.netCents || c.currency !== s.currency)
      s.reasons.push("component_amount_or_currency_invalid");
    s.virtualNetCents += c.netCents;
    s.feeCents += c.feeCents;
    if (c.type === "charge") {
      s.grossCents += c.grossCents;
      if (!c.linked) s.reasons.push("financial_link_not_proven");
    } else {
      s.adjustmentCents += c.grossCents;
      // Refunds, reversals, reserves and payout fees need explicit accounting review,
      // not another revenue/fee write or an invented zero adjustment.
      s.reasons.push("adjustment_requires_review");
    }
  }
  if (![s.grossCents,s.feeCents,s.adjustmentCents,s.virtualNetCents].every(Number.isSafeInteger))
    s.reasons.push("totals_overflow");
  if (s.virtualNetCents !== s.amountCents) s.reasons.push("payout_composition_mismatch");
  if (!s.transfer || s.bankCreditCents !== s.amountCents) s.reasons.push("bank_credit_not_proven");
  s.reasons = [...new Set(s.reasons)].sort();
  return s;
}
