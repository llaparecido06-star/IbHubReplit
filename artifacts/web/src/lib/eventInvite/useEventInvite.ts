import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyValueStore, isCampaignActive, isEligible, brtDateKey, markShown,
  msUntilNextBoundary, readLastShown,
} from "./core";

const memoryGuard = new Map<string, string>();

const webStore: KeyValueStore | null = {
  async getItem(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  async setItem(k, v) { try { window.localStorage.setItem(k, v); } catch { /* memory guard covers */ } },
};

const docActive = () => typeof document === "undefined" || document.visibilityState === "visible";

export function useEventInvite({ userId, ready }: { userId: string; ready: boolean }) {
  const [visible, setVisible] = useState(false);
  const [tick, setTick] = useState(0);
  const [active, setActive] = useState(docActive);
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  const ownerRef = useRef(userId);

  useEffect(() => {
    const bump = () => { setActive(docActive()); setTick(t => t + 1); };
    document.addEventListener("visibilitychange", bump);
    window.addEventListener("focus", bump);
    return () => {
      document.removeEventListener("visibilitychange", bump);
      window.removeEventListener("focus", bump);
    };
  }, []);

  // Midnight (BRT) and campaign end: recheck, and clear a popup left open past expiry.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!isCampaignActive(Date.now())) setVisible(false);
      setTick(t => t + 1);
    }, msUntilNextBoundary(Date.now()) + 100);
    return () => clearTimeout(timer);
  }, [tick]);

  useEffect(() => {
    if (ownerRef.current !== userId) {
      ownerRef.current = userId;
      visibleRef.current = false;
      setVisible(false);
    }
    if (!userId || !ready || !active || !isCampaignActive(Date.now())) {
      setVisible(false);
      return;
    }
    if (visibleRef.current) return;
    let cancelled = false;
    void readLastShown(webStore, memoryGuard, userId).then(last => {
      if (cancelled) return;
      const now = Date.now();
      if (!isEligible(now, last)) return;
      void markShown(webStore, memoryGuard, userId, brtDateKey(now));
      setVisible(true);
    });
    return () => { cancelled = true; };
  }, [userId, ready, active, tick]);

  const dismiss = useCallback(() => setVisible(false), []);
  return { visible, dismiss };
}
