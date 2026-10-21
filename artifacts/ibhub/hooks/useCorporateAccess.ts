import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { API_URL, guardedFetch, getSessionSafe } from '@/services/api/_shared';
import {
  getCorporateSnapshot, refreshCorporateWith, resetCorporateStore, subscribeCorporate, type CorporateMembership,
} from '@/services/corporateAccessStore';

const FRESH_MS = 60_000;

async function fetchAccess(): Promise<{ membership: CorporateMembership | null }> {
  const { data } = await getSessionSafe();
  if (!data.session?.access_token) throw Object.assign(new Error('401'), { status: 401 });
  let res: Response;
  try {
    res = await guardedFetch(`${API_URL}/corporate-access`, {
      headers: { Authorization: `Bearer ${data.session.access_token}`, 'Cache-Control': 'no-store' },
    }, 12_000);
  } catch { throw Object.assign(new Error('network'), { status: 0 }); }
  if (!res.ok) throw Object.assign(new Error(String(res.status)), { status: res.status });
  return await res.json();
}
const refreshFor = (uid: string) => refreshCorporateWith(uid, fetchAccess);

/** Mounted once in the authenticated tabs shell; clears on logout or user switch. */
export function useCorporateAccessSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (getCorporateSnapshot().userId !== userId) resetCorporateStore(userId);
    if (!userId) return;
    void refreshFor(userId);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') void refreshFor(userId); });
    const timer = setInterval(() => void refreshFor(userId), FRESH_MS);
    return () => { sub.remove(); clearInterval(timer); };
  }, [userId]);
}

export function useCorporateAccess() {
  const { user } = useAuth();
  const snap = useSyncExternalStore(subscribeCorporate, getCorporateSnapshot, getCorporateSnapshot);
  const uid = user?.id ?? null;
  const scoped = snap.userId === uid;
  // Own initial fetch: the panel may mount outside the shell (cold deep link) before any sync hook runs.
  useEffect(() => {
    if (!uid) return;
    if (getCorporateSnapshot().userId !== uid) resetCorporateStore(uid);
    const s = getCorporateSnapshot();
    if (s.at === 0 || Date.now() - s.at > FRESH_MS) void refreshFor(uid);
  }, [uid]);
  const refresh = useCallback(async () => { if (user?.id) await refreshFor(user.id); }, [user?.id]);
  return { membership: scoped ? snap.membership : null, loading: !scoped || snap.loading, unavailable: scoped && snap.unavailable, refresh };
}
