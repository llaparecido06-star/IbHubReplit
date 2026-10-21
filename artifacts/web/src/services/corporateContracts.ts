import { getCachedSession } from "@/lib/supabase";
import { uuidv4 } from "@/services/individualGuestTypes";
import type {
  CorporateBeneficiaryRoster, CorporateCatalogPlan, CorporateContractSummary, CorporateContractSummaryPage,
  CorporateInvitationCommand, CorporateInvitationMutation, CorporateCreditMovementList, CorporateBeneficiaryRemoval, CorporateReceivedInvitation,
} from "@workspace/api-client-react";

export { uuidv4 as corporateRequestId };
export type CorporatePlanId = "basico" | "professional" | "empresa" | "executivo";
export interface CorporateTerms {
  company_name: string;
  financial_contact_name: string;
  financial_contact_email: string;
  plan_id: CorporatePlanId;
  seat_count: number;
  unit_price_cents: number;
  discount_bps: number;
  billing_interval: "month" | "year";
  starts_at: string;
  ends_at: string;
  commercial_terms: string;
}
export type CorporateSummary = CorporateContractSummary;
export type CorporateCatalog = CorporateCatalogPlan[];
export interface CorporateDetail {
  contract: { id: string; state: "draft" | "active" | "suspended" | "ended"; current_version: number; created_by: string; created_at: string; updated_at: string };
  revision: {
    contract_id: string; version: number; terms: CorporateTerms;
    plan_snapshot: {
      id: CorporatePlanId; name: string; features: string[];
      ai_search_credits: number; reveal_credits: number; delivery_strategy: string;
    };
    gross_cents: number; total_cents: number; created_by: string; created_at: string;
  };
  seats: { contract_id: string; seat_number: number; assigned_user_id: string | null; updated_at: string }[];
  wallets: { id: string; contract_id: string; seat_number: number; credit_kind: "ai" | "reveal"; quota: number; remaining: number; cycle_start: string | null; expires_at: string | null }[];
  history: { id: string; entity_id: string; actor_id: string; action: string; occurred_at: string; version: number }[];
  history_limit: number;
}
export interface CorporateMutation { id: string; version: number; state: "draft" | "active" | "suspended" | "ended"; replayed: boolean }
export class CorporateApiError extends Error {
  constructor(public readonly status: number) { super(`Corporate request failed (${status})`); }
}
export const API_ROOT = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
const BASE = `${API_ROOT}/admin/corporate-foundation`;

