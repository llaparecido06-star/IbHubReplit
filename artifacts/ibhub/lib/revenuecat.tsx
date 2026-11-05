import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import Purchases, { type CustomerInfo, type PurchasesPackage } from "react-native-purchases";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useAuth } from "@/context/AuthContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "@/constants/backendConfig";
import { getSessionSafe, guardedFetch } from "@/services/api/_shared";
import { createSubscriptionPurchaseFlow, withSubscriptionDeadline } from "./subscriptionPurchaseFlow";
import { STORE_PUBLIC_KEYS } from "@/constants/backendConfig";
import { resolveStoreKey } from "./storeConfiguration";
import { assertSubscriptionPackageOfferedOnPlatform, isSubscriptionPackageOfferedOnPlatform } from "./iosPlanAvailability";

// ── Public API keys (inlined at build time by Expo) ──────────────────────────

// ── Mapping: RevenueCat package lookup_key → Supabase plan ID ────────────────
export const PACKAGE_TO_PLAN: Record<string, string> = {
  ibhub_premium:   "premium",
  ibhub_exclusivo: "exclusivo",
  ibhub_business:  "business",
};

// Entitlement lookup_keys (match Supabase plan IDs)
const ENTITLEMENT_IDS = ["business", "exclusivo", "premium"] as const; // priority order

/** Returns the highest-tier active plan from RevenueCat customerInfo */
export function getActivePlanFromRC(info: CustomerInfo | undefined): string {
  if (!info) return "gratuito";
  for (const id of ENTITLEMENT_IDS) {
    if (info.entitlements.active[id]) return id;
  }
  return "gratuito";
}

// ── Initialisation ────────────────────────────────────────────────────────────
let configured = false;
function requireConfiguredStore() {
  if (!configured) throw new Error("Store configuration unavailable");
}
function getApiKey(): string {
  const key = resolveStoreKey({ ...STORE_PUBLIC_KEYS, platform: Platform.OS,
    preview: __DEV__ || Constants.executionEnvironment === "storeClient" });
  if (!key) throw new Error("Store configuration unavailable");
  return key;
}

export function initializeRevenueCat() {
  // Android is consumption-only. Backend entitlements remain the source of access.
  if (Platform.OS === "android") return;
  const key = getApiKey();
  Purchases.setLogLevel(Purchases.LOG_LEVEL.ERROR);
  Purchases.configure({ apiKey: key });
  configured = true;
}

/** Call once the Supabase user is known so RevenueCat can link purchases. */
export async function loginRevenueCat(userId: string) {
  if (!configured) return;
  try {
    await Purchases.logIn(userId);
  } catch {
    // Non-fatal — RevenueCat will still work anonymously
  }
}

/** Log out from RevenueCat when the user signs out. */
export async function logoutRevenueCat() {
  if (!configured) return;
  try {
    await Purchases.logOut();
  } catch {}
}

// ── Sync to backend ───────────────────────────────────────────────────────────
/**
 * Calls POST /api/revenuecat/sync with the Supabase bearer token.
 * The API server independently verifies with RevenueCat and updates profiles.plan.
 */
export async function syncRevenueCatPlan(expectedUserId?: string): Promise<string> {
  const { data: sessionData } = await withSubscriptionDeadline(getSessionSafe(), 12_000);
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error("Not authenticated");
  if (expectedUserId && sessionData.session?.user.id !== expectedUserId) throw new Error("Account changed");

  const res = await guardedFetch(`${API_URL}/revenuecat/sync`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  }, 20_000);
  if (!res.ok) {
    const body = await withSubscriptionDeadline(res.text(), 5_000);
    throw new Error(`Sync failed: ${body}`);
  }
  const json = await withSubscriptionDeadline(res.json(), 5_000) as { plan: string };
  if (typeof json.plan !== "string") throw new Error("Invalid subscription response");
  return json.plan;
}

// ── IA credit packs (consumíveis, iOS) ────────────────────────────────────────
// Espelho do mapa no backend (artifacts/api-server/src/routes/revenuecat.ts)
export const CREDIT_PACK_MAP: Record<string, number> = {
  ibhub_credits_20:  20,
  ibhub_credits_30:  30,
  ibhub_credits_50:  50,
  ibhub_credits_100: 100,
  ibhub_credits_200: 200,
};

