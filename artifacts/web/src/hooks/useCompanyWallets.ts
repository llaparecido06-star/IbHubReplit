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
  const [optionsUserId, setOptionsUserId] = useState<string | null>(null);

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
    setOptions(null);
    setOptionsUserId(null);
    setError(null);
    setLoading(true);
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
      setOptions(null);
      setOptionsUserId(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const session = await getCachedSession();
      if (!session?.access_token) {
        setError("Sua sessão expirou. Entre novamente para validar a carteira.");
        setLoading(false);
        setOptionsUserId(null);
        return;
      }

      const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
      const res = await fetch(`${apiBase}/company-wallets/options`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      if (!res.ok) {
        throw new Error(`Não foi possível validar as carteiras (HTTP ${res.status}).`);
      }

      const data: CompanyWalletsOptions = await res.json();
      setOptions(data);
      setOptionsUserId(userId);
      setError(null);

      // Keep the saved company selection even when it is no longer spendable.
      // The caller must explicitly choose personal (or another wallet); silently
      // clearing it could debit the wrong person's personal balance.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as carteiras.");
      setOptionsUserId(null);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchOptions();

    const onFocus = () => {
      fetchOptions();
    };

    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchOptions]);

  const currentOptions = optionsUserId === userId ? options : null;
  const activeWallet = useMemo(() => {
    if (!currentOptions || !rawSelectedId) return null;
    return currentOptions.wallets.find(w => w.company_id === rawSelectedId && w.can_spend) || null;
  }, [currentOptions, rawSelectedId]);

  // A persisted company selection remains selected (and therefore blocks debit)
  // until it is revalidated or the user explicitly switches to personal.
  const isBlocked = !!rawSelectedId && (
    !currentOptions || loading || error !== null || !activeWallet
  );

  return {
    options: currentOptions,
    loading,
    error,
    isBlocked,
    selectedWalletId: rawSelectedId,
    setSelectedWalletId,
    activeWallet,
    refreshWallets: fetchOptions,
    personal: currentOptions?.personal || null
  };
}
