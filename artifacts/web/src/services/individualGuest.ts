import { getCachedSession } from "@/lib/supabase";
import { GuestApiError, type GuestAction, type GuestMutation, type GuestStatus } from "./individualGuestTypes";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
const TIMEOUT_MS = 12_000;

async function call<T>(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  const session = await Promise.race([
    getCachedSession(),
    new Promise<null>(r => setTimeout(() => r(null), 8_000)),
  ]);
  if (!session?.access_token) throw new GuestApiError(401);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? "GET",
      cache: "no-store",
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.key ? { "Idempotency-Key": init.key } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (!res.ok) {
      let code: string | undefined;
      try { code = ((await res.json()) as { code?: string }).code; } catch { /* generic */ }
      throw new GuestApiError(res.status, code);
    }
    return await res.json() as T;
  } finally { clearTimeout(timer); }
}

export const fetchGuestStatus = () => call<GuestStatus>("/individual-guest/status");

export function mutateGuest(action: GuestAction, id: string, key: string, expectedVersion: number, guestUsername?: string) {
  const body = action === "invite"
    ? { expected_version: expectedVersion, guest_username: guestUsername ?? "" }
    : { expected_version: expectedVersion };
  return call<GuestMutation>(`/individual-guest/${encodeURIComponent(id)}/${action}`, { method: "POST", body, key });
}

export const fetchGuestProgram = () => call<{ enabled: boolean; opened_at: string | null }>("/admin/individual-guest/program");
export const setGuestProgram = (enabled: boolean, key: string) =>
  call<{ enabled: boolean; opened_at: string | null; replayed: boolean }>("/admin/individual-guest/program", { method: "POST", body: { enabled }, key });
export const authorizeGuestOwner = (
  b: { owner_user_id: string; eligibility_source: "new_individual" | "courtesy_explicit"; source_reference: string }, key: string,
) => call<GuestMutation>("/admin/individual-guest/authorize", { method: "POST", body: b, key });
