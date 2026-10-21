import { useState, useEffect, useCallback, useMemo } from "react";
import { getCachedSession } from "@/lib/supabase";
import { getCorporateSnapshot, subscribeCorporate } from "@/services/corporateAccessStore";

export type WalletKind = "company" | "individual_guest" | "corporate";

export interface CompanyWallet {
  kind?: WalletKind;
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
      window.dispatchEvent(new Event("ibhub:wallet-selection-changed"));
    }
  }, [storageKey]);

  // Other hook instances (shell, reveals) must see the same saved choice.
  useEffect(() => {
    if (!storageKey) return;
    const reread = () => setRawSelectedId(localStorage.getItem(storageKey) || null);
    window.addEventListener("ibhub:wallet-selection-changed", reread);
    window.addEventListener("storage", reread);
    return () => {
      window.removeEventListener("ibhub:wallet-selection-changed", reread);
      window.removeEventListener("storage", reread);
    };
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

  // Corporate store changes (accept/removal) refresh wallets; only when the stable snapshot actually changes.
  useEffect(() => {
    if (!userId) return;
    const sig = () => { const c = getCorporateSnapshot(); const m = c.membership; return `${c.userId}|${c.unavailable}|${m ? `${m.contract_id}:${m.seat_number}:${m.ai.id}:${m.ai.credits_remaining}:${m.reveal.id}:${m.reveal.credits_remaining}:${m.expires_at}` : "none"}`; };
    let last = sig();
    return subscribeCorporate(() => { const n = sig(); if (n !== last) { last = n; void fetchOptions(); } });
  }, [userId, fetchOptions]);

  useEffect(() => {
    fetchOptions();

    const onFocus = () => {
      fetchOptions();
    };

    const onGuestChanged = () => { fetchOptions(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("ibhub:guest-changed", onGuestChanged);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("ibhub:guest-changed", onGuestChanged);
    };
  }, [fetchOptions]);

  const currentOptions = optionsUserId === userId ? options : null;
  const activeWallet = useMemo(() => {
    if (!currentOptions || !rawSelectedId) return null;
    return currentOptions.wallets.find(w => w.company_id === rawSelectedId && w.can_spend) || null;
  }, [currentOptions, rawSelectedId]);

  // Reveal requests read this marker: personal | company | guest:<id> | blocked.
  // A saved shared selection that is not validated can never fall back to personal.
  const revealKey = userId ? `ibhub_reveal_wallet_${userId}` : null;
  useEffect(() => {
    if (!revealKey) return;
    localStorage.setItem(revealKey, rawSelectedId ? "blocked" : "personal");
  }, [revealKey, rawSelectedId]);
  useEffect(() => {
    if (!revealKey || loading) return;
    let mode = "personal";
    if (rawSelectedId) {
      const w = currentOptions?.wallets.find(x => x.company_id === rawSelectedId);
      if (error !== null || !w) mode = "blocked";
      else if (w.kind === "individual_guest") mode = w.can_spend ? `guest:${w.company_id}` : "blocked";
      else if (w.kind === "corporate") mode = w.can_spend ? `corporate:${w.company_id}` : "blocked";
      else mode = "company"; // legacy company reveals stay personal
    }
    if (localStorage.getItem(revealKey) !== mode) {
      localStorage.setItem(revealKey, mode);
      window.dispatchEvent(new Event("ibhub:reveal-wallet-changed"));
    }
  }, [revealKey, loading, error, currentOptions, rawSelectedId]);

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
