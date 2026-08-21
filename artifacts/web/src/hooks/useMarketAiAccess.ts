import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getCachedSession } from "@/lib/supabase";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

interface MarketAiAccessResponse {
  has_access: boolean;
  source: "admin" | "individual" | "global" | "authenticated" | "none";
}

export function useMarketAiAccess() {
  const { session } = useAuth();
  const [remoteAccess, setRemoteAccess] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const currentSession = session ?? await getCachedSession();
    if (!currentSession?.access_token) {
      setRemoteAccess(false);
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/market-ai/access`, {
        headers: { Authorization: `Bearer ${currentSession.access_token}` },
      });
      if (!response.ok) {
        setRemoteAccess(false);
        return;
      }
      const data = await response.json() as MarketAiAccessResponse;
      setRemoteAccess(!!data.has_access);
    } catch {
      setRemoteAccess(false);
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    // This hook only mounts on the IA page. Polling here makes individual
    // invitations and revocations visible without a reload.
    const interval = window.setInterval(() => void refresh(), 15_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [refresh]);

  return {
    hasAccess: remoteAccess,
    isLoading: loading,
    refresh,
  };
}