/** Encontra o product ID do App Store para uma quantidade de créditos. */
export function productIdForCredits(credits: number): string | null {
  for (const [productId, c] of Object.entries(CREDIT_PACK_MAP)) {
    if (c === credits) return productId;
  }
  return null;
}

/**
 * Compra um pacote consumível de créditos IA via RevenueCat (iOS) e credita
 * o saldo no backend via POST /api/revenuecat/grant-credits.
 * Retorna a quantidade de créditos creditados.
 * Lança erro com mensagem amigável em caso de falha (cancelamento incluso).
 */
export async function purchaseCreditPack(credits: number): Promise<number> {
  if (Platform.OS === "android") throw new Error("Android store purchases unavailable");
  requireConfiguredStore();
  const productId = productIdForCredits(credits);
  if (!productId) throw new Error("Pacote de créditos indisponível no iOS.");

  // Do this before StoreKit opens: a credit pack is an add-on to a paid plan,
  // never a standalone product for the free tier.
  const { data: { session } } = await getSessionSafe();
  const token = session?.access_token;
  if (!token) throw new Error("Sessão expirada. Faça login novamente.");
  const eligibilityRes = await guardedFetch(`${API_URL}/stripe/credit-purchase-eligibility`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const eligibility = await eligibilityRes.json() as { eligible?: boolean };
  if (!eligibilityRes.ok || !eligibility.eligible) {
    throw new Error("A compra de créditos adicionais exige um plano pago ativo.");
  }

  // Busca o pacote na offering "credit_packs" (fallback: qualquer offering)
  const offerings = await Purchases.getOfferings();
  const candidates = [
    ...(offerings.all["credit_packs"]?.availablePackages ?? []),
    ...(offerings.current?.availablePackages ?? []),
  ];
  const pkg = candidates.find((p) => p.product.identifier === productId);
  if (!pkg) throw new Error("Pacote de créditos indisponível no momento.");

  const { customerInfo } = await Purchases.purchasePackage(pkg);

  // Última transação consumível deste produto
  const txns = customerInfo.nonSubscriptionTransactions
    .filter((t) => t.productIdentifier === productId)
    .sort((a, b) => (a.purchaseDate < b.purchaseDate ? 1 : -1));
  const transactionId = txns[0]?.transactionIdentifier;
  if (!transactionId) throw new Error("Compra concluída, mas a transação não foi localizada.");

  const res = await fetch(`${API_URL}/revenuecat/grant-credits`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ productIdentifier: productId, transactionId }),
  });
  const json = await res.json() as { ok?: boolean; credits_granted?: number; error?: string };
  if (!res.ok || !json.ok) {
    throw new Error(json.error ?? "Compra registrada, mas houve erro ao creditar. Contate o suporte.");
  }
  return json.credits_granted ?? credits;
}

