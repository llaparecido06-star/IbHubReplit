import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  AppState,
  AppStateStatus,
  Image,
  Linking,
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
import { CorporateAccessPanel } from "@/components/CorporateAccessPanel";
import { GuestBenefitPanel } from "@/components/GuestBenefitPanel";
import { useAuth } from "@/context/AuthContext";
import { getEntitlementStatus } from "@/utils/entitlement";
import { usePlans, formatPlanPrice, formatOriginalPrice, calcDiscount, formatCents, getAnnualPlanOptions } from "@/hooks/usePlans";
import { getCanonicalWebBaseUrl } from "@/utils/canonicalUrl";
import { guardedFetch } from "@/services/api/_shared";
import { API_URL } from "@/constants/backendConfig";
import type { PurchasesPackage } from "react-native-purchases";
import { useSubscription, PACKAGE_TO_PLAN } from "@/lib/revenuecat";
import type { SubscriptionActionResult } from "@/lib/subscriptionPurchaseFlow";
import type { CustomerInfo } from "react-native-purchases";
import { AndroidPurchaseNotice } from "@/components/AndroidPurchaseNotice";
import { allowsExternalPurchase } from "@/lib/androidPurchasePolicy";

function getWebBaseUrl(): string {
  return getCanonicalWebBaseUrl();
}

const STATUS_CONFIG: Record<string, { labelKey: string; color: string; bg: string }> = {
  active:   { labelKey: "subscription.status_active",   color: "#059669", bg: "#d1fae5" },
  trialing: { labelKey: "subscription.status_trialing", color: "#2563eb", bg: "#dbeafe" },
  past_due: { labelKey: "subscription.status_past_due", color: "#d97706", bg: "#fef3c7" },
  canceled: { labelKey: "subscription.status_canceled", color: "#dc2626", bg: "#fee2e2" },
  courtesy: { labelKey: "subscription.status_courtesy", color: "#c9a84c", bg: "#fef9ee" },
  annual:   { labelKey: "subscription.status_annual",   color: "#c9a84c", bg: "#fef9ee" },
};

function isMonthlyIosPackage(pkg: PurchasesPackage): boolean {
  const period = pkg.product.subscriptionPeriod;
  if (period) return period === "P1M";

  // StoreKit 1 may omit subscriptionPeriod. The seeded iOS products use
  // the explicit _monthly suffix, so keep annual products out in that case.
  return /(?:^|[_-])monthly(?:$|[_-])/i.test(pkg.product.identifier);
}

