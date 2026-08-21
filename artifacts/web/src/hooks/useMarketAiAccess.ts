import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getCachedSession } from "@/lib/supabase";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

interface MarketAiAccessResponse {
  has_access: boolean;
  source: "admin" | "individual" | "global" | "authenticated" | "none";
}

type MarketAiAccessState = "checking" | "available" | "denied" | "unavailable";

export function useMarketAiAccess() {
  const { session } = useAuth();
  const [accessState, setAccessState] = useState<MarketAiAccessState>("checking");

  const refresh = useCallback(async () => {
    const currentSession = session ?? await getCachedSession();
    if (!currentSession?.access_token) {
      setAccessState("denied");
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/market-ai/access`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${currentSession.access_token}` },
      });
      if (!response.ok) {
        // A 401/403 represents a real access decision. All other HTTP failures
        // can happen while the API restarts and must not be presented as a
        // product-launch gate to someone who already had access.
        if (response.status === 401 || response.status === 403) {
          setAccessState("denied");
        } else {
          setAccessState(previous => previous === "available" ? "available" : "unavailable");
        }
        return;
      }
      const data = await response.json() as MarketAiAccessResponse;
      setAccessState(data.has_access ? "available" : "denied");
    } catch {
      setAccessState(previous => previous === "available" ? "available" : "unavailable");
    }
  }, [session]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    // This hook only mounts on the IA page. A short retry interval makes an
    // API restart recover on its own; successful access remains visible while
    // a transient check is unavailable.
    const interval = window.setInterval(() => void refresh(), 5_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [refresh]);

  return {
    hasAccess: accessState === "available",
    isLoading: accessState === "checking",
    isUnavailable: accessState === "unavailable",
    refresh,
  };
}