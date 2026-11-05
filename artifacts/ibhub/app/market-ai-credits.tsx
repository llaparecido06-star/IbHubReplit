import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import MarketAiAccessGate from "@/components/MarketAiAccessGate";
import { getCanonicalWebBaseUrl } from "@/utils/canonicalUrl";
import { guardedFetch } from "@/services/api/_shared";
import { API_URL } from "@/constants/backendConfig";
import { purchaseCreditPack } from "@/lib/revenuecat";
import { useTranslation } from "react-i18next";
import CreditPlanRequiredSheet from "@/components/CreditPlanRequiredSheet";
import { AndroidPurchaseNotice } from "@/components/AndroidPurchaseNotice";

interface IaPackage {
  id: string;
  code: string;
  label: string;
  credits: number;
  price_brl: number; // centavos
  sort_order: number;
}

interface IaCredits {
  credits_remaining: number;
  credits_total: number;
}

function fmtBRL(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function MarketAiCreditsScreen() {
  return (
    <MarketAiAccessGate>
      <MarketAiCreditsScreenInner />
    </MarketAiAccessGate>
  );
}

function MarketAiCreditsScreenInner() {
  const colors  = useColors();
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const { session } = useAuth();
  const { t } = useTranslation();

  const isIOS   = Platform.OS === "ios";
  const topPad  = Platform.OS === "web" ? 0 : insets.top;
  const botPad  = Platform.OS === "web" ? 20 : 20 + insets.bottom;
  const apiUrl  = API_URL;
  const webBase = getCanonicalWebBaseUrl();

  const [balance,   setBalance]   = useState<IaCredits | null>(null);
  const [packages,  setPackages]  = useState<IaPackage[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [buying,    setBuying]    = useState<string | null>(null);
  const [error,     setError]     = useState<string | null>(null);
  const [planRequired, setPlanRequired] = useState(false);

  const load = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${session.access_token}` };
      const [creditsRes, pkgsRes] = await Promise.all([
        guardedFetch(`${apiUrl}/market-ai/credits`,   { headers }),
        guardedFetch(`${apiUrl}/market-ai/ia-packages`, { headers }),
      ]);
      if (creditsRes.ok) setBalance(await creditsRes.json());
      if (pkgsRes.ok)    setPackages(await pkgsRes.json());
    } catch {
      setError(t("market_ai_credits.err_load"));
    } finally {
      setLoading(false);
    }
  }, [apiUrl, session?.access_token]);

  useEffect(() => { load(); }, [load]);

  const handleBuy = async (pkg: IaPackage) => {
    if (Platform.OS === "android") return;
    if (!session?.access_token) {
      Alert.alert(t("market_ai_credits.err_title"), t("market_ai_credits.err_session"));
      return;
    }
    setBuying(pkg.id);
    setError(null);
    try {
      const eligibilityRes = await guardedFetch(`${apiUrl}/stripe/credit-purchase-eligibility`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const eligibility = await eligibilityRes.json() as { eligible?: boolean };
      if (!eligibilityRes.ok || !eligibility.eligible) {
        setPlanRequired(true);
        return;
      }
      if (isIOS) {
        // iOS: compra via RevenueCat (In-App Purchase consumível)
        const granted = await purchaseCreditPack(pkg.credits);
        Alert.alert(t("market_ai_credits.success_title"), t("market_ai_credits.success_credits", { count: granted }));
        load();
        return;
      }
      const res = await guardedFetch(`${apiUrl}/stripe/create-credit-checkout-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ packageId: pkg.id }),
      });
      const data = await res.json() as { url?: string; error?: string; code?: string };
      if (!res.ok || !data.url) {
        if (data.code === "CREDIT_PURCHASE_REQUIRES_PLAN") setPlanRequired(true);
        Alert.alert(t("market_ai_credits.err_title"), data.error ?? t("market_ai_credits.err_payment"));
        return;
      }
      await WebBrowser.openAuthSessionAsync(data.url, `${webBase}/mercado`);
      // Refresh balance after returning from checkout
      setTimeout(load, 1500);
    } catch (e: any) {
      // Cancelamento do usuário no fluxo de compra não é um erro
      if (e?.userCancelled) return;
      Alert.alert(t("market_ai_credits.err_title"), e?.message ?? t("market_ai_credits.err_process"));
    } finally {
      setBuying(null);
    }
  };

  const handleChoosePlan = async (planId: string) => {
    if (Platform.OS === "android") return;
    setPlanRequired(false);
    if (isIOS) {
      router.push({ pathname: "/subscription", params: { plan: planId } } as any);
      return;
    }
    if (!session?.access_token) {
      Alert.alert(t("market_ai_credits.err_title"), t("market_ai_credits.err_session"));
      return;
    }
    setBuying(planId);
    try {
      const res = await guardedFetch(`${apiUrl}/stripe/create-checkout-session`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ plan: planId }),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        Alert.alert(t("market_ai_credits.err_title"), data.error ?? t("market_ai_credits.err_payment"));
        return;
      }
      await WebBrowser.openAuthSessionAsync(data.url, `${webBase}/mercado`);
    } catch {
      Alert.alert(t("market_ai_credits.err_title"), t("market_ai_credits.err_process"));
    } finally {
      setBuying(null);
    }
  };

  const pct = balance
    ? Math.round((balance.credits_remaining / Math.max(balance.credits_total, 1)) * 100)
    : 0;

  if (Platform.OS === "android") return <AndroidPurchaseNotice fullScreen />;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>{t("market_ai_credits.title")}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: botPad }}
        showsVerticalScrollIndicator={false}
      >
        {/* Balance card */}
        <View style={[styles.balanceCard, { backgroundColor: colors.navy }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <Text style={{ fontSize: 22 }}>🧠</Text>
            <Text style={{ fontSize: 17, fontWeight: "900", color: "#fff" }}>{t("market_ai_credits.balance_title")}</Text>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.gold} />
          ) : balance ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                <Text style={{ fontSize: 38, fontWeight: "900", color: colors.gold }}>
                  {balance.credits_remaining}
                </Text>
                <Text style={{ fontSize: 16, color: "rgba(255,255,255,0.6)" }}>
                  / {balance.credits_total} {t("market_ai_credits.credits_label")}
                </Text>
              </View>
              {/* Progress bar */}
              <View style={{ marginTop: 10, height: 6, backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 3 }}>
                <View style={{ width: `${pct}%`, height: 6, backgroundColor: colors.gold, borderRadius: 3 }} />
              </View>
              <Text style={{ marginTop: 6, fontSize: 12, color: "rgba(255,255,255,0.5)" }}>
                {balance.credits_remaining === 0
                  ? t("market_ai_credits.no_credits")
                  : t("market_ai_credits.credits_pct", { pct })}
              </Text>
            </>
          ) : (
            <Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>
              {t("market_ai_credits.balance_error")}
            </Text>
          )}
        </View>

        {/* Info box */}
        <View style={[styles.infoBox, { backgroundColor: `${colors.gold}0A`, borderColor: `${colors.gold}25` }]}>
          <Feather name="info" size={13} color={colors.gold} />
          <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
            {t("market_ai_credits.info_note")}
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.gold} />
            <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>{t("market_ai_credits.loading")}</Text>
          </View>
        ) : error ? (
          <View style={[styles.infoBox, { backgroundColor: "#fef2f2", borderColor: "#fca5a5" }]}>
            <Feather name="alert-circle" size={13} color="#dc2626" />
            <Text style={[styles.infoText, { color: "#dc2626" }]}>{error}</Text>
          </View>
        ) : (
          <>
            <Text style={[styles.sectionTitle, { color: colors.navy }]}>{t("market_ai_credits.packages_title")}</Text>
            {packages.map(pkg => (
              <View key={pkg.id} style={[styles.packageCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pkgLabel, { color: colors.navy }]}>{pkg.label}</Text>
                  <View style={[styles.badge, { backgroundColor: `${colors.gold}15`, marginTop: 6, alignSelf: "flex-start" }]}>
                    <Text style={[styles.badgeText, { color: colors.gold }]}>⚡ {pkg.credits} {t("market_ai_credits.credits_ia")}</Text>
                  </View>
                </View>
                <View style={{ alignItems: "flex-end", gap: 8, flexShrink: 0 }}>
                  <Text style={[styles.price, { color: colors.navy }]}>{fmtBRL(pkg.price_brl)}</Text>
                  <TouchableOpacity
                    style={[styles.buyBtn, { backgroundColor: buying === pkg.id ? `${colors.gold}80` : colors.gold }]}
                    onPress={() => handleBuy(pkg)}
                    disabled={buying !== null}
                    activeOpacity={0.82}
                  >
                    {buying === pkg.id
                      ? <ActivityIndicator size="small" color="#fff" />
                      : <Text style={styles.buyBtnText}>{t("market_ai_credits.buy_btn")}</Text>
                    }
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        )}

        {/* Plan credits note */}
        <View style={[styles.infoBox, { backgroundColor: "#f8fafc", borderColor: colors.border }]}>
          <Feather name="refresh-cw" size={13} color={colors.mutedForeground} />
          <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
            {t("market_ai_credits.credits_note")}
          </Text>
        </View>
      </ScrollView>
      <CreditPlanRequiredSheet
        visible={planRequired}
        onClose={() => setPlanRequired(false)}
        onChoosePlan={handleChoosePlan}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1 },
  header:      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle: { fontSize: 16, fontWeight: "800" },
  balanceCard: { borderRadius: 16, padding: 20 },
  infoBox:     { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: 10, borderWidth: 1 },
  infoText:    { flex: 1, fontSize: 12, lineHeight: 17 },
  loadingBox:  { flexDirection: "row", alignItems: "center", gap: 10, padding: 20, justifyContent: "center" },
  loadingText: { fontSize: 13 },
  sectionTitle: { fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginTop: 4, marginBottom: 2 },
  packageCard: { flexDirection: "row", alignItems: "center", padding: 14, borderRadius: 12, borderWidth: 1, gap: 12 },
  pkgLabel:    { fontSize: 15, fontWeight: "700" },
  badge:       { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText:   { fontSize: 12, fontWeight: "600" },
  price:       { fontSize: 16, fontWeight: "800" },
  buyBtn:      { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 8, minWidth: 84, alignItems: "center" },
  buyBtnText:  { color: "#fff", fontWeight: "700", fontSize: 13 },
});
