import type { OmiePayoutInput, OmiePayoutApproval, OmiePayoutList, OmiePayoutResult } from "@workspace/api-client-react";
import { getCachedSession } from "@/lib/supabase";

export type { OmiePayoutCase } from "@workspace/api-client-react";
async function request<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const session = await getCachedSession();
  if (!session?.access_token) throw Error("Sessão expirada. Entre novamente.");
  let r: Response;
  try {
    r = await fetch(`/api/admin/finance/omie/payouts${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(180_000)]) : AbortSignal.timeout(180_000),
    });
  } catch {
    throw Error("Resultado não confirmado. Atualize o estado antes de reenviar; a conciliação pode ter sido salva. Nenhum depósito é criado por esta tela.");
  }
  const value = await r.json().catch(() => null);
  if (!r.ok || !value) throw Error(`${value?.error ?? "Conciliação indisponível."} ${value?.code ?? ""}`);
  return value as T;
}
export const listPayouts = (signal?: AbortSignal) => request<OmiePayoutList>("",undefined,signal);
export const previewPayout = (input: OmiePayoutInput, signal?: AbortSignal) => request<OmiePayoutResult>("",input,signal);
export const reconcilePayout = (id: string, input: OmiePayoutApproval, signal?: AbortSignal) =>
  request<OmiePayoutResult>(`/${encodeURIComponent(id)}/reconcile`,input,signal);
