import { getCachedSession } from "@/lib/supabase";
import { codeText, type AutomationAction, type AutomationMode, type CaseStatus, buildConfigureBody, RECOVER_PHRASE } from "@/lib/omieAutomationGate";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

export interface AutomationEvent { actor?: string; action: string; at: string; code?: string }
export interface AutomationControl {
  mode: AutomationMode; cutoff: string | null; epoch: string | null; activated_by: string | null;
  context: Record<string, unknown> | null; history: Array<{ actor: string; action: string; at: string }>;
}
export interface AutomationCase {
  id: string; event_type: string; event_created: string; payment_id: string | null; batch_id: string | null;
  status: CaseStatus; code: string | null; history: AutomationEvent[];
}

export class OmieAutomationError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string | null = null) {
    super(message); this.name = "OmieAutomationError";
  }
  get denied() { return this.status === 401 || this.status === 403; }
  get outcomeUnknown() { return this.status === 0 || this.status >= 500; }
}

function fallback(status: number) {
  if (status === 401) return "Sessão expirada. Entre novamente.";
  if (status === 403) return "Acesso negado ao controle da automação.";
  if (status === 0 || status >= 500) return "Não foi possível confirmar o resultado. A solicitação pode ter sido aplicada; atualize o estado e, se necessário, tente novamente com a mesma solicitação.";
  return `Não foi possível concluir a solicitação (${status}).`;
}

async function request<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  const session = await getCachedSession();
  if (!session?.access_token) throw new OmieAutomationError(fallback(401), 401);
  const timeout = AbortSignal.timeout(25_000);
  const combined = signal && "any" in AbortSignal
    ? (AbortSignal as unknown as { any(s: AbortSignal[]): AbortSignal }).any([signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/admin/finance/omie/automation${path}`, {
      ...init, signal: combined,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, ...(init.headers ?? {}) },
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new OmieAutomationError(fallback(0), 0);
  }
  const body = await res.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!res.ok || !body) {
    const code = typeof body?.code === "string" ? body.code : null;
    const msg = [401, 403].includes(res.status) || res.status >= 500 ? fallback(res.status)
      : (codeText(code) ?? (typeof body?.error === "string" ? body.error : fallback(res.status)));
    throw new OmieAutomationError(msg, res.status, code);
  }
  return body;
}

export const fetchAutomation = (signal?: AbortSignal) =>
  request<{ control: AutomationControl; cases: AutomationCase[] }>("", {}, signal);
export interface FiscalOrder {
  id: string; payment_id: string; batch_id: string; status: "queued" | "processing" | "review" | "prepared";
  attempted: boolean; order_id: number | null; code: string | null; updated_at: string;
  lease_until: string | null;
  history: AutomationEvent[];
}
export interface FiscalOverview {
  mode: AutomationMode; service: { id: number; lc116: string; municipal: string };
  orders: FiscalOrder[]; automaticEmission: false; generatesReceivable: false; historicalBackfill: false;
}
export const fetchFiscalOrders = (signal?: AbortSignal) => request<FiscalOverview>("/fiscal", {}, signal);
export const recoverFiscalOrder = (id: string, requestId: string, signal?: AbortSignal) =>
  request<{ order: FiscalOrder }>(`/fiscal/${encodeURIComponent(id)}/recover`, {
    method: "POST", body: JSON.stringify({ request_id: requestId, confirm: "RECUPERAR PREPARACAO FISCAL" }),
  }, signal);
export const configureAutomation = (requestId: string, action: AutomationAction, previewId: string | null, signal?: AbortSignal) =>
  request<{ control: AutomationControl }>("/configure", { method: "POST", body: JSON.stringify(buildConfigureBody(requestId, action, previewId)) }, signal);
export const recoverAutomationCase = (id: string, requestId: string, signal?: AbortSignal) =>
  request<{ case: AutomationCase }>(`/cases/${encodeURIComponent(id)}/recover`, { method: "POST", body: JSON.stringify({ request_id: requestId, confirm: RECOVER_PHRASE }) }, signal);
