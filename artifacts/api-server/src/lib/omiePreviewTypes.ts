export const OMIE_CONFIGURATION = {
  version: 1,
  clearingAccount: { mode: "new_stripe_clearing", name: "Stripe — ibhub", integrationCode: "ibhub_stripe_new" },
  revenueCategory: { code: "1.01.02", name: "Clientes - Serviços Prestados" },
  missingFiscalDocument: "pending_no_invoice",
  issueInvoices: false, generateCollections: false, automaticSyncEnabled: false,
  foreignOrUnknownCountry: "manual_review",
} as const;
export type OmieConfiguration = typeof OMIE_CONFIGURATION;
export interface OmiePaymentRow {
  paymentId: string; customerId: string | null; invoiceIds: string[]; profileId: string | null;
  purchaseType: "subscription" | "annual_onetime" | "credit_pack" | "unknown";
  planCode: string | null; billingInterval: "month" | "year" | null;
  customerName: string | null; profileName: string | null; emailMasked: string | null;
  amountCents: number; currency: string; feeCents: number | null;
  settlementCurrency: string | null; netCents: number | null; paidAt: string;
  document: { status: "historical" | "current_only" | "missing"; maskedValue: string | null };
  country: string | null;
  clientMatch: { status: "matched" | "review" | "unmatched"; reason: string; candidateCount: number };
  financialMatch: { status: "existing" | "review" | "excluded"; reason: string; candidateCount: number };
  blockers: string[];
}
export interface OmiePreviewResult {
  version: 1; asOf: string; complete: boolean; readOnly: true; automaticSyncEnabled: false;
  configuration: OmieConfiguration;
  sources: {
    omie?: {
      available: boolean; companyName: string; clientCount: number; receivableCount: number;
      receivableStatuses: Record<string, number>; receivablesWithIntegrationReference: number;
      clearingAccountCandidates: { id: number; description: string; active: boolean; integrationMatch: boolean }[];
      revenueCategoryVerified: boolean;
    };
    stripeNew?: {
      available: boolean; identityVerified: boolean; companyNameMatchesOmie: boolean | null;
      taxIdComparison: "not_available" | "matched" | "mismatch";
      capturedPayments: number; grossByCurrency: Record<string, number>;
      feesByCurrency: Record<string, number>; netByCurrency: Record<string, number>; payoutVerified: false;
    };
    stripeLegacy?: {
      available: boolean; capturedPayments: number; grossByCurrency: Record<string, number>; excluded: true;
    };
  };
  rows: OmiePaymentRow[];
  summary: {
    payments: number; customers: number; existingFinancialLinks: number; reviewPayments: number;
    missingDocuments: number; manualCountryReview: number; uniqueProfileLinks: number;
  };
  warnings: string[];
  unavailable: { source: string; code: string }[];
}
export interface OmiePreview {
  id: string; status: "queued" | "running" | "ready" | "failed" | "expired";
  created_at: string; expires_at: string; result: OmiePreviewResult | null; error_code: string | null;
}
