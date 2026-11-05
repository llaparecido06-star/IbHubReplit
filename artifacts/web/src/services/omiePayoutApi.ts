import type { OmiePayoutInput, OmiePayoutApproval, OmiePayoutList, OmiePayoutResult,
  DiscoverOmiePayoutsParams, OmiePayoutDiscovery } from "@workspace/api-client-react";
import { getCachedSession } from "@/lib/supabase";

export type { OmiePayoutCase, OmiePayoutDiscovery } from "@workspace/api-client-react";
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
    if (!body) throw Error("Consulta indisponível. Tente buscar novamente. Nenhuma conciliação ou movimentação foi criada por esta consulta.");
    throw Error("Resultado não confirmado. Atualize o estado antes de reenviar; a conciliação pode ter sido salva. Nenhum depósito é criado por esta tela.");
  }
  const value = await r.json().catch(() => null);
  if (!r.ok || !value) throw Error(`${value?.error ?? "Conciliação indisponível."} ${value?.code ?? ""}`);
  return value as T;
}
export const listPayouts = (signal?: AbortSignal) => request<OmiePayoutList>("",undefined,signal);
export const discoverPayouts = (input: DiscoverOmiePayoutsParams, signal?: AbortSignal) => {
  const query = new URLSearchParams({ start_date: input.start_date, end_date: input.end_date,
    limit: String(input.limit ?? 25), ...(input.starting_after ? { starting_after: input.starting_after } : {}) });
  return request<OmiePayoutDiscovery>(`/discover?${query}`, undefined, signal);
};
export const previewPayout = (input: OmiePayoutInput, signal?: AbortSignal) => request<OmiePayoutResult>("",input,signal);
export const reconcilePayout = (id: string, input: OmiePayoutApproval, signal?: AbortSignal) =>
  request<OmiePayoutResult>(`/${encodeURIComponent(id)}/reconcile`,input,signal);
