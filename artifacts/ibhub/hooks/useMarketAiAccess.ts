import { AppState } from "react-native";
import { useCallback, useEffect, useState } from "react";
import { API_URL } from "@/constants/backendConfig";
import { useAuth } from "@/context/AuthContext";
import { useFeatureFlags } from "@/context/FeatureFlagsContext";
import { guardedFetch } from "@/services/api/_shared";

interface MarketAiAccessResponse {
  has_access: boolean;
  source: "admin" | "individual" | "global" | "none";
}

export function useMarketAiAccess() {
  const { profile, session } = useAuth();
  const { isEnabled, isLoading: flagsLoading } = useFeatureFlags();
  const isAdmin = !!profile?.is_admin;
  const globalEnabled = isEnabled("market_ai_enabled");
  const [remoteAccess, setRemoteAccess] = useState(false);
  const [loading, setLoading] = useState(!isAdmin);

  const refresh = useCallback(async () => {
    if (isAdmin) {
      setRemoteAccess(true);
      setLoading(false);
      return;
    }
    if (!session?.access_token) {
      setRemoteAccess(false);
      setLoading(false);
      return;
    }

    try {
      const response = await guardedFetch(`${API_URL}/market-ai/access`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) {
        setRemoteAccess(false);
        return;
      }
      const data = await response.json() as MarketAiAccessResponse;
      setRemoteAccess(!!data.has_access);
    } catch {
      // Fail closed: the server remains the source of truth.
      setRemoteAccess(false);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, session?.access_token]);

  useEffect(() => {
    setLoading(!isAdmin);
    void refresh();
  }, [isAdmin, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    // Only mounted on IA screens, so a short poll keeps invitations/revocations
    // responsive without adding background traffic across the rest of the app.
    const interval = setInterval(() => void refresh(), 15_000);
    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  return {
    hasAccess: isAdmin || globalEnabled || remoteAccess,
    isLoading: !isAdmin && !globalEnabled && (flagsLoading || loading),
    refresh,
  };
}