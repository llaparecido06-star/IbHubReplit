import { getCachedSession } from "@/lib/supabase";
import type { OmiePaymentRow } from "@/services/omieApi";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

export type BatchStatus = "draft" | "approved" | "processing" | "review" | "completed";
export interface BatchCheckpoint {
  titleAttempted?: boolean; titleId?: number; receiptAttempted?: boolean; receiptId?: number;
  feeAttempted?: boolean; feeId?: number; done?: boolean; errorCode?: string;
}
export interface BatchItem {
  payment: OmiePaymentRow; action: "create" | "link"; omieTitleId: number | null;
  reviewNote: string; countryReviewed: boolean; fiscalPendingAccepted: boolean; checkpoint: BatchCheckpoint;
}
export interface BatchEvent { actor: string; action: string; at: string; code?: string }
export interface OmieBatch {
  id: string; status: BatchStatus; createdAt: string; expiresAt: string; createdBy: string;
  approvedBy: string | null; approvedAt: string | null; fingerprint: string; items: BatchItem[]; events: BatchEvent[];
}
export interface BatchItemInput {
  payment_id: string; action: "create" | "link"; omie_title_id?: number; review_note: string;
  country_reviewed: boolean; fiscal_pending_accepted: boolean;
}

/** status 0 = network failure (outcome unknown). */
export class OmieBatchError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string | null = null) {
    super(message); this.name = "OmieBatchError";
  }
  get denied() { return this.status === 401 || this.status === 403; }
  get unavailable() { return this.status === 503; }
  get outcomeUnknown() { return this.status === 0 || this.status >= 500; }
}

function fallback(status: number) {
  if (status === 401) return "Sessão expirada. Entre novamente.";
  if (status === 403) return "Acesso negado aos lotes financeiros.";
  if (status === 503) return "Não foi possível conferir o resultado. Verifique a disponibilidade dos lotes e preserve a mesma solicitação antes de tentar novamente.";
  if (status === 0 || status >= 500) return "Não foi possível confirmar o resultado. Tente novamente com a mesma solicitação.";
  return `Não foi possível concluir a solicitação (${status}).`;
}

async function request<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  const session = await getCachedSession();
  if (!session?.access_token) throw new OmieBatchError(fallback(401), 401);
  const timeout = AbortSignal.timeout(25_000);
  const combined = signal && "any" in AbortSignal
    ? (AbortSignal as unknown as { any(s: AbortSignal[]): AbortSignal }).any([signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/admin/finance/omie/batches${path}`, {
      ...init, signal: combined,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, ...(init.headers ?? {}) },
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new OmieBatchError(fallback(0), 0);
  }
  const body = await res.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!res.ok || !body) {
    const msg = [401, 403, 503].includes(res.status) || res.status >= 500 ? fallback(res.status) : (body?.error ?? fallback(res.status));
    throw new OmieBatchError(msg, res.status, body?.code ?? null);
  }
  return body;
}

export const listOmieBatches = (signal?: AbortSignal) => request<{ batches: OmieBatch[] }>("", {}, signal);
export const fetchOmieBatch = (id: string, signal?: AbortSignal) =>
  request<{ batch: OmieBatch }>(`/${encodeURIComponent(id)}`, {}, signal);
export const createOmieBatch = (body: { request_id: string; preview_id: string; items: BatchItemInput[] }, signal?: AbortSignal) =>
  request<{ batch: OmieBatch }>("", { method: "POST", body: JSON.stringify(body) }, signal);
export const approveOmieBatch = (id: string, fingerprint: string, signal?: AbortSignal) =>
  request<{ batch: OmieBatch }>(`/${encodeURIComponent(id)}/approve`, { method: "POST", body: JSON.stringify({ fingerprint, confirm: "IMPORTAR LOTE" }) }, signal);
export const recoverOmieBatch = (id: string, requestId: string, signal?: AbortSignal) =>
  request<{ batch: OmieBatch }>(`/${encodeURIComponent(id)}/recover`, { method: "POST", body: JSON.stringify({ request_id: requestId, confirm: "RECUPERAR LOTE" }) }, signal);
