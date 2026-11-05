import { assessPayout, matchPayoutTransfer, payoutReference, type CashEntry, type PayoutSnapshot } from "../lib/omiePayoutModel.js";
import { NEW_STRIPE_ACCOUNT_ID } from "../lib/stripeAccounts.js";

export function payoutFixture(): PayoutSnapshot {
  return { merchantId: NEW_STRIPE_ACCOUNT_ID, companyFingerprint: "f".repeat(64), clearingAccountId: 991,
    bankAccountId: 992, bankLabel: "Banco fictício", destinationId: "ba_fixture", payoutId: "po_fixture",
    payoutStatus: "paid", arrivalDate: "2026-11-05", currency: "brl", amountCents: 19400,
    grossCents: 0, feeCents: 0, adjustmentCents: 0, virtualNetCents: 0, bankCreditCents: null,
    components: ["A","B"].map(n => ({ id: `txn_fixture${n}`, sourceId: `ch_fixture${n}`, type: "charge",
      currency: "brl", grossCents: 10000, feeCents: 300, netCents: 9700, linked: true })),
    transfer: null, reasons: [] };
}
export function cashFixture(): CashEntry[] {
  return [{ nCodLanc: 71, nCodAgrup: 70, cCodIntLanc: payoutReference("po_fixture"),
    cabecalho: { nCodCC: 991, dDtLanc: "05/11/2026", nValorLanc: 194 },
    transferencia: { nCodCCDestino: 992 }, detalhes: { cObs: "Repasse po_fixture" },
    diversos: { cOrigem: "TRAP", cNatureza: "P" } },
  { nCodLanc: 72, nCodAgrup: 70, cabecalho: { nCodCC: 992, dDtLanc: "05/11/2026", nValorLanc: 194 },
    diversos: { cOrigem: "TRAR", cNatureza: "R", cIdentLanc: "OFXFixtureUnique", dDtConc: "05/11/2026" } }];
}
export function readyPayout() {
  const s = payoutFixture(); s.transfer = matchPayoutTransfer(s,cashFixture()); return assessPayout(s);
}
