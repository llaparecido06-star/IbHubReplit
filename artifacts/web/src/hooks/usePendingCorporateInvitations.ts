import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMyCorporateInvitations, type ReceivedInvitation } from "@/services/corporateContracts";
import { validPendingInvitations } from "@/lib/pendingCorporateInvitations";

const POLL_MS = 45_000;

/** Pending corporate invitations for the signed-in user. Keyed on session user id. */
export function usePendingCorporateInvitations(userId: string | null | undefined, enabled = true) {
  const [items, setItems] = useState<ReceivedInvitation[]>([]);
  const [error, setError] = useState(false);
  const [owner, setOwner] = useState(userId);
  const ctrl = useRef<AbortController | null>(null);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    ctrl.current?.abort();
    if (!userId || !enabled) { setItems([]); setError(false); return; }
    const c = new AbortController();
    ctrl.current = c;
    const mine = ++seq.current;
    try {
      const data = await fetchMyCorporateInvitations(c.signal);
      if (c.signal.aborted || mine !== seq.current) return;
      setOwner(userId);
      setItems(validPendingInvitations(data));
      setError(false);
    } catch {
      if (c.signal.aborted || mine !== seq.current) return;
      setOwner(userId);
      setItems([]);
      setError(true);
    }
  }, [userId, enabled]);

  useEffect(() => {
    setItems([]); setError(false);
    void refresh();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, POLL_MS);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      seq.current++;
      ctrl.current?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Drop an invitation locally the moment it expires.
  useEffect(() => {
    if (!items.length) return;
    const next = Math.min(...items.map(i => Date.parse(i.expires_at))) - Date.now();
    const t = setTimeout(() => setItems(cur => validPendingInvitations(cur)), Math.min(Math.max(next, 0) + 50, 2_147_000_000));
    return () => clearTimeout(t);
  }, [items]);

  // Never render another session's previous result, even before effect cleanup runs.
  return { items: enabled && owner === userId ? items : [], error: enabled && owner === userId && error, refresh };
}
