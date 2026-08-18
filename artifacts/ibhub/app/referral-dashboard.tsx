import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { supabase } from "@/context/AuthContext";
import { API_URL } from "@/constants/backendConfig";
import { getCachedSession } from "@/services/api/_session";
import { useTranslation } from "react-i18next";

type StatusLabel = "gratuito" | "ativo" | "trial" | "cancelado" | "vencido" | "em_atraso";

const STATUS_COLORS: Record<StatusLabel, string> = {
  ativo:     "#16a34a",
  trial:     "#1d4ed8",
  em_atraso: "#92400e",
  cancelado: "#991b1b",
  vencido:   "#92400e",
  gratuito:  "#6b7280",
};

const STATUS_BG: Record<StatusLabel, string> = {
  ativo:     "#dcfce7",
  trial:     "#dbeafe",
  em_atraso: "#fef9c3",
  cancelado: "#fee2e2",
  vencido:   "#fef9c3",
  gratuito:  "#f3f4f6",
};

interface Referral {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  plan_name: string;
  price_cents: number;
  status: StatusLabel;
}

interface Dashboard {
  referral_code: string | null;
  rank_position: number | null;
  total_signups: number;
  total_active: number;
  total_paid: number;
  referrals: Referral[];
}

function fmtDate(iso: string): string {
  try { return new Date(iso).toLocaleDateString("pt-BR"); } catch { return iso; }
}

