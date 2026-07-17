import React, { createContext, useCallback, useContext } from "react";
import { Platform } from "react-native";
import Purchases, { type CustomerInfo, type PurchasesPackage } from "react-native-purchases";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import { supabase } from "@/context/AuthContext";
import { API_URL } from "@/constants/backendConfig";

// ── Public API keys (inlined at build time by Expo) ──────────────────────────
const TEST_KEY    = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
const IOS_KEY     = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;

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
function getApiKey(): string {
  if (!TEST_KEY) throw new Error("EXPO_PUBLIC_REVENUECAT_TEST_API_KEY not set");

  // Expo Go & storeClient → test store
  if (__DEV__ || Constants.executionEnvironment === "storeClient") return TEST_KEY;
  if (Platform.OS === "ios")     return IOS_KEY  ?? TEST_KEY;
  if (Platform.OS === "android") return ANDROID_KEY ?? TEST_KEY;
  return TEST_KEY; // web
}

export function initializeRevenueCat() {
  const key = getApiKey();
  Purchases.setLogLevel(Purchases.LOG_LEVEL.ERROR);
  Purchases.configure({ apiKey: key });
}

/** Call once the Supabase user is known so RevenueCat can link purchases. */
export async function loginRevenueCat(userId: string) {
  try {
    await Purchases.logIn(userId);
  } catch {
    // Non-fatal — RevenueCat will still work anonymously
  }
}

/** Log out from RevenueCat when the user signs out. */
export async function logoutRevenueCat() {
  try {
    await Purchases.logOut();
  } catch {}
}

// ── Sync to backend ───────────────────────────────────────────────────────────
/**
 * Calls POST /api/revenuecat/sync with the Supabase bearer token.
 * The API server independently verifies with RevenueCat and updates profiles.plan.
 */
export async function syncRevenueCatPlan(): Promise<string> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error("Not authenticated");

  const res = await fetch(`${API_URL}/api/revenuecat/sync`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Sync failed: ${body}`);
  }
  const json = await res.json() as { plan: string };
  return json.plan;
}

// ── Context / Provider ────────────────────────────────────────────────────────
function useSubscriptionContext() {
  const qc = useQueryClient();

  const customerInfoQuery = useQuery({
    queryKey: ["revenuecat", "customer-info"],
    queryFn: () => Purchases.getCustomerInfo(),
    staleTime: 60_000,
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: () => Purchases.getOfferings(),
    staleTime: 300_000,
  });

  const purchaseMutation = useMutation({
    mutationFn: async (pkg: PurchasesPackage) => {
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      // Sync new plan to Supabase backend
      await syncRevenueCatPlan();
      return customerInfo;
    },
    onSuccess: (info) => {
      qc.setQueryData(["revenuecat", "customer-info"], info);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async () => {
      const info = await Purchases.restorePurchases();
      await syncRevenueCatPlan();
      return info;
    },
    onSuccess: (info) => {
      qc.setQueryData(["revenuecat", "customer-info"], info);
    },
  });

  const currentIosPlan = getActivePlanFromRC(customerInfoQuery.data);

  // Sorted packages: premium → exclusivo → business
  const PLAN_ORDER = ["ibhub_premium", "ibhub_exclusivo", "ibhub_business"];
  const packages: PurchasesPackage[] = (
    offeringsQuery.data?.current?.availablePackages ?? []
  ).sort((a, b) => {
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
