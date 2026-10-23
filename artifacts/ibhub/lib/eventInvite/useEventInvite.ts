import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import {
  KeyValueStore, isCampaignActive, isEligible, brtDateKey, markShown,
  msUntilNextBoundary, readLastShown, acknowledgeVisible,
} from "./core";

const memoryGuard = new Map<string, string>();
const store: KeyValueStore = AsyncStorage;

export function useEventInvite({ userId, ready }: { userId: string; ready: boolean }) {
  const [visible, setVisible] = useState(false);
  const [tick, setTick] = useState(0);
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  const ownerRef = useRef(userId);
  const active = focused && foreground;

  useFocusEffect(useCallback(() => {
    setFocused(true);
    setTick(t => t + 1);
    return () => setFocused(false);
  }, []));

  useEffect(() => {
    const sub = AppState.addEventListener("change", s => {
      setForeground(s === "active");
      if (s === "active") setTick(t => t + 1);
    });
    return () => sub.remove();
  }, []);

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
    void readLastShown(store, memoryGuard, userId).then(last => {
      if (cancelled) return;
      const now = Date.now();
      if (!isEligible(now, last)) return;
      setVisible(true);
    });
    return () => { cancelled = true; };
  }, [userId, ready, active, tick]);

  useEffect(() => {
    if (!visible || !ready || !active || ownerRef.current !== userId) return;
    return acknowledgeVisible(store, memoryGuard, userId);
  }, [visible, ready, active, userId]);

  const dismiss = useCallback(() => {
    // A deliberate close/CTA is also proof of actual presentation, even before 1s.
    if (visible && isCampaignActive(Date.now())) {
      void markShown(store, memoryGuard, userId, brtDateKey(Date.now()));
    }
    setVisible(false);
  }, [visible, userId]);
  return { visible, dismiss };
}