function fmtBRL(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

async function checkRepresentativeRole(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from("user_badges")
    .select("id")
    .eq("user_id", userId)
    .in("badge_key", ["representante", "embaixador"])
    .limit(1)
    .maybeSingle();
  return !!data;
}

async function fetchDashboard(): Promise<Dashboard> {
  const session = await getCachedSession();
  const token = session?.access_token ?? "";
  const res = await fetch(`${API_URL}/referrals/dashboard`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error((j as { error?: string }).error ?? "Erro ao carregar painel");
  }
  return res.json();
}

export default function ReferralDashboardScreen() {
  const colors  = useColors();
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useTranslation();

  const [hasRole, setHasRole]     = useState<boolean | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = insets.bottom + 24;
  const navy = colors.navy;

  const load = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [admin, rep] = await Promise.all([
        supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle().then(r => !!(r.data as { is_admin?: boolean } | null)?.is_admin),
        checkRepresentativeRole(user.id),
      ]);
      const allowed = admin || rep;
      setHasRole(allowed);
      if (!allowed) return;
      const data = await fetchDashboard();
      setDashboard(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("referral_dashboard.err_connection"));
    }
  }, [user?.id]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const inviteLink = dashboard?.referral_code
    ? `https://www.ibhub.com.br/cadastro?ref=${dashboard.referral_code}`
    : null;

  const STATUS_LABELS: Record<StatusLabel, string> = {
    ativo:     t("referral_dashboard.status_ativo"),
    trial:     t("referral_dashboard.status_trial"),
    em_atraso: t("referral_dashboard.status_em_atraso"),
    cancelado: t("referral_dashboard.status_cancelado"),
    vencido:   t("referral_dashboard.status_vencido"),
    gratuito:  t("referral_dashboard.status_gratuito"),
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: navy, paddingTop: topPad }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("referral_dashboard.title")}</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.center}>
          <ActivityIndicator color={colors.gold} size="large" />
        </View>
      </View>
    );
  }

  if (hasRole === false) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: navy, paddingTop: topPad }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("referral_dashboard.exclusive_title")}</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.center}>
          <Text style={{ fontSize: 56, marginBottom: 16 }}>🔒</Text>
          <Text style={[styles.accessTitle, { color: colors.foreground }]}>{t("referral_dashboard.access_restricted")}</Text>
          <Text style={[styles.accessSub, { color: colors.mutedForeground }]}>
            {t("referral_dashboard.access_desc")}
          </Text>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: navy, paddingTop: topPad }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Feather name="arrow-left" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("referral_dashboard.title")}</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.center}>
          <Text style={{ color: "#dc2626", fontWeight: "700", textAlign: "center", paddingHorizontal: 32 }}>{error}</Text>
          <TouchableOpacity onPress={() => { setError(null); setLoading(true); load().finally(() => setLoading(false)); }} style={[styles.retryBtn, { backgroundColor: colors.gold }]}>
            <Text style={{ color: "#fff", fontWeight: "700" }}>{t("referral_dashboard.retry")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const referrals = dashboard?.referrals ?? [];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: navy, paddingTop: topPad }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>🎖️ {t("referral_dashboard.title")}</Text>
          <Text style={styles.headerSub}>{t("referral_dashboard.role_label")}</Text>
        </View>
        <View style={{ width: 44 }} />
      </View>

      <FlatList
        data={referrals}
        keyExtractor={item => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingBottom: bottomPad }}
        ListHeaderComponent={() => (
          <View>
            {/* Referral code card */}
            {dashboard?.referral_code && (
              <View style={[styles.codeCard, { backgroundColor: navy }]}>
                <Text style={styles.codeLabel}>{t("referral_dashboard.code_label")}</Text>
                <Text style={[styles.codeValue, { color: colors.gold }]}>{dashboard.referral_code}</Text>
                {inviteLink && (
                  <Text style={styles.codeLinkText}>{inviteLink}</Text>
                )}
                <View style={styles.codeActions}>
                  <TouchableOpacity
                    style={[styles.codeBtn, { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.25)" }]}
                    onPress={async () => {
                      await Clipboard.setStringAsync(dashboard.referral_code!);
                      Alert.alert(t("referral_dashboard.copied_title"), t("referral_dashboard.copied_msg"));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t("referral_dashboard.copy_code")}
                  >
                    <Feather name="copy" size={14} color={colors.gold} />
                    <Text style={[styles.codeBtnText, { color: colors.gold }]}>{t("referral_dashboard.copy_code")}</Text>
                  </TouchableOpacity>
                  {inviteLink && (
                    <TouchableOpacity
                      style={[styles.codeBtn, { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.25)" }]}
                      onPress={() =>
                        Share.share({
                          message: t("referral_dashboard.share_message", { link: inviteLink }),
                          url: inviteLink,
                          title: t("referral_dashboard.share_title"),
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={t("referral_dashboard.share")}
                    >
                      <Feather name="share-2" size={14} color="#fff" />
                      <Text style={[styles.codeBtnText, { color: "#fff" }]}>{t("referral_dashboard.share")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            {/* Summary cards */}
            <View style={styles.summaryRow}>
              <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.summaryValue, { color: navy }]}>{dashboard?.total_signups ?? 0}</Text>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>{t("referral_dashboard.signups")}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.summaryValue, { color: "#16a34a" }]}>{dashboard?.total_paid ?? 0}</Text>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>{t("referral_dashboard.paid")}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.summaryValue, { color: "#1d4ed8" }]}>{dashboard?.total_active ?? 0}</Text>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>{t("referral_dashboard.active")}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.summaryValue, { color: colors.gold }]}>
                  {dashboard?.rank_position ? `${dashboard.rank_position}º` : "—"}
                </Text>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>{t("referral_dashboard.ranking")}</Text>
              </View>
            </View>

            {/* Rank callout */}
            {dashboard?.rank_position && (
              <View style={[styles.rankBanner, { backgroundColor: colors.gold + "18", borderColor: colors.gold + "60" }]}>
                <Text style={{ fontSize: 22 }}>🏆</Text>
                <Text style={[styles.rankText, { color: navy }]}>
                  {t("referral_dashboard.rank_position", { pos: dashboard.rank_position })}
                </Text>
              </View>
            )}

            {/* Section title */}
            {referrals.length > 0 && (
              <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>{t("referral_dashboard.referrals_section")}</Text>
            )}
          </View>
        )}
        ListEmptyComponent={() => (
          <View style={styles.emptyWrap}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🎁</Text>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{t("referral_dashboard.empty_title")}</Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
              {t("referral_dashboard.empty_sub")}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderTopColor: colors.border }]}>
            <Avatar
              uri={item.avatar_url}
              name={item.full_name ?? "?"}
              size={40}
            />
            <View style={styles.rowInfo}>
              <Text style={[styles.rowName, { color: colors.foreground }]} numberOfLines={1}>
                {item.full_name ?? "—"}
              </Text>
              <Text style={[styles.rowSub, { color: colors.mutedForeground }]}>
                {item.plan_name} · {fmtDate(item.created_at)}
              </Text>
            </View>
            <View style={styles.rowRight}>
              <Text style={[styles.rowPrice, { color: colors.foreground }]}>
                {item.price_cents > 0 ? fmtBRL(item.price_cents) : "—"}
              </Text>
              <View style={[styles.statusPill, { backgroundColor: STATUS_BG[item.status] }]}>
                <Text style={[styles.statusText, { color: STATUS_COLORS[item.status] }]}>
                  {STATUS_LABELS[item.status]}
                </Text>
              </View>
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1 },
  center:       { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },

  header:       { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12 },
  backBtn:      { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle:  { fontSize: 17, fontWeight: "800", color: "#fff" },
  headerSub:    { fontSize: 11, color: "rgba(255,255,255,0.6)", marginTop: 2 },

  codeCard:     { margin: 16, borderRadius: 16, padding: 20, alignItems: "center" },
  codeLabel:    { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.5)", letterSpacing: 1.2, marginBottom: 8 },
  codeValue:    { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 28, fontWeight: "900", letterSpacing: 6 },
  codeLinkText: { fontSize: 11, color: "rgba(255,255,255,0.4)", marginTop: 8, maxWidth: 280 },
  codeActions:  { flexDirection: "row", gap: 10, marginTop: 16 },
  codeBtn:      { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  codeBtnText:  { fontSize: 13, fontWeight: "700" },

  summaryRow:   { flexDirection: "row", paddingHorizontal: 12, gap: 10, marginBottom: 12 },
  summaryCard:  { flex: 1, borderRadius: 12, borderWidth: 1, paddingVertical: 14, alignItems: "center" },
  summaryValue: { fontSize: 24, fontWeight: "800" },
  summaryLabel: { fontSize: 10, fontWeight: "600", marginTop: 2, textAlign: "center" },

  rankBanner:   { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginBottom: 16, borderWidth: 1, borderRadius: 12, padding: 14 },
  rankText:     { flex: 1, fontSize: 14, fontWeight: "700" },

  sectionTitle: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase", paddingHorizontal: 16, marginBottom: 4 },

  row:          { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
  rowInfo:      { flex: 1, minWidth: 0 },
  rowName:      { fontSize: 14, fontWeight: "700" },
  rowSub:       { fontSize: 12, marginTop: 2 },
  rowRight:     { alignItems: "flex-end", gap: 4 },
  rowPrice:     { fontSize: 12, fontWeight: "700" },
  statusPill:   { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  statusText:   { fontSize: 10, fontWeight: "700" },

  retryBtn:     { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, borderRadius: 8 },

  accessTitle:  { fontSize: 20, fontWeight: "800", textAlign: "center", marginBottom: 12 },
  accessSub:    { fontSize: 14, textAlign: "center", lineHeight: 22, paddingHorizontal: 16 },

  emptyWrap:    { alignItems: "center", paddingTop: 48, paddingHorizontal: 32 },
  emptyTitle:   { fontSize: 18, fontWeight: "700", marginBottom: 8 },
  emptySub:     { fontSize: 14, textAlign: "center", lineHeight: 21 },
});
