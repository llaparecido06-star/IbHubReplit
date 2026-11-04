import { getCachedSession } from "@/lib/supabase";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

/* Mirrors artifacts/api-server/src/lib/omiePreviewTypes.ts (contract only). */
export interface OmieConfiguration {
  version: 1;
  clearingAccount: { mode: "new_stripe_clearing"; name: string; integrationCode: string };
  revenueCategory: { code: string; name: string };
  feeCategory?: { code: string; name: string };
  financialImport?: { history: string; newSales: string };
  missingFiscalDocument: "pending_no_invoice";
  issueInvoices: false; generateCollections: false; automaticSyncEnabled: false;
  foreignOrUnknownCountry: "manual_review";
}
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
      feeCategoryVerified?: boolean;
      clearingAccountVerified?: boolean;
    };
    stripeNew?: {
      available: boolean; identityVerified: boolean; companyNameMatchesOmie: boolean | null;
      taxIdComparison: "not_available" | "matched" | "mismatch";
      fiscalBinding?: "provider_verified" | "operator_confirmed" | "unverified" | "conflict";
      capturedPayments: number; grossByCurrency: Record<string, number>;
      feesByCurrency: Record<string, number>; netByCurrency: Record<string, number>; payoutVerified: false;
    };
    stripeLegacy?: { available: boolean; capturedPayments: number; grossByCurrency: Record<string, number>; excluded: true };
  };
  rows: OmiePaymentRow[];
  summary: {
    payments: number; customers: number; existingFinancialLinks: number; reviewPayments: number;
    missingDocuments: number; manualCountryReview: number; uniqueProfileLinks: number;
  };
  warnings: string[];
  unavailable: { source: string; code: string }[];
}
export type OmiePreviewStatus = "queued" | "running" | "ready" | "failed" | "expired";
export interface OmiePreview {
  id: string; status: OmiePreviewStatus;
  created_at: string; expires_at: string; result: OmiePreviewResult | null; error_code: string | null;
}
export interface OmieOverview {
  mode: "read_only";
  configuration: OmieConfiguration;
  available: { omie: boolean; stripe: boolean };
  previews: OmiePreview[];
}

/** status 0 = network failure / timeout (outcome unknown). */
export class OmieApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "OmieApiError";
  }
  get denied() { return this.status === 401 || this.status === 403; }
  get unavailable() { return this.status === 503; }
  get expired() { return this.status === 410; }
  get outcomeUnknown() { return this.status === 0 || (this.status >= 500 && this.status !== 503); }
}

function fallbackMessage(status: number) {
  if (status === 401) return "Sessão expirada. Entre novamente.";
  if (status === 403) return "Acesso negado a esta prévia financeira.";
  if (status === 410) return "Esta prévia expirou. Gere uma nova leitura.";
  if (status === 503) return "Integração Omie não configurada ou indisponível no servidor.";
  if (status === 502) return "Não foi possível confirmar se a prévia foi enfileirada. Tente novamente com a mesma solicitação.";
  return `Não foi possível concluir a solicitação (${status}).`;
}

async function request<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  const session = await getCachedSession();
  if (!session?.access_token) throw new OmieApiError(fallbackMessage(401), 401);
  const timeout = AbortSignal.timeout(20_000);
  const combined = signal && "any" in AbortSignal
    ? (AbortSignal as unknown as { any(s: AbortSignal[]): AbortSignal }).any([signal, timeout])
    : timeout;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/admin/finance/omie${path}`, {
      ...init,
      signal: combined,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        ...(init.headers ?? {}),
      },
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new OmieApiError("Falha de comunicação com o servidor. O resultado é incerto.", 0);
  }
  const body = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (!res.ok || !body) {
    // Prefer our translated fallbacks for status classes; server text may be technical.
    const msg = [401, 403, 410, 503].includes(res.status) ? fallbackMessage(res.status) : (body?.error ?? fallbackMessage(res.status));
    throw new OmieApiError(msg, res.status);
  }
  return body;
}

export const fetchOmieOverview = (signal?: AbortSignal) => request<OmieOverview>("", {}, signal);

export const startOmiePreview = (requestId: string, signal?: AbortSignal) =>
  request<{ preview: OmiePreview }>("/previews", { method: "POST", body: JSON.stringify({ request_id: requestId }) }, signal);

export const fetchOmiePreview = (id: string, signal?: AbortSignal) =>
  request<{ preview: OmiePreview }>(`/previews/${encodeURIComponent(id)}`, {}, signal);