export default function SubscriptionScreen() {
  const { t }    = useTranslation();
  const colors   = useColors();
  const router   = useRouter();
  const insets   = useSafeAreaInsets();
  const { profile, refreshProfile, session } = useAuth();
  const { paidPlans, freePlan, getPlanLabel, loading: plansLoading } = usePlans();

  const [openingBrowser, setOpeningBrowser] = useState(false);
  const [billingCycle, setBillingCycle]     = useState<"monthly" | "annual">("monthly");

  const {
    packages:     rcPackages,
    currentIosPlan,
    isLoading:    rcIsLoading,
    purchase,
    restore,
    isPurchasing,
    isRestoring,
    retrySync,
    hasPendingSync,
    isPreparing,
    isSyncing,
  } = useSubscription();

  const showPurchaseOutcome = (result: SubscriptionActionResult<CustomerInfo>) => {
    if (result.status === "pending") {
      Alert.alert(t(result.hasAccess ? "subscription.ios_pending_title" : "subscription.ios_verification_title"),
        t(result.hasAccess ? "subscription.ios_pending_body" : "subscription.ios_verification_body"));
    } else {
      Alert.alert(t("common.success"), t(result.hasAccess
        ? "subscription.ios_purchase_success" : "subscription.ios_no_purchases"));
    }
  };
  const handleRetrySync = async () => {
    try { showPurchaseOutcome(await retrySync()); }
    catch { Alert.alert(t("subscription.ios_verification_title"), t("subscription.ios_verification_body")); }
  };
  const handleIosPurchase = async (pkg: PurchasesPackage) => {
    try {
      showPurchaseOutcome(await purchase(pkg));
    } catch (err: unknown) {
      if (err && typeof err === "object" && "userCancelled" in err && err.userCancelled) return;
      Alert.alert(t("common.error"), t("subscription.ios_purchase_error"));
    }
  };

  const handleIosRestore = async () => {
    try {
      showPurchaseOutcome(await restore());
    } catch {
      Alert.alert(t("common.error"), t("subscription.ios_restore_error"));
    }
  };

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  const currentPlan   = profile?.plan ?? "gratuito";
  const periodEnd     = profile?.stripe_current_period_end ?? null;
  const courtesyUntil = profile?.courtesy_until ?? null;
  const webBase       = getWebBaseUrl();

  const entitleStatus      = getEntitlementStatus(profile);
  const isAnnual           = entitleStatus === "annual";
  const annualPlanExpiresAt = profile?.annual_plan_expires_at ?? null;
  const hasStripeSub       = entitleStatus === "active" || entitleStatus === "trialing" || entitleStatus === "courtesy";
  const hasActiveSub       = hasStripeSub || isAnnual;
  const isPastDue          = entitleStatus === "past_due";
  const isCourtesy         = entitleStatus === "courtesy";
  const isFree             = entitleStatus === "free";
  const isIOS         = Platform.OS === "ios";
  const hasAnnualPlans = paidPlans.some((plan) => getAnnualPlanOptions(plan).length > 0);
  const displayedPaidPlans = [...(billingCycle === "annual"
    ? paidPlans.filter((plan) => getAnnualPlanOptions(plan).length > 0)
    : paidPlans)].sort((a, b) => {
      const priceA = billingCycle === "annual"
        ? getAnnualPlanOptions(a)[0]?.priceCents ?? Number.MAX_SAFE_INTEGER
        : a.price_cents;
      const priceB = billingCycle === "annual"
        ? getAnnualPlanOptions(b)[0]?.priceCents ?? Number.MAX_SAFE_INTEGER
        : b.price_cents;
      return priceA - priceB;
    });
  const displayedRcPackages = [...rcPackages]
    .filter(isMonthlyIosPackage)
    .sort((a, b) => a.product.price - b.product.price);

  const statusKey = (entitleStatus !== "free" ? entitleStatus : null) ?? "";
  const statusCfg = statusKey ? STATUS_CONFIG[statusKey] : null;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next === "active") refreshProfile().catch(() => {});
    });
    return () => sub.remove();
  }, [refreshProfile]);

  const openPlanPage = async (planId?: string, annual?: boolean) => {
    if (!allowsExternalPurchase(Platform.OS)) return;
    if (!webBase) {
      Alert.alert(t("subscription.no_connection"), t("subscription.no_connection_msg"));
      return;
    }
    const annualParam = annual ? "&ciclo=anual" : "";
    const url = planId ? `${webBase}/assinar?plano=${planId}${annualParam}` : `${webBase}/assinar`;
    setOpeningBrowser(true);
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) await Linking.openURL(url);
      else Alert.alert(t("common.error"), t("subscription.error_browser"));
    } catch {
      Alert.alert(t("common.error"), t("subscription.error_browser"));
    } finally {
      setOpeningBrowser(false);
    }
  };

  const openPortal = async () => {
    if (!allowsExternalPurchase(Platform.OS)) return;
    if (!session?.access_token) {
      Alert.alert(t("common.error"), t("subscription.error_session"));
      return;
    }
    const apiUrl = API_URL;
    setOpeningBrowser(true);
    try {
      const res = await guardedFetch(`${apiUrl}/stripe/create-portal-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        Alert.alert(t("common.error"), data.error ?? t("subscription.error_portal"));
        return;
      }
      const canOpen = await Linking.canOpenURL(data.url);
      if (canOpen) await Linking.openURL(data.url);
      else Alert.alert(t("common.error"), t("subscription.error_browser"));
    } catch {
      Alert.alert(t("common.error"), t("subscription.error_portal"));
    } finally {
      setOpeningBrowser(false);
    }
  };

  const currentPlanLabel = getPlanLabel(currentPlan);

  const managementChips = [
    { icon: "credit-card", label: t("subscription.change_card") },
    { icon: "file-text",   label: t("subscription.see_invoices") },
    { icon: "x-circle",    label: t("common.cancel") },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>{t("subscription.title")}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, rowGap: 16, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={[styles.hero, { backgroundColor: colors.navy, borderRadius: 16, padding: 20 }]}>
          <View style={[styles.heroBadge, { backgroundColor: "rgba(201,168,76,0.15)" }]}>
            <Feather name="award" size={16} color={colors.gold} />
            <Image
              source={require("@/assets/images/logo_light.png")}
              style={{ height: 16, width: 62 }}
              resizeMode="contain"
            />
            <Text style={[styles.heroBadgeText, { color: colors.gold }]}>Pro</Text>
          </View>
          <Text style={styles.heroTitle}>{t("subscription.hero_title")}</Text>
          <Text style={styles.heroSub}>
            {isIOS ? t("subscription.ios_hero_sub_iap") : t("subscription.hero_sub")}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.statusCard, { backgroundColor: "#fff", borderColor: colors.gold, borderWidth: 1, flexDirection: "row", alignItems: "center", columnGap: 12 }]}
          onPress={() => router.push("/corporate-invitations" as any)}
          testID="link-corporate-invitations"
        >
          <Feather name="briefcase" size={20} color={colors.navy} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.navy }}>{t("corporate_invites.entry")}</Text>
            <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("corporate_invites.entry_sub")}</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        </TouchableOpacity>

        {/* Current plan status */}
        <View style={[styles.statusCard, { backgroundColor: "#fff", borderColor: isFree ? colors.border : colors.gold, borderWidth: isFree ? 1 : 2 }]}>
          <View style={styles.statusRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusLabel, { color: colors.mutedForeground }]}>{t("subscription.current_plan")}</Text>
              <Text style={[styles.statusPlan, { color: colors.navy }]}>{currentPlanLabel}</Text>
              {isAnnual && annualPlanExpiresAt ? (
                <Text style={[styles.statusPeriod, { color: colors.mutedForeground }]}>
                  {t("subscription.annual_plan_label")} · {t("subscription.expires_on")}{" "}
                  {new Date(annualPlanExpiresAt).toLocaleDateString()}
                </Text>
              ) : periodEnd ? (
                <Text style={[styles.statusPeriod, { color: colors.mutedForeground }]}>
                  {hasStripeSub ? t("subscription.renews_on") : t("subscription.encerra_em")}{" "}
                  {new Date(periodEnd).toLocaleDateString()}
                </Text>
              ) : null}
              {isCourtesy && courtesyUntil && (
                <Text style={[styles.statusPeriod, { color: colors.mutedForeground }]}>
                  {t("subscription.courtesy_until", { date: new Date(courtesyUntil).toLocaleDateString() })}
                </Text>
              )}
            </View>
            {statusCfg ? (
              <View style={[styles.badge, { backgroundColor: statusCfg.bg }]}>
                <Text style={[styles.badgeText, { color: statusCfg.color }]}>{t(statusCfg.labelKey)}</Text>
              </View>
            ) : (
              <View style={[styles.badge, { backgroundColor: colors.background }]}>
                <Text style={[styles.badgeText, { color: colors.mutedForeground }]}>{t("subscription.free_plan")}</Text>
              </View>
            )}
          </View>

          {isPastDue && (
            <View style={[styles.warningBox, { backgroundColor: "#fef3c7" }]}>
              <Feather name="alert-triangle" size={14} color="#d97706" />
              <Text style={[styles.warningText, { color: "#92400e" }]}>
                {isIOS ? t("subscription.past_due_warning_ios") : t("subscription.past_due_warning")}
              </Text>
            </View>
          )}

          {/* On iOS, the manage/portal button and chips are hidden to comply
              with App Store guideline 3.1.3 (no anti-steering / external
              purchase management without entitlement). A static notice
              tells users where to manage their subscription instead. */}
          {(hasStripeSub || isPastDue) && Platform.OS === "web" && (
            <TouchableOpacity
              style={[styles.manageBtn, { borderColor: colors.border, marginTop: 10 }]}
              onPress={openPortal}
              disabled={openingBrowser}
            >
              {openingBrowser
                ? <ActivityIndicator size="small" color={colors.navy} />
                : <Feather name="settings" size={14} color={colors.navy} />
              }
              <Text style={[styles.manageBtnText, { color: colors.navy }]}>
                {openingBrowser ? t("subscription.opening_portal") : t("subscription.manage_btn")}
              </Text>
            </TouchableOpacity>
          )}
          {(hasStripeSub || isPastDue) && Platform.OS === "web" && (
            <View style={{ marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {managementChips.map(item => (
                <View key={item.label} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.background, borderRadius: 20, borderWidth: 1, borderColor: colors.border }}>
                  <Feather name={item.icon as any} size={11} color={colors.mutedForeground} />
                  <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{item.label}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Static iOS-only notice for users with active/past_due subs.
              No external link, no button — purely informational so it does
              not violate App Store guideline 3.1.3 (anti-steering). */}
          {(hasStripeSub || isPastDue) && Platform.OS !== "web" && (
            <View style={{ marginTop: 10, flexDirection: "row", gap: 8, padding: 10, borderRadius: 8, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}>
              <Feather name="info" size={13} color={colors.mutedForeground} />
              <Text style={{ flex: 1, fontSize: 12, color: colors.mutedForeground, lineHeight: 17 }}>
                {t("subscription.ios_manage_notice")}
              </Text>
            </View>
          )}
        </View>

        <CorporateAccessPanel />
        <GuestBenefitPanel />

        {/* Paid plan cards */}
        <Text style={[styles.sectionTitle, { color: colors.navy }]}>
          {hasActiveSub ? t("subscription.other_plans") : t("subscription.upgrade_title")}
        </Text>

        {/* Billing cycle toggle */}
        {Platform.OS === "web" && hasAnnualPlans && (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: 16, marginTop: 8 }}>
            <View style={{ flexDirection: "row", backgroundColor: colors.background, borderRadius: 100, borderWidth: 1, borderColor: colors.border, padding: 3 }}>
              {(["monthly", "annual"] as const).map(cycle => {
                const isSelected = billingCycle === cycle;
                return (
                  <TouchableOpacity
                    key={cycle}
                    onPress={() => setBillingCycle(cycle)}
                    style={{
                      paddingHorizontal: 22, paddingVertical: 8, borderRadius: 100,
                      backgroundColor: isSelected ? colors.gold : "transparent",
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "700", color: isSelected ? "#fff" : colors.mutedForeground }}>
                      {cycle === "monthly" ? t("subscription.cycle_monthly") : t("subscription.cycle_annual")}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {billingCycle === "annual" && (
              <View style={{ marginLeft: 10, backgroundColor: "#d1fae5", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 }}>
                <Text style={{ fontSize: 11, fontWeight: "800", color: "#059669" }}>
                  {t("subscription.annual_savings_badge")}
                </Text>
              </View>
            )}
          </View>
        )}

        {billingCycle === "annual" && (
          <View style={{
            flexDirection: "row", alignItems: "center", gap: 12,
            marginBottom: 14, padding: 16, borderRadius: 16,
            backgroundColor: "rgba(201,168,76,0.13)",
            borderWidth: 1, borderColor: "rgba(201,168,76,0.48)",
          }}>
            <View style={{
              width: 44, height: 44, borderRadius: 13,
              alignItems: "center", justifyContent: "center",
              backgroundColor: colors.gold,
            }}>
              <Text style={{ color: colors.navy, fontSize: 22, fontWeight: "900" }}>2</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.gold, fontSize: 10, fontWeight: "900", letterSpacing: 1.2, textTransform: "uppercase" }}>
                A melhor escolha para economizar
              </Text>
              <Text style={{ color: colors.navy, fontSize: 16, fontWeight: "900", marginTop: 3 }}>
                Ganhe 2 meses grátis no plano anual
              </Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: 17, marginTop: 3 }}>
                Pague por 10 meses e aproveite 12 meses de acesso completo.
              </Text>
            </View>
          </View>
        )}

        {Platform.OS === "android" ? <AndroidPurchaseNotice /> : isIOS ? (
          <View style={{ gap: 12 }}>
            {hasPendingSync && (
              <View accessibilityRole="alert" style={[styles.infoBox, { flexDirection: "column", alignItems: "stretch", backgroundColor: colors.background, borderColor: colors.gold }]}>
                <Text style={{ color: colors.foreground, fontWeight: "700" }}>{t(currentIosPlan !== "gratuito" ? "subscription.ios_pending_title" : "subscription.ios_verification_title")}</Text>
                <Text style={{ color: colors.mutedForeground, marginTop: 6 }}>{t(currentIosPlan !== "gratuito" ? "subscription.ios_pending_body" : "subscription.ios_verification_body")}</Text>
                <TouchableOpacity accessibilityRole="button" onPress={handleRetrySync}
                  disabled={isSyncing || isPurchasing || isRestoring || isPreparing}
                  style={[styles.selectBtn, { backgroundColor: colors.gold, marginTop: 12 }]}>
                  <Text style={styles.selectBtnText}>{t(isSyncing ? "subscription.ios_syncing" : "subscription.ios_retry_sync")}</Text>
                </TouchableOpacity>
              </View>
            )}
            {rcIsLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={colors.gold} />
                <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>{t("subscription.ios_loading_plans")}</Text>
              </View>
            ) : displayedRcPackages.length === 0 ? (
              <View style={[styles.infoBox, { backgroundColor: `${colors.gold}0A`, borderColor: `${colors.gold}25` }]}>
                <Feather name="info" size={13} color={colors.gold} />
                <Text style={[styles.infoText, { color: colors.mutedForeground }]}>{t("subscription.ios_notice_body")}</Text>
              </View>
            ) : (
              displayedRcPackages.map((pkg) => {
                const planId   = PACKAGE_TO_PLAN[pkg.identifier] ?? pkg.identifier;
                const isActive = currentIosPlan === planId;
                const isPopular = planId === "exclusivo"
                  || pkg.product.title.toLowerCase().includes("exclusive")
                  || pkg.product.title.toLowerCase().includes("exclusivo");
                return (
                  <View
                    key={pkg.identifier}
                    style={[
                      styles.planCard,
                      {
                        backgroundColor: "#fff",
                        borderColor:     isActive ? colors.gold : isPopular ? `${colors.gold}50` : colors.border,
                        borderWidth:     isActive ? 2 : isPopular ? 1.5 : 1,
                      },
                    ]}
                  >
                    {isPopular && !isActive && (
                      <View style={[styles.popularBadge, { backgroundColor: colors.gold }]}>
                        <Text style={styles.popularText}>MAIS ESCOLHIDO</Text>
                      </View>
                    )}
                    {isActive && (
                      <View style={[styles.popularBadge, { backgroundColor: "#059669" }]}>
                        <Text style={styles.popularText}>{t("subscription.current_plan_badge")}</Text>
                      </View>
                    )}
                    <View style={styles.planHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.planName, { color: colors.navy }]}>{pkg.product.title}</Text>
                        <Text style={[styles.planSub, { color: colors.mutedForeground }]}>{t("subscription.cycle_monthly")}</Text>
                      </View>
                      <Text style={[styles.planPrice, { color: colors.gold }]}>{pkg.product.priceString}</Text>
                    </View>
                    {isActive ? (
                      <View style={[styles.currentBtn, { backgroundColor: `${colors.gold}12`, borderColor: `${colors.gold}30` }]}>
                        <Feather name="check-circle" size={14} color={colors.gold} />
                        <Text style={[styles.currentBtnText, { color: colors.gold }]}>{t("subscription.current_badge")}</Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={[styles.selectBtn, { backgroundColor: isPopular ? colors.gold : colors.navy }]}
                        onPress={() => handleIosPurchase(pkg)}
                        disabled={isPurchasing || isRestoring || isSyncing || isPreparing || hasPendingSync}
                        activeOpacity={0.82}
                      >
                        {isPurchasing ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Text style={styles.selectBtnText}>
                            {t("subscription.ios_subscribe_btn", { price: pkg.product.priceString })}
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
            <TouchableOpacity
              onPress={handleIosRestore}
              disabled={isRestoring || isPurchasing || isSyncing || isPreparing}
              style={{ alignItems: "center", paddingVertical: 8 }}
            >
              <Text style={{ fontSize: 13, color: colors.mutedForeground, textDecorationLine: "underline" }}>
                {isRestoring ? t("subscription.ios_purchasing") : t("subscription.ios_restore_btn")}
              </Text>
            </TouchableOpacity>
          </View>
        ) : plansLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.gold} />
            <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>{t("subscription.loading_plans")}</Text>
          </View>
        ) : (
          displayedPaidPlans.map((plan) => {
            const isActive       = plan.id === currentPlan;
            const isPopular      = plan.id === "empresa"
              || plan.name.toLowerCase().includes("exclusive")
              || plan.price_cents === 37500;
            const price          = formatPlanPrice(plan);
            const originalPrice  = formatOriginalPrice(plan);
            const discount       = calcDiscount(plan);
            const generalFeatures = plan.features.filter(f => !f.startsWith("mercado:"));

            const annualOptions = getAnnualPlanOptions(plan);
            const primaryAnnual = annualOptions[0];
            const isAnnual = billingCycle === "annual" && !!primaryAnnual;
            const displayPrice = isAnnual && primaryAnnual
              ? { main: formatCents(primaryAnnual.priceCents), period: primaryAnnual.period }
              : price;
            const displayOrig = isAnnual ? null : originalPrice;
            const displayDiscount = isAnnual ? null : discount;
            const annualTotalStr = primaryAnnual
              ? formatCents(primaryAnnual.mode === "onetime" ? primaryAnnual.priceCents : primaryAnnual.priceCents * 12)
              : "";

            return (
              <View
                key={plan.id}
                style={[
                  styles.planCard,
                  {
                    backgroundColor: "#fff",
                    borderColor: isActive ? colors.gold : isPopular ? `${colors.gold}50` : colors.border,
                    borderWidth: isActive ? 2 : isPopular ? 1.5 : 1,
                  },
                ]}
              >
                {isPopular && !isActive && (
                  <View style={[styles.popularBadge, { backgroundColor: colors.gold }]}>
                    <Text style={styles.popularText}>{t("subscription.popular_badge")}</Text>
                  </View>
                )}
                {isActive && (
                  <View style={[styles.popularBadge, { backgroundColor: "#059669" }]}>
                    <Text style={styles.popularText}>{t("subscription.current_plan_badge")}</Text>
                  </View>
                )}

                <View style={styles.planHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.planName, { color: colors.navy }]}>{plan.name}</Text>
                    <Text style={[styles.planSub, { color: colors.mutedForeground }]}>{plan.subtitle}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    {displayOrig && (
                      <Text style={{ fontSize: 12, color: colors.mutedForeground, textDecorationLine: "line-through" }}>
                        {t("subscription.from_prefix")} {displayOrig}
                      </Text>
                    )}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={[styles.planPrice, { color: colors.gold }]}>{displayPrice.main}</Text>
                      {displayDiscount && (
                        <View style={{ backgroundColor: "#d1fae5", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10, fontWeight: "800", color: "#065f46" }}>-{displayDiscount}%</Text>
                        </View>
                      )}
                    </View>
                    {displayPrice.period && (
                      <Text style={[styles.planPeriod, { color: colors.mutedForeground }]}>
                        {displayOrig ? `${t("subscription.by_prefix")} ${displayPrice.main}` : ""}{displayPrice.period}
                      </Text>
                    )}
                    {isAnnual && (
                      <Text style={{ fontSize: 11, color: colors.gold, opacity: 0.75, marginTop: 2, fontWeight: "600" }}>
                        Total anual: {annualTotalStr}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={{
                  flexDirection: "row", alignItems: "center", alignSelf: "flex-start",
                  gap: 8, marginTop: 12, paddingHorizontal: 11, paddingVertical: 8,
                  borderRadius: 10, backgroundColor: "rgba(201,168,76,0.14)",
                  borderWidth: 1, borderColor: "rgba(201,168,76,0.45)",
                }}>
                  <View style={{ width: 23, height: 23, borderRadius: 7, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center" }}>
                    <Feather name="zap" size={12} color={colors.navy} />
                  </View>
                  <Text style={{ color: colors.gold, fontSize: 19, fontWeight: "900" }}>{plan.ai_search_credits ?? 0}</Text>
                  <Text style={{ color: colors.navy, fontSize: 12, fontWeight: "800" }}>créditos de IA / mês</Text>
                </View>

                {plan.description && (
                  <Text style={{ fontSize: 13, color: colors.mutedForeground, lineHeight: 19, fontStyle: "italic" }}>
                    {plan.description}
                  </Text>
                )}

                {generalFeatures.length > 0 && (
                  <View style={styles.features}>
                    {generalFeatures.map((f) => (
                      <View key={f} style={styles.featureRow}>
                        <Feather name="check" size={13} color={colors.gold} />
                        <Text style={[styles.featureText, { color: colors.foreground }]}>{f}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {isActive ? (
                  <View style={[styles.currentBtn, { backgroundColor: `${colors.gold}12`, borderColor: `${colors.gold}30` }]}>
                    <Feather name="check-circle" size={14} color={colors.gold} />
                    <Text style={[styles.currentBtnText, { color: colors.gold }]}>{t("subscription.current_badge")}</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.selectBtn, { backgroundColor: isPopular ? colors.gold : colors.navy }]}
                     onPress={() => primaryAnnual?.checkoutAvailable && openPlanPage(plan.id, isAnnual)}
                     disabled={openingBrowser || (isAnnual && !primaryAnnual?.checkoutAvailable)}
                    activeOpacity={0.82}
                  >
                    {openingBrowser ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Feather name="external-link" size={14} color="#fff" />
                        <Text style={styles.selectBtnText}>
                          {isAnnual
                            ? t("subscription.subscribe_annual", { name: plan.name })
                             : t("subscription.subscribe_plan", { name: plan.name })}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}

        {/* Free plan — discrete, at the bottom */}
        {freePlan && isFree && (
          <View style={[styles.freePlanHint, { borderColor: colors.border }]}>
            <Feather name="check-circle" size={14} color={colors.mutedForeground} />
            <Text style={[styles.freePlanText, { color: colors.mutedForeground }]}>
              {t("subscription.free_plan_hint", { name: freePlan.name, subtitle: freePlan.subtitle })}
            </Text>
          </View>
        )}

        {/* Info note — hidden on iOS (Stripe mention not allowed) */}
        {Platform.OS === "web" && (
          <View style={[styles.infoBox, { backgroundColor: `${colors.gold}0A`, borderColor: `${colors.gold}25` }]}>
            <Feather name="lock" size={13} color={colors.gold} />
            <Text style={[styles.infoText, { color: colors.mutedForeground }]}>
              {t("subscription.info_text")}
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1 },
  header:         { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle:    { fontSize: 20, fontWeight: "700" },

  hero:           { gap: 10 },
  heroBadge:      { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 100 },
  heroBadgeText:  { fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  heroTitle:      { fontSize: 20, fontWeight: "900", color: "#fff", lineHeight: 28 },
  heroSub:        { fontSize: 12, color: "rgba(255,255,255,0.55)", lineHeight: 18 },

  statusCard:     { borderRadius: 14, padding: 16, gap: 10, backgroundColor: "#fff" },
  statusRow:      { flexDirection: "row", alignItems: "flex-start" },
  statusLabel:    { fontSize: 11, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 4 },
  statusPlan:     { fontSize: 22, fontWeight: "900" },
  statusPeriod:   { fontSize: 12, marginTop: 4 },
  badge:          { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 100 },
  badgeText:      { fontSize: 12, fontWeight: "700" },
  warningBox:     { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 8, padding: 10 },
  warningText:    { fontSize: 12, flex: 1, lineHeight: 18 },
  manageBtn:      { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 8, padding: 12, justifyContent: "center" },
  manageBtnText:  { fontSize: 14, fontWeight: "600" },

  sectionTitle:   { fontSize: 17, fontWeight: "800", marginTop: 4 },

  loadingBox:     { alignItems: "center", paddingVertical: 32, gap: 10 },
  loadingText:    { fontSize: 13 },

  planCard:       { borderRadius: 14, padding: 16, gap: 12, overflow: "visible" },
  popularBadge:   { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20, marginBottom: -4 },
  popularText:    { color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  planHeader:     { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  planName:       { fontSize: 18, fontWeight: "800" },
  planSub:        { fontSize: 12, marginTop: 2, lineHeight: 17 },
  planPrice:      { fontSize: 20, fontWeight: "900" },
  planPeriod:     { fontSize: 12, marginTop: 1 },
  features:       { gap: 7 },
  featureRow:     { flexDirection: "row", alignItems: "center", gap: 8 },
  featureText:    { fontSize: 13 },
  currentBtn:     { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, justifyContent: "center" },
  currentBtnText: { fontSize: 14, fontWeight: "700" },
  selectBtn:      { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "stretch", justifyContent: "center", paddingVertical: 14, borderRadius: 10 },
  selectBtnText:  { fontSize: 15, fontWeight: "700", color: "#fff" },

  freePlanHint:   { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 10, padding: 12 },
  freePlanText:   { fontSize: 13, flex: 1, lineHeight: 18 },

  infoBox:        { flexDirection: "row", gap: 10, borderWidth: 1, borderRadius: 10, padding: 12 },
  infoText:       { flex: 1, fontSize: 12, lineHeight: 18 },
});
