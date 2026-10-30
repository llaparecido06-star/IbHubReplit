import { getCachedSession } from "@/lib/supabase";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

export type CommsModule = "ai" | "market" | "presentations";

export interface CommsRelease {
  id: string;
  module: CommsModule;
  source_key: string;
  version: string;
  title: string;
  body: string;
  path: string;
  status: "draft" | "approved";
  created_at: string;
  approved_at: string | null;
}

export interface CommsOverview {
  enabled: boolean;
  enrolled: number;
  releases: CommsRelease[];
  deliveries: { queued: number; accepted: number; skipped: number; failed: number };
}

export interface CommsPreview {
  release_id: string;
  version: string;
  audience_count: number;
  expires_at: string;
  preview_id: string;
  example: { subject: string; body: string; path: string };
  cc: true;
}

export interface CommsDraftInput {
  module: CommsModule; source_key: string; version: string; title: string; body: string; path: string;
}

/** status 0 = network failure / outcome unknown. */
export class CustomerCommsError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "CustomerCommsError";
  }
  get setupMissing() { return this.status === 503; }
  get outcomeUnknown() { return this.status === 0 || this.status >= 500 && this.status !== 503; }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = await getCachedSession();
  if (!session?.access_token) throw new CustomerCommsError("Sessão expirada. Entre novamente.", 401);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/admin/customer-comms${path}`, {
      ...init,
      signal: AbortSignal.timeout(20_000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new CustomerCommsError("Falha de comunicação com o servidor.", 0);
  }
  const body = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (!res.ok || !body) {
    const fallback = res.status === 503
      ? "Configuração pendente no servidor (migração ausente)."
      : `Não foi possível concluir a solicitação (${res.status}).`;
    throw new CustomerCommsError(body?.error ?? fallback, res.status);
  }
  return body;
}

export const fetchCommsOverview = () => request<CommsOverview>("/");

export const previewCommsRelease = (id: string) =>
  request<CommsPreview>(`/${encodeURIComponent(id)}/preview`);

export const createCommsDraft = (input: CommsDraftInput) =>
  request<{ release: CommsRelease }>("/", { method: "POST", body: JSON.stringify(input) });

export const approveCommsRelease = (id: string, previewId: string, confirmationCount: number) =>
  request<{ release_id: string; status: "approved"; queued: number }>(`/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: JSON.stringify({ preview_id: previewId, confirmation_count: confirmationCount, confirmed: true }),
  });

export const enableCommsEnrollment = () =>
  request<{ enabled: true }>("/enable", { method: "POST", body: JSON.stringify({ confirmed: true }) });