// ── Context / Provider ────────────────────────────────────────────────────────
function useSubscriptionContext() {
  const qc = useQueryClient();
  const { session, refreshProfile } = useAuth();
  const userId = session?.user?.id ?? null;
  const identity = useRef(userId);
  identity.current = userId;
  const refresh = useRef(refreshProfile);
  refresh.current = refreshProfile;
  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [isPreparing, setIsPreparing] = useState(true);
  const coordinator = useMemo(() => createSubscriptionPurchaseFlow<CustomerInfo, PurchasesPackage>({
    purchase: async (pkg) => {
      if (Platform.OS === "android") throw new Error("Android store purchases unavailable");
      assertSubscriptionPackageOfferedOnPlatform(pkg, Platform.OS);
      requireConfiguredStore();
      return (await Purchases.purchasePackage(pkg)).customerInfo;
    },
    restore: () => Purchases.restorePurchases(),
    customerInfo: () => Purchases.getCustomerInfo(),
    authorizeStore: async () => {
      requireConfiguredStore();
      const { data } = await withSubscriptionDeadline(getSessionSafe(), 12_000);
      if (!userId || data.session?.user.id !== userId || identity.current !== userId) {
        throw new Error("Not authenticated");
      }
      // Unlike the background login helper, checkout cannot proceed anonymously.
      await Purchases.logIn(userId);
      if (identity.current !== userId) throw new Error("Account changed");
    },
    sync: async () => {
      if (identity.current !== userId) throw new Error("Account changed");
      return syncRevenueCatPlan(userId ?? undefined);
    },
    refresh: async () => {
      if (identity.current !== userId) throw new Error("Account changed");
      await refresh.current();
      // Credits, feature gates and profile-driven lists must see fulfillment.
      await qc.invalidateQueries({ predicate: q => q.queryKey[0] !== "revenuecat" });
    },
    hasAccess: (info) => getActivePlanFromRC(info) !== "gratuito",
    loadPending: async () => !!userId && await AsyncStorage.getItem(`rc-pending-sync:${userId}`) === "1",
    savePending: async (pending) => {
      if (!userId) throw new Error("Not authenticated");
      if (pending) await AsyncStorage.setItem(`rc-pending-sync:${userId}`, "1");
      else await AsyncStorage.removeItem(`rc-pending-sync:${userId}`);
    },
    onCustomerInfo: (info) => {
      if (identity.current === userId) qc.setQueryData(["revenuecat", "customer-info", userId], info);
    },
    onPending: (pending) => { if (identity.current === userId) setHasPendingSync(pending); },
  }), [qc, userId]);

  useEffect(() => {
    let active = true;
    setHasPendingSync(false);
    setIsPreparing(true);
    if (!userId) { setIsPreparing(false); return; }
    void coordinator.loadPending().catch(() => {
      // Storage unavailable: fail closed rather than allowing another checkout.
      if (active) setHasPendingSync(true);
    }).finally(() => { if (active) setIsPreparing(false); });
    return () => { active = false; };
  }, [coordinator, userId]);

  const customerInfoQuery = useQuery({
    queryKey: ["revenuecat", "customer-info", userId],
    queryFn: () => Purchases.getCustomerInfo(),
    staleTime: 60_000,
    enabled: configured && !!userId,
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: () => Purchases.getOfferings(),
    staleTime: 300_000,
    enabled: configured,
  });

  const purchaseMutation = useMutation({
    mutationFn: coordinator.purchase,
  });

  const restoreMutation = useMutation({
    mutationFn: coordinator.restore,
  });
  const syncMutation = useMutation({ mutationFn: coordinator.retrySync });

  const currentIosPlan = getActivePlanFromRC(customerInfoQuery.data);

  // Sorted packages: premium → exclusivo → business
  const PLAN_ORDER = ["ibhub_premium", "ibhub_exclusivo", "ibhub_business"];
  const packages: PurchasesPackage[] = (
    offeringsQuery.data?.current?.availablePackages ?? []
  ).filter(pkg => isSubscriptionPackageOfferedOnPlatform(pkg, Platform.OS)).sort((a, b) => {
    return PLAN_ORDER.indexOf(a.identifier) - PLAN_ORDER.indexOf(b.identifier);
  });

  const refetchCustomerInfo = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["revenuecat", "customer-info"] });
  }, [qc]);

  return {
    customerInfo:       customerInfoQuery.data,
    offerings:          offeringsQuery.data,
    packages,
    currentIosPlan,
    isLoading:          customerInfoQuery.isLoading || offeringsQuery.isLoading,
    purchase:           purchaseMutation.mutateAsync,
    restore:            restoreMutation.mutateAsync,
    retrySync:          syncMutation.mutateAsync,
    hasPendingSync,
    isPreparing,
    isSyncing:          syncMutation.isPending,
    isPurchasing:       purchaseMutation.isPending,
    isRestoring:        restoreMutation.isPending,
    purchaseError:      purchaseMutation.error,
    refetchCustomerInfo,
  };
}

type SubscriptionContextValue = ReturnType<typeof useSubscriptionContext>;
const Context = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const value = useSubscriptionContext();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSubscription() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useSubscription must be used within SubscriptionProvider");
  return ctx;
}
