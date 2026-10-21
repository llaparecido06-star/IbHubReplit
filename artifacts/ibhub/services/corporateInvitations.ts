import { API_URL } from "@/constants/backendConfig";
import { guardedFetch, getSessionSafe } from "@/services/api/_shared";
import { uuidv4 } from "@/services/individualGuestTypes";

export interface ReceivedInvitation {
  id: string; version: number; company_name: string; plan_name: string; seat_number: number; expires_at: string; contract_state?: "draft" | "active";
}
export interface InvitationMutation { id: string; version: number; state: "draft" | "active"; replayed: boolean; invitation_id: string }
export class InviteApiError extends Error {
  constructor(public readonly status: number) { super(`Corporate invitation request failed (${status})`); }
}
export const newInviteKey = uuidv4;

async function call<T>(path: string, init?: { body?: unknown; key?: string }): Promise<T> {
  const { data } = await getSessionSafe();
  const token = data.session?.access_token;
  if (!token) throw new InviteApiError(401);
  const res = await guardedFetch(`${API_URL}${path}`, {
    method: init?.body === undefined ? "GET" : "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(init?.key ? { "Idempotency-Key": init.key } : {}),
    },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new InviteApiError(res.status);
  return (await res.json()) as T;
}
export const listMyInvitations = () => call<ReceivedInvitation[]>("/corporate-invitations");
export const acceptInvitation = (id: string, version: number, key: string) =>
  call<InvitationMutation>(`/corporate-invitations/${encodeURIComponent(id)}/accept`, { body: { expected_version: version }, key });
