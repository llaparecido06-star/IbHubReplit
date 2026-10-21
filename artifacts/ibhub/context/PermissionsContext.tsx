import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getCorporateSnapshot, subscribeCorporate, hasCorporateFeature, corporateFeatureList } from "@/services/corporateAccessStore";
import { getGuestSnapshot, getInheritedGuest, hasInheritedFeature, subscribeInheritedGuest } from "@/services/individualGuestTypes";
import { AppState, AppStateStatus } from "react-native";
import { useAuth, supabase } from "@/context/AuthContext";
import { fetchPlanFeatures, fetchModuleGrantFeatures } from "@/services/api";
import { getEntitlementStatus } from "@/utils/entitlement";

interface PermissionsContextValue {
  features: string[];
  hasFeature: (key: string) => boolean;
  planTier: string;
  isLoading: boolean;
}

const PermissionsContext = createContext<PermissionsContextValue>({
  features: [],
  hasFeature: () => true,
  planTier: "gratuito",
  isLoading: true,
});

export function PermissionsProvider({ children }: { children: React.ReactNode }) {
  const { profile, refreshProfile } = useAuth();
  const [features, setFeatures] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [manual, setManual] = useState<{ userId: string; features: string[] } | null>(null);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const id = profile?.id;
    setManual(null);
    if (!id) return;
    const refresh = async () => {
      const current = ++sequence;
      try {
        const granted = await fetchModuleGrantFeatures(id);
        if (active && current === sequence) setManual({ userId: id, features: granted });
      } catch {
        if (active && current === sequence) setManual(null);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 30_000);
    const listener = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [profile?.id]);
  const manualFeatures = manual?.userId === profile?.id ? manual?.features ?? [] : [];
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const loadFeatures = useCallback(async (prof: typeof profile) => {
    setIsLoading(true);
    if (!prof) {
      setFeatures([]);
      setIsLoading(false);
      return;
    }
    const entitle = getEntitlementStatus(prof);
    if (entitle === "courtesy") {
      setFeatures(["__all__"]);
      setIsLoading(false);
      return;
    }
    if (entitle === "past_due") {
      setFeatures([]);
      setIsLoading(false);
      return;
    }
    try {
      const planId = prof.plan ?? "gratuito";
      const feats = await fetchPlanFeatures(planId);
      setFeatures(feats);
    } catch {
      setFeatures([]);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadFeatures(profile);
  }, [profile?.plan, profile?.stripe_subscription_status, profile?.courtesy_until]);

  useEffect(() => {
    if (!profile?.id) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const planId = profile.plan ?? "gratuito";

    const channel = supabase
      .channel(`permissions:${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${profile.id}`,
        },
        (payload) => {
          const updated = payload.new as {
            plan?: string;
            stripe_subscription_status?: string;
            courtesy_until?: string | null;
          };
          const merged = { ...profile, ...updated };
          loadFeatures(merged as typeof profile);
          refreshProfile().catch(() => {});
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "plans",
          filter: `id=eq.${planId}`,
        },
        () => {
          loadFeatures(profile);
        },
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [profile?.id, profile?.plan]);

  useEffect(() => {
    if (!profile?.id) return;

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === "active") {
        refreshProfile().catch(() => {});
      }
    };

    const sub = AppState.addEventListener("change", handleAppStateChange);
    return () => sub.remove();
  }, [profile?.id, refreshProfile]);

  // Re-render when the shared guest status changes (accept, revoke, expiry).
  const guestSnap = useSyncExternalStore(subscribeInheritedGuest, getGuestSnapshot, getGuestSnapshot);

  const corpSnap = useSyncExternalStore(subscribeCorporate, getCorporateSnapshot, getCorporateSnapshot);

  const hasFeature = useCallback(
    (key: string): boolean => {
      // Own plan, courtesy and manual grants keep precedence; an active guest only adds
      // the real plan features reported by the server, never admin or manual abilities.
      if (isLoading) return hasInheritedFeature(key) || hasCorporateFeature(key);
      if (features.includes("__all__")) return true;
      if (manualFeatures.includes(key)) return true;
      return features.includes(key) || hasInheritedFeature(key) || hasCorporateFeature(key);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [features, isLoading, manualFeatures, guestSnap, corpSnap],
  );

  const planTier = profile?.plan ?? "gratuito";

  return (
    <PermissionsContext.Provider value={{ features: [...new Set([...features, ...manualFeatures, ...corporateFeatureList(), ...(getInheritedGuest()?.features.filter(f => f !== "__all__" && !f.startsWith("admin.")) ?? [])])], hasFeature, planTier, isLoading }}>
      {children}
    </PermissionsContext.Provider>
  );
}

export function usePermissions() {
  return useContext(PermissionsContext);
}
