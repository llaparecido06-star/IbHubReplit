import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/context/AuthContext';
import { API_URL, guardedFetch } from '@/services/api/_shared';
import { setRevealWallet, type RevealWalletMode } from '@/services/individualGuestTypes';
import { DeviceEventEmitter } from 'react-native';
import { getCorporateSnapshot, subscribeCorporate } from '@/services/corporateAccessStore';

export type WalletKind = 'company' | 'individual_guest' | 'corporate';

export interface WalletOption {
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

export interface WalletOptionsResponse {
  wallets: WalletOption[];
  personal: {
    credits_remaining: number;
    credits_total: number;
  };
}

export function useCompanyWallet() {
  const { session, user } = useAuth();
  const [options, setOptions] = useState<WalletOptionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null); // null means personal
  const [selectionReady, setSelectionReady] = useState(false);
  const [hasExplicitChoice, setHasExplicitChoice] = useState(false);
  const [selectionPending, setSelectionPending] = useState(false);
  const [selectionLoadedForUser, setSelectionLoadedForUser] = useState<string | null>(null);
  const [optionsLoadedForUser, setOptionsLoadedForUser] = useState<string | null>(null);
  
  const loadingRef = useRef(false);
  const loadingUserIdRef = useRef<string | null>(null);
  const refreshAfterCurrentRequestRef = useRef(false);
  const selectionLoadedForUserRef = useRef<string | null>(null);
  const loadOptionsRef = useRef<() => Promise<void>>(async () => {});
  const selectionPendingRef = useRef(false);
  const pendingWalletIdRef = useRef<string | null>(null);
  const pendingChoicePersistedRef = useRef(false);
  const selectionPersistenceFailedRef = useRef(false);
  const selectionRequestIdRef = useRef(0);
  const selectionWriteQueueRef = useRef<Promise<void>>(Promise.resolve());

  const getStorageKey = useCallback(() => {
    return user?.id ? `@ibhub/selected_wallet_id_${user.id}` : null;
  }, [user?.id]);

  const persistChoice = useCallback((key: string, walletId: string | null) => {
    const write = selectionWriteQueueRef.current
      .catch(() => {})
      .then(() => AsyncStorage.setItem(key, walletId ?? 'personal'));
    selectionWriteQueueRef.current = write;
    return write;
  }, []);

  const finishPendingSelection = useCallback(() => {
    selectionPendingRef.current = false;
    pendingWalletIdRef.current = null;
    pendingChoicePersistedRef.current = false;
    selectionPersistenceFailedRef.current = false;
    setSelectionPending(false);
  }, []);

  const loadOptions = useCallback(async () => {
    if (!session?.access_token || !user?.id) {
      setOptions(null);
      setSelectedWalletId(null);
      setSelectionReady(false);
      setHasExplicitChoice(false);
      selectionPendingRef.current = false;
      pendingWalletIdRef.current = null;
      pendingChoicePersistedRef.current = false;
      selectionPersistenceFailedRef.current = false;
      setSelectionPending(false);
      setSelectionLoadedForUser(null);
      setOptionsLoadedForUser(null);
      selectionLoadedForUserRef.current = null;
      setLoading(false);
      return;
    }
    
    if (loadingRef.current) {
      // A selection saved while an older options request is in flight needs a
      // fresh validation; that older response may predate the new choice.
      if (loadingUserIdRef.current !== user.id ||
          (selectionPendingRef.current && pendingChoicePersistedRef.current)) {
        refreshAfterCurrentRequestRef.current = true;
      }
      return;
    }
    loadingRef.current = true;
    loadingUserIdRef.current = user.id;
    
    try {
      setLoading(true);
      if (!selectionPersistenceFailedRef.current) setError(null);

      const key = getStorageKey();
      if (selectionLoadedForUserRef.current !== user.id) {
        selectionPendingRef.current = false;
        pendingWalletIdRef.current = null;
        pendingChoicePersistedRef.current = false;
        selectionPersistenceFailedRef.current = false;
        setSelectionPending(false);
        setSelectionReady(false);
        const saved = key ? await AsyncStorage.getItem(key) : null;
        setSelectedWalletId(saved && saved !== 'personal' ? saved : null);
        setHasExplicitChoice(saved !== null);
        selectionLoadedForUserRef.current = user.id;
        setSelectionLoadedForUser(user.id);
        setSelectionReady(true);
      }

      const res = await guardedFetch(`${API_URL}/company-wallets/options`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) throw new Error('Falha ao carregar opções de carteira');
      const data = await res.json() as WalletOptionsResponse;
      if (!Array.isArray(data.wallets) || !data.personal) {
        throw new Error('Resposta inválida ao carregar opções de carteira');
      }
      setOptions(data);
      setOptionsLoadedForUser(user.id);
      if (selectionPendingRef.current && pendingChoicePersistedRef.current) {
        const pendingWalletId = pendingWalletIdRef.current;
        const walletIsSpendable = !!pendingWalletId &&
          data.wallets.some(wallet => wallet.company_id === pendingWalletId && wallet.can_spend);
        if (walletIsSpendable) {
          finishPendingSelection();
        } else if (pendingWalletId) {
          setError('A carteira empresarial escolhida não está disponível para uso.');
        }
      }
    } catch (e: any) {
      if (!selectionPersistenceFailedRef.current) {
        setError(e?.message || 'Falha ao verificar as carteiras. Tente novamente.');
      }
    } finally {
      loadingRef.current = false;
      loadingUserIdRef.current = null;
      setLoading(false);
      if (refreshAfterCurrentRequestRef.current) {
        refreshAfterCurrentRequestRef.current = false;
        void loadOptionsRef.current();
      }
    }
  }, [session?.access_token, user?.id, getStorageKey, finishPendingSelection]);
  loadOptionsRef.current = loadOptions;

