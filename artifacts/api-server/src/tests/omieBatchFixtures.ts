import { OMIE_CONFIGURATION } from "../lib/omieFinanceConfig.js";
import { NEW_STRIPE_ACCOUNT_ID } from "../lib/stripeAccounts.js";
import { buildBatchPlan, type BatchSelection, type BatchRecord } from "../lib/omieBatchModel.js";
import type { OmiePreviewResult } from "../lib/omiePreviewTypes.js";
export const ACTOR = "10000000-0000-4000-8000-000000000001";
export const OTHER = "10000000-0000-4000-8000-000000000002";
export const ID = "20000000-0000-4000-8000-000000000001";
export const REQUEST = "30000000-0000-4000-8000-000000000001";
export const PREVIEW = "40000000-0000-4000-8000-000000000001";
export function previewFixture(): OmiePreviewResult {
  return {
    version: 1, asOf: new Date().toISOString(), complete: true, readOnly: true,
    automaticSyncEnabled: false, configuration: OMIE_CONFIGURATION,
    financialContext: { merchantId: NEW_STRIPE_ACCOUNT_ID, companyFingerprint: "f".repeat(64), clearingAccountId: 991 },
    sources: {
      omie: { available: true, companyName: "Empresa Fictícia", clientCount: 1, receivableCount: 0,
        receivableStatuses: {}, receivablesWithIntegrationReference: 0, clearingAccountCandidates: [],
        revenueCategoryVerified: true, feeCategoryVerified: true, clearingAccountVerified: true },
      stripeNew: { available: true, identityVerified: true, companyNameMatchesOmie: true, taxIdComparison: "not_available",
        fiscalBinding: "operator_confirmed", capturedPayments: 1, grossByCurrency: { brl: 10000 },
        feesByCurrency: { brl: 300 }, netByCurrency: { brl: 9700 }, payoutVerified: false },
    },
    rows: [{ paymentId: "ch_fixtureA", customerId: "cus_fixtureA", invoiceIds: ["in_fixtureA"],
      profileId: ACTOR, purchaseType: "subscription", planCode: "basico", billingInterval: "month",
      customerName: "Cliente Fictício", profileName: "Perfil Fictício", emailMasked: "f***@example.invalid",
      amountCents: 10000, currency: "brl", feeCents: 300, settlementCurrency: "brl", netCents: 9700,
      paidAt: "2026-10-28T15:00:00.000Z", document: { status: "missing", maskedValue: null }, country: "BR",
      clientMatch: { status: "matched", reason: "integration_reference", candidateCount: 1 },
      financialMatch: { status: "review", reason: "no_verified_financial_link", candidateCount: 0 },
      omieClientId: 900, existingOmieTitleId: null, manualCandidates: [],
      blockers: ["no_verified_financial_link", "pending_fiscal_document"] }],
    summary: { payments: 1, customers: 1, existingFinancialLinks: 0, reviewPayments: 1, missingDocuments: 1,
      manualCountryReview: 0, uniqueProfileLinks: 1 }, warnings: ["import_not_authorized"], unavailable: [],
  };
}
export const selection = (): BatchSelection => ({ payment_id: "ch_fixtureA", action: "create",
  review_note: "", country_reviewed: false, fiscal_pending_accepted: true });
export function batchFixture(): BatchRecord {
  return { id: ID, requested_by: ACTOR, request_id: REQUEST, preview_id: PREVIEW, status: "approved",
    created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 1800000).toISOString(),
    approved_by: ACTOR, approved_at: new Date().toISOString(), fingerprint: "a".repeat(64),
    plan: buildBatchPlan(previewFixture(), [selection()]), events: [] };
}