export async function corporateCall<T>(path: string, init: { body?: unknown; key?: string; signal?: AbortSignal; base?: string } = {}): Promise<T> {
  let sessionTimer: ReturnType<typeof setTimeout> | undefined;
  const session = await Promise.race([
    getCachedSession(),
    new Promise<null>(resolve => { sessionTimer = setTimeout(() => resolve(null), 8_000); }),
  ]).finally(() => clearTimeout(sessionTimer));
  if (!session?.access_token) throw new CorporateApiError(401);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  init.signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 15_000);
  try {
    const response = await fetch(`${init.base ?? BASE}${path}`, {
      method: init.body === undefined ? "GET" : "POST", cache: "no-store",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.key ? { "Idempotency-Key": init.key } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    if (!response.ok) throw new CorporateApiError(response.status);
    return await response.json() as T;
  } finally {
    clearTimeout(timer); init.signal?.removeEventListener("abort", abort);
  }
}

export const fetchCorporateContracts = (before?: string, signal?: AbortSignal) =>
  corporateCall<CorporateContractSummaryPage>(
    `/contract-summaries${before ? `?before=${encodeURIComponent(before)}` : ""}`, { signal });
export const fetchCorporateCatalog = (signal?: AbortSignal) => corporateCall<CorporateCatalog>("/catalog", { signal });
export const fetchCorporateContract = (id: string, signal?: AbortSignal) =>
  corporateCall<CorporateDetail>(`/contracts/${encodeURIComponent(id)}`, { signal });
export const createCorporateContract = (terms: CorporateTerms, key: string) =>
  corporateCall<CorporateMutation>("/contracts", { body: terms, key });
export const reviseCorporateContract = (id: string, expectedVersion: number, terms: CorporateTerms, key: string) =>
  corporateCall<CorporateMutation>(`/contracts/${encodeURIComponent(id)}/revise`, {
    body: { expected_version: expectedVersion, terms }, key,
  });

export type BeneficiaryRoster = CorporateBeneficiaryRoster;
export type InvitationResult = CorporateInvitationMutation;
export type ReceivedInvitation = CorporateReceivedInvitation;
export const fetchCorporateBeneficiaries = (id: string, signal?: AbortSignal) =>
  corporateCall<BeneficiaryRoster>(`/contracts/${encodeURIComponent(id)}/beneficiaries`, { signal });
export const manageCorporateInvitationCall = (
  id: string, action: "invite" | "resend" | "cancel" | "replace", body: CorporateInvitationCommand, key: string,
) => corporateCall<InvitationResult>(`/contracts/${encodeURIComponent(id)}/invitations/${action}`, { body, key });
export const fetchMyCorporateInvitations = (signal?: AbortSignal) =>
  corporateCall<ReceivedInvitation[]>("/corporate-invitations", { signal, base: API_ROOT });
export const acceptMyCorporateInvitation = (id: string, expectedVersion: number, key: string) =>
  corporateCall<InvitationResult>(`/corporate-invitations/${encodeURIComponent(id)}/accept`, {
    body: { expected_version: expectedVersion }, key, base: API_ROOT,
  });
export const activateCorporateContract = (id: string, expectedVersion: number, key: string) =>
  corporateCall<CorporateMutation>(`/contracts/${encodeURIComponent(id)}/activate`, { body: { expected_version: expectedVersion }, key });

export type { CorporateMembership as CorporateAccessMembership } from "@/services/corporateAccessStore";
export const fetchMyCorporateAccess = (signal?: AbortSignal) =>
  corporateCall<{ membership: import("@/services/corporateAccessStore").CorporateMembership | null }>("/corporate-access", { signal, base: API_ROOT });

export type CreditMovementList = CorporateCreditMovementList;
export type BeneficiaryRemoval = CorporateBeneficiaryRemoval;
export const removeCorporateBeneficiaryCall = (id: string, seat: number, expectedVersion: number, key: string) =>
  corporateCall<BeneficiaryRemoval>(`/contracts/${encodeURIComponent(id)}/beneficiaries/${seat}/remove`, { body: { expected_version: expectedVersion }, key });
export const fetchCorporateCreditMovements = (id: string, signal?: AbortSignal) =>
  corporateCall<CreditMovementList>(`/contracts/${encodeURIComponent(id)}/credit-movements`, { signal });

import type { CorporateCommercialState, CorporateCommercialInput, CorporateCommercialPreview, CorporateCommercialResult } from "@workspace/api-client-react";
export type CommercialState = CorporateCommercialState;
export type CommercialInput = CorporateCommercialInput;
export type CommercialPreview = CorporateCommercialPreview;
export type CommercialResult = CorporateCommercialResult;
export const fetchCorporateCommercial = (id: string, signal?: AbortSignal) =>
  corporateCall<CommercialState>(`/contracts/${encodeURIComponent(id)}/commercial`, { signal });
export const previewCorporateCommercial = (id: string, body: CommercialInput, signal?: AbortSignal) =>
  corporateCall<CommercialPreview>(`/contracts/${encodeURIComponent(id)}/commercial/preview`, { body, signal });
export const confirmCorporateCommercial = (id: string, body: unknown, key: string) =>
  corporateCall<CommercialResult>(`/contracts/${encodeURIComponent(id)}/commercial/confirm`, { body, key });
export const cancelCorporateCommercial = (id: string, body: unknown, key: string) =>
  corporateCall<CommercialResult>(`/contracts/${encodeURIComponent(id)}/commercial/cancel`, { body, key });

import type { CorporateLifecycleInput, CorporateLifecyclePreview, CorporateLifecycleResult, CorporateLifecycleState } from "@workspace/api-client-react";
export type LifecycleInput = CorporateLifecycleInput;
export type LifecyclePreview = CorporateLifecyclePreview;
export type LifecycleResult = CorporateLifecycleResult;
export type LifecycleState = CorporateLifecycleState;
const lc = (id: string) => `/contracts/${encodeURIComponent(id)}/lifecycle`;
export const fetchCorporateLifecycle = (id: string, signal?: AbortSignal) => corporateCall<LifecycleState>(lc(id), { signal });
export const previewCorporateLifecycle = (id: string, body: LifecycleInput, signal?: AbortSignal) => corporateCall<LifecyclePreview>(`${lc(id)}/preview`, { body, signal });
export const confirmCorporateLifecycle = (id: string, body: unknown, key: string) => corporateCall<LifecycleResult>(`${lc(id)}/confirm`, { body, key });
export const cancelCorporateLifecycle = (id: string, body: unknown, key: string) => corporateCall<LifecycleResult>(`${lc(id)}/cancel`, { body, key });
