import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { fetchGuestStatus, mutateGuest } from "@/services/individualGuest";
import {
  getGuestSnapshot, guestErrorKey, invalidateGuestRequests, refreshGuestStatusWith,
  resetGuestStore, subscribeInheritedGuest, uuidv4, type GuestAction,
} from "@/services/individualGuestTypes";

export const GUEST_CHANGED_EVENT = "ibhub:guest-changed";
const FRESH_MS = 60_000;

const refreshFor = (userId: string) => refreshGuestStatusWith(userId, fetchGuestStatus);

function useSnapshot() {
  return useSyncExternalStore(subscribeInheritedGuest, getGuestSnapshot, getGuestSnapshot);
}

/** Mounted once in the authenticated shell: the only poller, scoped to the session user. */
export function useGuestStatusSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (getGuestSnapshot().userId !== userId) resetGuestStore(userId);
    if (!userId) return;
    void refreshFor(userId);
    const onFocus = () => void refreshFor(userId);
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => void refreshFor(userId), FRESH_MS);
    return () => { window.removeEventListener("focus", onFocus); window.clearInterval(timer); };
  }, [userId]);
}

export function useIndividualGuest() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const snap = useSnapshot();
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

  const refresh = useCallback(async () => { if (userId) await refreshFor(userId); }, [userId]);

  const run = useCallback(async (action: GuestAction, id: string, version: number, username?: string) => {
    if (lock.current || !userId) return;
    lock.current = true; setBusy(true); setMessage(null);
    const sig = `${action}:${id}:${version}:${username ?? ""}`;
    if (pending.current?.sig !== sig) pending.current = { sig, key: uuidv4() };
    invalidateGuestRequests();
    try {
      await mutateGuest(action, id, pending.current.key, version, username);
      pending.current = null;
      setMessage({ key: action === "invite" ? "done_invite" : "done", error: false });
      await refreshFor(userId);
      window.dispatchEvent(new Event(GUEST_CHANGED_EVENT));
    } catch (e) {
      const k = guestErrorKey(e);
      const retryable = k === "unavailable";
      if (!retryable) pending.current = null;
      setMessage({ key: k, error: true, retry: retryable });
      if (k === "conflict" || k === "not_found") await refreshFor(userId);
    } finally { lock.current = false; setBusy(false); }
  }, [userId]);

  return {
    status: scoped ? snap.status : null,
    loading: !scoped || snap.loading,
    unavailable: scoped && snap.unavailable,
    busy, message, refresh, run, hasPending: !!pending.current,
  };
}
