import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { API_URL, guardedFetch, getSessionSafe } from '@/services/api/_shared';
import {
  GuestApiError, getGuestSnapshot, guestErrorKey, invalidateGuestRequests, refreshGuestStatusWith,
  resetGuestStore, subscribeInheritedGuest, uuidv4,
  type GuestAction, type GuestMutation, type GuestStatus,
} from '@/services/individualGuestTypes';

export const GUEST_CHANGED_EVENT = 'ibhub:guest-changed';
const FRESH_MS = 60_000;

async function call<T>(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  const { data } = await getSessionSafe();
  if (!data.session?.access_token) throw new GuestApiError(401);
  let res: Response;
  try {
    res = await guardedFetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        'Cache-Control': 'no-store',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(init.key ? { 'Idempotency-Key': init.key } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    }, 12_000);
  } catch { throw new GuestApiError(0); }
  if (!res.ok) {
    let code: string | undefined;
    try { code = ((await res.json()) as { code?: string }).code; } catch { /* generic */ }
    throw new GuestApiError(res.status, code);
  }
  return await res.json() as T;
}

export const mutateGuest = (action: GuestAction, id: string, key: string, version: number, username?: string) =>
  call<GuestMutation>(`/individual-guest/${encodeURIComponent(id)}/${action}`, {
    method: 'POST', key,
    body: action === 'invite' ? { expected_version: version, guest_username: username ?? '' } : { expected_version: version },
  });

const refreshFor = (userId: string) => refreshGuestStatusWith(userId, () => call<GuestStatus>('/individual-guest/status'));

/** Mounted once in the authenticated tabs shell: the only poller, scoped to the session user. */
export function useGuestStatusSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (getGuestSnapshot().userId !== userId) resetGuestStore(userId);
    if (!userId) return;
    void refreshFor(userId);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') void refreshFor(userId); });
    const timer = setInterval(() => void refreshFor(userId), FRESH_MS);
    return () => { sub.remove(); clearInterval(timer); };
  }, [userId]);
}

export function useIndividualGuest() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const snap = useSyncExternalStore(subscribeInheritedGuest, getGuestSnapshot, getGuestSnapshot);
  const scoped = snap.userId === userId;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: string; error: boolean; retry?: boolean } | null>(null);
  const pending = useRef<{ sig: string; key: string } | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    pending.current = null; setMessage(null);
    if (!userId) return;
    if (getGuestSnapshot().userId !== userId) resetGuestStore(userId);
    void refreshFor(userId);
  }, [userId]);
  useFocusEffect(useCallback(() => { if (userId) void refreshFor(userId); }, [userId]));

  const refresh = useCallback(async () => { if (userId) await refreshFor(userId); }, [userId]);

  const run = useCallback(async (action: GuestAction, id: string, version: number, username?: string) => {
    if (lock.current || !userId) return;
    lock.current = true; setBusy(true); setMessage(null);
    const sig = `${action}:${id}:${version}:${username ?? ''}`;
    if (pending.current?.sig !== sig) pending.current = { sig, key: uuidv4() };
    invalidateGuestRequests();
    try {
      await mutateGuest(action, id, pending.current.key, version, username);
      pending.current = null;
      setMessage({ key: action === 'invite' ? 'done_invite' : 'done', error: false });
      await refreshFor(userId);
      DeviceEventEmitter.emit(GUEST_CHANGED_EVENT);
    } catch (e) {
      const k = guestErrorKey(e);
      const retryable = k === 'unavailable';
      if (!retryable) pending.current = null;
      setMessage({ key: k, error: true, retry: retryable });
      if (k === 'conflict' || k === 'not_found') await refreshFor(userId);
    } finally { lock.current = false; setBusy(false); }
  }, [userId]);

  return {
    status: scoped ? snap.status : null,
    loading: !scoped || snap.loading,
    unavailable: scoped && snap.unavailable,
    busy, message, refresh, run, hasPending: !!pending.current,
  };
}
