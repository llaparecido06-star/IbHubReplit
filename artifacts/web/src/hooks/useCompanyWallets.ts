import { useState, useEffect, useCallback, useMemo } from "react";
import { getCachedSession } from "@/lib/supabase";

export interface CompanyWallet {
  company_id: string;
  company_name: string;
  owner_id: string;
  credits_remaining: number;
  credits_total: number;
  enabled: boolean;
  is_owner: boolean;
  can_spend: boolean;
}

export interface PersonalWallet {
  credits_remaining: number;
  credits_total: number;
}

export interface CompanyWalletsOptions {
  wallets: CompanyWallet[];
  personal: PersonalWallet;
}

export function useCompanyWallets(userId: string | undefined | null) {
  const [options, setOptions] = useState<CompanyWalletsOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);

  const storageKey = userId ? `ibhub_selected_wallet_id_${userId}` : null;

  // Raw selected ID from storage, not necessarily validated yet.
  const [rawSelectedId, setRawSelectedId] = useState<string | null>(() => {
    if (!storageKey) return null;
    return localStorage.getItem(storageKey) || null;
  });

  // Re-read storage if userId changes
  useEffect(() => {
    if (storageKey) {
      setRawSelectedId(localStorage.getItem(storageKey) || null);
    } else {
      setRawSelectedId(null);
    }
  }, [storageKey]);

  const setSelectedWalletId = useCallback((id: string | null) => {
    setRawSelectedId(id);
    if (storageKey) {
      if (id) {
        localStorage.setItem(storageKey, id);
      } else {
        localStorage.removeItem(storageKey);
      }
    }
  }, [storageKey]);

  const fetchOptions = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    try {
      const session = await getCachedSession();
      if (!session?.access_token) {
        setLoading(false);
        return;
      }

      const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
      const res = await fetch(`${apiBase}/company-wallets/options`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      if (!res.ok) {
        throw new Error(`Failed to fetch wallets: ${res.status}`);
      }

      const data: CompanyWalletsOptions = await res.json();
      setOptions(data);
      setError(null);

      // Validate rawSelectedId
      setRawSelectedId(prev => {
        if (!prev) return null;
        const isValid = data.wallets.find(w => w.company_id === prev && w.can_spend);
        if (!isValid) {
          if (storageKey) localStorage.removeItem(storageKey);
          return null;
        }
        return prev;
      });
    } catch (err: any) {
      setError(err.message || "Error fetching wallets");
      // Keep options as null or previous state
    } finally {
      setLoading(false);
      setHasFetched(true);
    }
  }, [userId, storageKey]);

  useEffect(() => {
    fetchOptions();

    const onFocus = () => {
      fetchOptions();
    };

    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchOptions]);

  // If we have a rawSelectedId, we must ensure it is either validated, or we are in a blocked state.
  // We are blocked if:
  // 1. We have a rawSelectedId but options haven't loaded yet (loading && !hasFetched).
  // 2. We have a rawSelectedId but there was an error fetching options, so we can't validate.
  const isBlocked = !!rawSelectedId && (!options || error !== null);

  // If we are blocked, we should still return the rawSelectedId so that IF requests slip through,
  // they carry the header and fail on the server, rather than debiting personal credits.
  const activeWallet = useMemo(() => {
    if (!options || !rawSelectedId) return null;
    return options.wallets.find(w => w.company_id === rawSelectedId && w.can_spend) || null;
  }, [options, rawSelectedId]);

  const validatedSelectedWalletId = isBlocked ? rawSelectedId : (activeWallet ? activeWallet.company_id : null);

  return {
    options,
    loading,
    error,
    isBlocked,
    selectedWalletId: validatedSelectedWalletId,
    setSelectedWalletId,
    activeWallet,
    refreshWallets: fetchOptions,
    personal: options?.personal || null
  };
}