  useEffect(() => {
    loadOptions();
    
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        loadOptions();
      }
    });
    return () => subscription.remove();
  }, [loadOptions]);

  useFocusEffect(
    useCallback(() => {
      loadOptions();
    }, [loadOptions])
  );

  const selectWallet = useCallback(async (walletId: string | null) => {
    const requestId = ++selectionRequestIdRef.current;
    pendingWalletIdRef.current = walletId;
    pendingChoicePersistedRef.current = false;
    selectionPersistenceFailedRef.current = false;
    selectionPendingRef.current = true;
    setSelectionPending(true);
    setSelectedWalletId(walletId);
    setHasExplicitChoice(true);
    setError(null);

    const key = getStorageKey();
    if (!key) {
      selectionPersistenceFailedRef.current = true;
      setError('Não foi possível salvar a carteira escolhida. Verifique sua sessão e tente novamente.');
      return;
    }

    try {
      // Persist an explicit personal choice too; absence means no choice was made.
      await persistChoice(key, walletId);
    } catch {
      if (requestId === selectionRequestIdRef.current) {
        selectionPersistenceFailedRef.current = true;
        setError('Não foi possível salvar a carteira escolhida. Verifique a conexão e tente novamente.');
      }
      return;
    }
    if (requestId !== selectionRequestIdRef.current) return;
    pendingChoicePersistedRef.current = true;
    setSelectionReady(true);
    if (user?.id) {
      selectionLoadedForUserRef.current = user.id;
      setSelectionLoadedForUser(user.id);
    }
    DeviceEventEmitter.emit('ibhub:wallet-selection-changed');
    if (walletId === null) {
      finishPendingSelection();
      return;
    }
    void loadOptions();
  }, [getStorageKey, user?.id, persistChoice, finishPendingSelection, loadOptions]);

  const retrySelection = useCallback(async () => {
    if (!selectionPendingRef.current) {
      await loadOptions();
      return;
    }
    const requestId = selectionRequestIdRef.current;
    const walletId = pendingWalletIdRef.current;
    const key = getStorageKey();
    if (!key) {
      setError('Não foi possível salvar a carteira escolhida. Verifique sua sessão e tente novamente.');
      return;
    }
    try {
      await persistChoice(key, walletId);
    } catch {
      if (requestId === selectionRequestIdRef.current) {
        selectionPersistenceFailedRef.current = true;
        setError('Não foi possível salvar a carteira escolhida. Verifique a conexão e tente novamente.');
      }
      return;
    }
    if (requestId !== selectionRequestIdRef.current) return;
    selectionPersistenceFailedRef.current = false;
    pendingChoicePersistedRef.current = true;
    setSelectionReady(true);
    if (user?.id) {
      selectionLoadedForUserRef.current = user.id;
      setSelectionLoadedForUser(user.id);
    }
    setError(null);
    if (walletId === null) {
      finishPendingSelection();
      return;
    }
    await loadOptions();
  }, [getStorageKey, user?.id, persistChoice, loadOptions, finishPendingSelection]);

  useEffect(() => {
    const sig = () => { const c = getCorporateSnapshot(); const m = c.membership; return `${c.userId}|${c.unavailable}|${m ? `${m.contract_id}:${m.seat_number}:${m.ai.id}:${m.ai.credits_remaining}:${m.reveal.id}:${m.reveal.credits_remaining}:${m.expires_at}` : 'none'}`; };
    let lastSig = sig();
    const unsubCorp = subscribeCorporate(() => { const n = sig(); if (n !== lastSig) { lastSig = n; void loadOptionsRef.current(); } });
    const sub = DeviceEventEmitter.addListener('ibhub:guest-changed', () => { void loadOptionsRef.current(); });
    // Other instances (tabs shell, market) share the persisted choice; re-read it.
    const sel = DeviceEventEmitter.addListener('ibhub:wallet-selection-changed', async () => {
      const key = getStorageKey();
      if (!key || selectionPendingRef.current) return;
      const saved = await AsyncStorage.getItem(key);
      setSelectedWalletId(saved && saved !== 'personal' ? saved : null);
      setHasExplicitChoice(saved !== null);
      void loadOptionsRef.current();
    });
    return () => { sub.remove(); sel.remove(); unsubCorp(); };
  }, [getStorageKey]);

  const activeWallet = selectedWalletId && options ? options.wallets.find(w => w.company_id === selectedWalletId) : null;
  const selectionBelongsToCurrentUser = !!user?.id && selectionLoadedForUser === user.id;
  const optionsAreCurrent = !!user?.id && optionsLoadedForUser === user.id;
  const isCompanyBlocked = !selectionReady ||
    !selectionBelongsToCurrentUser ||
    loading ||
    selectionPending ||
    (!selectedWalletId && !!error && !hasExplicitChoice) ||
    (!!selectedWalletId && (!optionsAreCurrent || !!error || !activeWallet || !activeWallet.can_spend));
  
  // Reveal wallet mode for code outside this hook. A saved shared selection that is not
  // validated is "blocked" and can never fall back to the personal wallet.
  let revealMode: RevealWalletMode = 'personal';
  if (!user?.id) revealMode = 'personal';
  else if (!selectionReady || !selectionBelongsToCurrentUser) revealMode = 'blocked';
  else if (selectedWalletId) {
    if (!optionsAreCurrent || !!error || !activeWallet) revealMode = 'blocked';
    else if (activeWallet.kind === 'individual_guest') revealMode = activeWallet.can_spend ? 'guest' : 'blocked';
    else if (activeWallet.kind === 'corporate') revealMode = activeWallet.can_spend ? 'corporate' : 'blocked';
    else revealMode = 'company'; // legacy company reveals stay personal
  }
  const revealId = (revealMode === 'guest' || revealMode === 'corporate') ? selectedWalletId : null;
  const revealActionsRef = useRef({ retry: () => {}, usePersonal: () => {} });
  revealActionsRef.current = { retry: () => { void loadOptions(); }, usePersonal: () => { void selectWallet(null); } };
  useEffect(() => {
    setRevealWallet({ mode: revealMode, id: revealId }, {
      retry: () => revealActionsRef.current.retry(),
      usePersonal: () => revealActionsRef.current.usePersonal(),
    });
  }, [revealMode, revealId]);

  const creditsRemaining = isCompanyBlocked ? 0 : (activeWallet ? activeWallet.credits_remaining : (optionsAreCurrent ? options?.personal.credits_remaining ?? 0 : 0));
  const creditsTotal = isCompanyBlocked ? 0 : (activeWallet ? activeWallet.credits_total : (optionsAreCurrent ? options?.personal.credits_total ?? 0 : 0));
  const creditsKnown = optionsAreCurrent && !error && !isCompanyBlocked;

  return {
    options,
    loading,
    error,
    selectedWalletId,
    rawSelectedWalletId: selectedWalletId,
    isBlocked: isCompanyBlocked,
    hasExplicitChoice,
    selectionPending,
    selectionPendingRef,
    creditsKnown,
    selectWallet,
    retrySelection,
    activeWallet,
    creditsRemaining,
    creditsTotal,
    refresh: loadOptions
  };
}
