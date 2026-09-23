import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/context/AuthContext';
import { API_URL, guardedFetch } from '@/services/api/_shared';

export interface WalletOption {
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
  
  const loadingRef = useRef(false);

  const getStorageKey = useCallback(() => {
    return user?.id ? `@ibhub/selected_wallet_id_${user.id}` : null;
  }, [user?.id]);

  const loadOptions = useCallback(async () => {
    if (!session?.access_token || !user?.id) {
      setOptions(null);
      setSelectedWalletId(null);
      setLoading(false);
      return;
    }
    
    if (loadingRef.current) return;
    loadingRef.current = true;
    
    try {
      setLoading(true);
      setError(null);
      const res = await guardedFetch(`${API_URL}/company-wallets/options`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) throw new Error('Falha ao carregar opções de carteira');
      const data = await res.json() as WalletOptionsResponse;
      setOptions(data);

      const key = getStorageKey();
      const saved = key ? await AsyncStorage.getItem(key) : null;
      
      if (saved && saved !== 'personal') {
        const walletExistsAndCanSpend = data.wallets.find(w => w.company_id === saved && w.can_spend);
        if (walletExistsAndCanSpend) {
          setSelectedWalletId(saved);
        } else {
          setSelectedWalletId(null);
          if (key) await AsyncStorage.removeItem(key);
        }
      } else {
        setSelectedWalletId(null);
      }
    } catch (e: any) {
      setError(e.message);
      // On options failure explicitly block company spending and show error (never silently revert)
      const key = getStorageKey();
      const saved = key ? await AsyncStorage.getItem(key) : null;
      if (saved && saved !== 'personal') {
        setSelectedWalletId(saved);
      } else {
        setSelectedWalletId(null);
      }
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [session?.access_token, user?.id, getStorageKey]);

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
    setSelectedWalletId(walletId);
    const key = getStorageKey();
    if (key) {
      if (walletId) {
        await AsyncStorage.setItem(key, walletId);
      } else {
        await AsyncStorage.removeItem(key);
      }
    }
  }, [getStorageKey]);

  const activeWallet = selectedWalletId && options ? options.wallets.find(w => w.company_id === selectedWalletId) : null;
  const isCompanyBlocked = !!selectedWalletId && (!options || !activeWallet);
  
  const creditsRemaining = isCompanyBlocked ? 0 : (activeWallet ? activeWallet.credits_remaining : (options?.personal.credits_remaining ?? 0));
  const creditsTotal = isCompanyBlocked ? 0 : (activeWallet ? activeWallet.credits_total : (options?.personal.credits_total ?? 0));

  const validSelectedWalletId = (selectedWalletId && options && activeWallet) ? selectedWalletId : null;

  return {
    options,
    loading,
    error,
    selectedWalletId: validSelectedWalletId,
    rawSelectedWalletId: selectedWalletId,
    isBlocked: isCompanyBlocked,
    selectWallet,
    activeWallet,
    creditsRemaining,
    creditsTotal,
    refresh: loadOptions
  };
}
