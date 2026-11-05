import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState } from "react";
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
import { getCanonicalWebBaseUrl } from "@/utils/canonicalUrl";
import { guardedFetch } from "@/services/api/_shared";
import { API_URL } from "@/constants/backendConfig";
import { AndroidPurchaseNotice } from "@/components/AndroidPurchaseNotice";
import { allowsExternalPurchase } from "@/lib/androidPurchasePolicy";
import { useTranslation } from "react-i18next";
import CreditPlanRequiredSheet from "@/components/CreditPlanRequiredSheet";

interface CreditPackage {
  id: string;
  label: string;
  ai_credits: number;
  revelation_credits: number;
  price_brl: number;
  sort_order: number;
}

function fmtBRL(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function CreditShopScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { t } = useTranslation();

  const isIOS   = Platform.OS === "ios";
  const topPad  = Platform.OS === "web" ? 0 : insets.top;
  const botPad  = Platform.OS === "web" ? 20 : 20 + insets.bottom;
  const apiUrl  = API_URL;
  const webBase = getCanonicalWebBaseUrl();

  const [packages, setPackages]   = useState<CreditPackage[]>([]);
  const [loading, setLoading]     = useState(true);
  const [buying, setBuying]       = useState<string | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [planRequired, setPlanRequired] = useState(false);

  useEffect(() => {
    if (Platform.OS === "android") { setLoading(false); return; }
    if (isIOS) {
      router.replace("/market-ai-credits" as any);
      return;
    }
    if (!session?.access_token) {
      setLoading(false);
      setError(t("credit_shop.err_session"));
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    guardedFetch(`${apiUrl}/stripe/credit-packages`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
    })
      .then(async response => {
        const data = await response.json() as unknown;
        if (!response.ok) {
          const message = data && typeof data === "object" && "error" in data
            ? String((data as { error?: unknown }).error ?? "")
            : "";
          throw new Error(message || `credit-packages request failed: ${response.status}`);
        }
        if (!Array.isArray(data)) {
          throw new Error("credit-packages returned an invalid payload");
        }
        return data as CreditPackage[];
      })
      .then(data => {
        if (!cancelled) setPackages(data);
      })
      .catch(() => {
        if (!cancelled) {
          setPackages([]);
          setError(t("credit_shop.err_load"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [apiUrl, isIOS, router, session?.access_token, t]);

  const handleBuy = async (pkg: CreditPackage) => {
    if (!allowsExternalPurchase(Platform.OS)) return;
    if (!session?.access_token) {
      Alert.alert(t("credit_shop.err_title"), t("credit_shop.err_session"));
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
        Alert.alert(t("credit_shop.err_title"), data.error ?? t("credit_shop.err_payment"));
        return;
      }
      await WebBrowser.openAuthSessionAsync(data.url, `${webBase}/mercado`);
    } catch {
      Alert.alert(t("credit_shop.err_title"), t("credit_shop.err_process"));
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
      Alert.alert(t("credit_shop.err_title"), t("credit_shop.err_session"));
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
        Alert.alert(t("credit_shop.err_title"), data.error ?? t("credit_shop.err_payment"));
        return;
      }
      await WebBrowser.openAuthSessionAsync(data.url, `${webBase}/mercado`);
    } catch {
      Alert.alert(t("credit_shop.err_title"), t("credit_shop.err_process"));
    } finally {
      setBuying(null);
    }
  };

  if (Platform.OS === "android") return <AndroidPurchaseNotice fullScreen />;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>
          {isIOS ? t("credit_shop.title_ios") : t("credit_shop.title")}
        </Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: botPad }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { backgroundColor: colors.navy, borderRadius: 16, padding: 20, gap: 8 }]}>
          <Feather name="zap" size={24} color={colors.gold} />
          <Text style={{ fontSize: 20, fontWeight: "900", color: "#fff" }}>{t("credit_shop.one_time_title")}</Text>
          <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", lineHeight: 19 }}>
            {isIOS ? t("credit_shop.one_time_desc_ios") : t("credit_shop.one_time_desc")}
          </Text>
        </View>

        {isIOS ? (
          <View style={[styles.infoBox, { backgroundColor: `${colors.gold}0A`, borderColor: `${colors.gold}25` }]}>
            <Feather name="info" size={13} color={colors.gold} />
            <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
              {t("credit_shop.ios_sync_note")}
            </Text>
          </View>
        ) : loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.gold} />
            <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>{t("credit_shop.loading")}</Text>
          </View>
        ) : error ? (
          <View style={[styles.infoBox, { backgroundColor: "#fef2f2", borderColor: "#fca5a5" }]}>
            <Feather name="alert-circle" size={13} color="#dc2626" />
            <Text style={[styles.infoText, { color: "#dc2626" }]}>{error}</Text>
          </View>
        ) : (
          packages.map(pkg => (
            <View
              key={pkg.id}
              style={[styles.packageCard, { backgroundColor: "#fff", borderColor: colors.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.pkgLabel, { color: colors.navy }]}>{pkg.label}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  <View style={[styles.badge, { backgroundColor: `${colors.gold}15` }]}>
                    <Text style={[styles.badgeText, { color: colors.gold }]}>⚡ {pkg.ai_credits} {t("credit_shop.credits_ia")}</Text>
                  </View>
                  {pkg.revelation_credits > 0 && (
                    <View style={[styles.badge, { backgroundColor: "#f0fdf4" }]}>
                      <Text style={[styles.badgeText, { color: "#059669" }]}>🔓 {pkg.revelation_credits} {t("credit_shop.revelations")}</Text>
                    </View>
                  )}
                </View>
              </View>
              <View style={{ alignItems: "flex-end", gap: 8, flexShrink: 0 }}>
                <Text style={[styles.price, { color: colors.navy }]}>{fmtBRL(pkg.price_brl)}</Text>
                <TouchableOpacity
                  style={[styles.buyBtn, { backgroundColor: buying === pkg.id ? `${colors.navy}80` : colors.navy }]}
                  onPress={() => handleBuy(pkg)}
                  disabled={buying !== null}
                  activeOpacity={0.82}
                >
                  {buying === pkg.id
                    ? <ActivityIndicator size="small" color="#fff" />
                    : <Text style={styles.buyBtnText}>{t("credit_shop.buy_btn")}</Text>
                  }
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}

        {/* iOS: no paid-plan promotion (App Store 3.1.1) */}
        {!isIOS && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.navy, marginTop: 8 }]}>
              {t("credit_shop.monthly_prompt")}
            </Text>
            <View style={[styles.packageCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.pkgLabel, { color: colors.navy }]}>{t("credit_shop.monthly_label")}</Text>
                <Text style={{ fontSize: 12, color: colors.mutedForeground, marginTop: 4, lineHeight: 17 }}>
                  {t("credit_shop.monthly_desc")}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.buyBtn, { backgroundColor: colors.navy }]}
                onPress={() => router.push("/subscription" as any)}
                activeOpacity={0.82}
              >
                <Text style={styles.buyBtnText}>{t("credit_shop.see_plans")}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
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
  container:      { flex: 1 },
  header:         { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle:    { fontSize: 20, fontWeight: "700" },
  hero:           {},
  loadingBox:     { alignItems: "center", paddingVertical: 32, gap: 10 },
  loadingText:    { fontSize: 13 },
  packageCard:    { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 14 },
  pkgLabel:       { fontSize: 15, fontWeight: "800" },
  badge:          { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  badgeText:      { fontSize: 12, fontWeight: "700" },
  price:          { fontSize: 16, fontWeight: "900" },
  buyBtn:         { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, minWidth: 88, alignItems: "center" },
  buyBtnText:     { color: "#fff", fontSize: 13, fontWeight: "700" },
  infoBox:        { flexDirection: "row", gap: 8, borderWidth: 1, borderRadius: 10, padding: 12 },
  infoText:       { flex: 1, fontSize: 12, lineHeight: 18 },
  sectionTitle:   { fontSize: 16, fontWeight: "800" },
});
