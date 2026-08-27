import { AppState } from "react-native";
import { useCallback, useEffect, useState } from "react";
import { API_URL } from "@/constants/backendConfig";
import { useAuth } from "@/context/AuthContext";
import { guardedFetch } from "@/services/api/_shared";

interface MarketAiAccessResponse {
  has_access: boolean;
  source: "admin" | "individual" | "global" | "authenticated" | "none";
}

type MarketAiAccessStatus = "loading" | "granted" | "denied" | "unavailable";

export function useMarketAiAccess() {
  const { session } = useAuth();
  const [remoteAccess, setRemoteAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<MarketAiAccessStatus>("loading");

  const refresh = useCallback(async () => {
    if (!session?.access_token) {
      setRemoteAccess(false);
      setStatus("denied");
      setLoading(false);
      return;
    }

    try {
      const response = await guardedFetch(`${API_URL}/market-ai/access`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) {
        setStatus("unavailable");
        return;
      }
      const data = await response.json() as MarketAiAccessResponse;
      const hasAccess = !!data.has_access;
      setRemoteAccess(hasAccess);
      setStatus(hasAccess ? "granted" : "denied");
    } catch {
      // A transient API failure must not turn an authorized user into
      // "Em breve". Keep the last confirmed access decision while retrying.
      setStatus("unavailable");
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    setRemoteAccess(false);
    setStatus(session?.access_token ? "loading" : "denied");
    setLoading(true);
    void refresh();
  }, [refresh]);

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
    hasAccess: remoteAccess,
    isLoading: loading,
    isUnavailable: status === "unavailable",
    refresh,
  };
}