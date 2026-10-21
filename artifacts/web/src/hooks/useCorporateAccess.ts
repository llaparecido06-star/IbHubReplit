import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { fetchMyCorporateAccess } from "@/services/corporateContracts";
import { getCorporateSnapshot, refreshCorporateWith, resetCorporateStore, subscribeCorporate } from "@/services/corporateAccessStore";

const FRESH_MS = 60_000;
const refreshFor = (uid: string) => refreshCorporateWith(uid, () => fetchMyCorporateAccess());

/** Mounted once in the authenticated shell; clears on logout or user switch. */
export function useCorporateAccessSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (getCorporateSnapshot().userId !== userId) resetCorporateStore(userId);
    if (!userId) return;
    void refreshFor(userId);
    const onFocus = () => void refreshFor(userId);
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => void refreshFor(userId), FRESH_MS);
    return () => { window.removeEventListener("focus", onFocus); window.clearInterval(timer); };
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
