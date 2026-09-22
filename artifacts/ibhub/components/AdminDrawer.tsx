import React, { useEffect, useRef } from "react";
import {
  Alert,
  Animated,
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Feather } from "@/components/ui/Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { API_URL } from "@/constants/backendConfig";

const DRAWER_W = 260;
const NAVY     = "#0d1b2a";
const GOLD     = "#c9a84c";
const MUTED    = "#6688aa";
const ACTIVE   = "#162232";

interface Props {
  visible: boolean;
  onClose: () => void;
  activeRoute: string;
}

interface AdminItem {
  icon: string;
  labelKey: string;
  fallback: string;
  permission: string;
  route?: string;
  webPath?: string;
  external?: boolean;
  globalOnly?: boolean;
}

export default function AdminDrawer({ visible, onClose, activeRoute }: Props) {
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const { hasPermission, is_super_admin } = useAdminAccess();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const slideX = useRef(new Animated.Value(-DRAWER_W)).current;

  const SECTIONS: Array<{ titleKey: string; items: AdminItem[] }> = [
    {
      titleKey: "admin_drawer.section_overview",
      items: [
        { icon: "grid"         as const, labelKey: "admin_drawer.item_dashboard",      fallback: "Painel", route: "/admin", permission: "admin.dashboard" },
        { icon: "activity"     as const, labelKey: "admin_drawer.item_logs",           fallback: "Logs de atividade", route: "/admin/logs", permission: "admin.logs" },
      ],
    },
    {
      titleKey: "admin_drawer.section_content",
      items: [
        { icon: "film"         as const, labelKey: "admin_drawer.item_moments",        fallback: "Momentos", route: "/admin/momentos", permission: "admin.momentos" },
        { icon: "calendar"     as const, labelKey: "admin_drawer.item_events",         fallback: "Eventos", route: "/admin/eventos", permission: "admin.eventos" },
        { icon: "shopping-bag" as const, labelKey: "admin_drawer.item_marketplace",    fallback: "Marketplace", route: "/admin/marketplace", permission: "admin.marketplace" },
        { icon: "bar-chart-2"  as const, labelKey: "admin_drawer.item_market",         fallback: "Mercado", route: "/admin/slides-mercado", permission: "admin.market" },
        { icon: "layers"       as const, labelKey: "admin_drawer.item_slides",         fallback: "Slides", route: "/admin/presentation-slides", permission: "admin.presentation_slides" },
        { icon: "shield"       as const, labelKey: "admin_drawer.item_moderation",     fallback: "Moderação", route: "/admin/moderacao", permission: "admin.moderation" },
        { icon: "award"        as const, labelKey: "admin_drawer.item_wine_reviews",   fallback: "Avaliações de vinhos", route: "/admin/wine-import", permission: "admin.wine_import" },
        { icon: "radio"        as const, labelKey: "admin_drawer.item_companies_feed", fallback: "Feed de empresas", webPath: "/admin/empresas-feed", permission: "admin.companies_feed", external: true },
        { icon: "file-text"    as const, labelKey: "admin_drawer.item_articles",       fallback: "Artigos", webPath: "/admin/artigos", permission: "admin.articles", external: true },
        { icon: "bookmark"     as const, labelKey: "admin_drawer.item_publications",   fallback: "Publicações", webPath: "/admin/publicacoes", permission: "admin.publications", external: true },
        { icon: "send"         as const, labelKey: "admin_drawer.item_campaigns",      fallback: "Campanhas", webPath: "/admin/campanhas", permission: "admin.campaigns", external: true },
        { icon: "trending-up"  as const, labelKey: "admin_drawer.item_analytics",     fallback: "Analytics de páginas", webPath: "/admin/analytics-pages", permission: "admin.campaigns", external: true },
      ],
    },
    {
      titleKey: "admin_drawer.section_users",
      items: [
        { icon: "users"        as const, labelKey: "admin_drawer.item_crm",            fallback: "CRM de usuários", route: "/admin/crm", permission: "admin.crm_users" },
        { icon: "credit-card"  as const, labelKey: "admin_drawer.item_finance",        fallback: "Financeiro", route: "/admin/financeiro", permission: "finance.read" },
        { icon: "package"      as const, labelKey: "admin_drawer.item_plan_builder",   fallback: "Planos", route: "/admin/plan-builder", permission: "admin.plan_builder" },
        { icon: "calendar"     as const, labelKey: "admin_drawer.item_event_registrations", fallback: "Inscrições de eventos", webPath: "/admin/inscricoes-evento", permission: "admin.event_registrations", external: true },
        { icon: "briefcase"    as const, labelKey: "admin_drawer.item_company_crm",   fallback: "CRM de empresas", webPath: "/admin/empresas-crm", permission: "admin.crm_companies", external: true },
        { icon: "award"        as const, labelKey: "admin_drawer.item_badges",        fallback: "Badges", webPath: "/admin/badges", permission: "admin.badges", external: true },
        { icon: "link"         as const, labelKey: "admin_drawer.item_referrals",     fallback: "Indicações", webPath: "/admin/indicacoes", permission: "admin.referrals", external: true },
        { icon: "users"        as const, labelKey: "admin_drawer.item_enterprise_leads", fallback: "Interesses EMPRESARIAL", webPath: "/admin/interesses-empresarial", permission: "admin.enterprise_leads", external: true },
      ],
    },
    {
      titleKey: "admin_drawer.section_ai",
      items: [
        { icon: "cpu"          as const, labelKey: "admin_drawer.item_market_ai",      fallback: "IA de Mercado", route: "/admin/market-ai", permission: "admin.market_ai" },
        { icon: "zap"          as const, labelKey: "admin_drawer.item_ai_credits",     fallback: "Créditos de IA", route: "/admin/ai-credits", permission: "admin.market_ai_credits" },
        { icon: "shield"       as const, labelKey: "admin_drawer.item_ai_audit",       fallback: "Auditoria da IA", route: "/admin/ai-audit", permission: "admin.market_ai_audit" },
        { icon: "message-square" as const, labelKey: "admin_drawer.item_ai_feedback",  fallback: "Feedback da IA", route: "/admin/ai-feedback", permission: "admin.market_ai_feedback" },
      ],
    },
    {
      titleKey: "admin_drawer.section_system",
      items: [
        { icon: "send"         as const, labelKey: "admin_drawer.item_communications", fallback: "Comunicação", route: "/admin/comunicacao", permission: "admin.communication" },
        { icon: "user-check"   as const, labelKey: "admin_drawer.item_admins",         fallback: "Administradores", route: "/admin/admins", permission: "admin.admins", globalOnly: true },
        { icon: "settings"     as const, labelKey: "admin_drawer.item_settings",       fallback: "Configurações", route: "/admin/configuracoes", permission: "admin.settings" },
      ],
    },
  ];

  useEffect(() => {
    Animated.spring(slideX, {
      toValue: visible ? 0 : -DRAWER_W,
      friction: 8,
      tension: 80,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [visible]);

  if (!visible) return null;

  const isGlobalAdmin = Boolean(profile?.is_admin || is_super_admin);
  const webBase = API_URL.replace(/\/api\/?$/, "").replace(/\/+$/, "");
  const visibleSections = isGlobalAdmin
    ? SECTIONS
    : SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter((item) => !item.globalOnly && hasPermission(item.permission)),
      })).filter((section) => section.items.length > 0);

  const go = (item: AdminItem) => {
    onClose();
    setTimeout(() => {
      if (item.external && item.webPath) {
        Linking.openURL(`${webBase}${item.webPath}`).catch(() => {
          Alert.alert(t("admin_drawer.coming_soon_title"), t("admin_drawer.coming_soon_msg"));
        });
      } else if (item.route) {
        router.push(item.route as any);
      } else {
        Alert.alert(t("admin_drawer.coming_soon_title"), t("admin_drawer.coming_soon_msg"));
      }
    }, 60);
  };

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 0 : insets.bottom;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.panel,
          {
            paddingTop: topPad + 16,
            paddingBottom: bottomPad + 16,
            transform: Platform.OS !== "web" ? [{ translateX: slideX }] : undefined,
          },
        ]}
      >
        {/* Header */}
        <View style={styles.dHeader}>
          <View style={styles.logoRow}>
            <Image
              source={require("@/assets/images/logo_light.png")}
              style={{ height: 26, width: 100 }}
              resizeMode="contain"
            />
            <View style={styles.adminBadge}>
              <Text style={styles.adminBadgeText}>{t("admin_drawer.admin_badge")}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Feather name="x" size={20} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Scrollable menu */}
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {visibleSections.map((sec) => (
            <View key={sec.titleKey} style={styles.secWrap}>
              <Text style={styles.secTitle}>{t(sec.titleKey)}</Text>
              {sec.items.map((item) => {
                const isActive = Boolean(item.route && activeRoute === item.route);
                return (
                  <TouchableOpacity
                    key={item.labelKey}
                    style={[styles.menuItem, isActive && styles.menuItemActive]}
                    onPress={() => go(item)}
                    activeOpacity={0.7}
                  >
                    <Feather name={item.icon} size={16} color={isActive ? GOLD : MUTED} />
                    <Text style={[styles.menuLabel, isActive && styles.menuLabelActive]}>
                      {t(item.labelKey, item.fallback)}
                    </Text>
                    {item.external && <Feather name="external-link" size={13} color={MUTED} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </ScrollView>

        {/* Footer */}
        <View style={styles.dFooter}>
          <TouchableOpacity
            style={styles.footerBtn}
            onPress={() => { onClose(); setTimeout(() => router.replace("/(tabs)"), 60); }}
          >
            <Feather name="smartphone" size={15} color={MUTED} />
            <Text style={styles.footerText}>{t("admin_drawer.back_to_app")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.footerBtn}
            onPress={() => { onClose(); setTimeout(signOut, 60); }}
          >
            <Feather name="log-out" size={15} color="#ef4444" />
            <Text style={[styles.footerText, { color: "#ef4444" }]}>{t("admin_drawer.sign_out")}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop:          { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)" },
  panel:             { position: "absolute", top: 0, left: 0, bottom: 0, width: DRAWER_W, backgroundColor: NAVY },
  dHeader:           { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#1e3048", marginBottom: 8 },
  logoRow:           { flexDirection: "row", alignItems: "center", gap: 8 },
  logoText:          { color: "#fff", fontSize: 16, fontWeight: "800", letterSpacing: 0.5 },
  adminBadge:        { backgroundColor: GOLD, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  adminBadgeText:    { color: "#fff", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  secWrap:           { marginBottom: 4 },
  secTitle:          { color: MUTED, fontSize: 10, fontWeight: "700", letterSpacing: 0.9, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  menuItem:          { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  menuItemActive:    { backgroundColor: ACTIVE },
  menuLabel:         { color: "#bbc8dc", fontSize: 14 },
  menuLabelActive:   { color: "#fff", fontWeight: "600" },
  dFooter:           { borderTopWidth: 1, borderTopColor: "#1e3048", paddingTop: 10, paddingHorizontal: 16 },
  footerBtn:         { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11 },
  footerText:        { color: MUTED, fontSize: 14 },
});
