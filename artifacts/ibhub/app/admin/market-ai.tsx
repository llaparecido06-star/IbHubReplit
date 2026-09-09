import React, { useCallback, useEffect, useState, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import AdminDrawer from "@/components/AdminDrawer";
import { useColors } from "@/hooks/useColors";
import {
  fetchMarketAiAdminStats,
  fetchMarketAiAdminSessions,
  fetchMarketAiAuditSession,
  MarketAiAdminStats,
  MarketAiAdminSession,
  MarketAiAuditSessionDetail,
} from "@/services/ai-admin-api";
import { KeyboardAwareScrollView as KeyboardAwareScrollViewCompat } from "react-native-keyboard-controller";

function formatDate(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "2-digit",
    hour: "2-digit", minute: "2-digit"
  });
}

export default function AdminMarketAiScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [stats, setStats] = useState<MarketAiAdminStats | null>(null);
  const [sessions, setSessions] = useState<MarketAiAdminSession[]>([]);
  const [audience, setAudience] = useState<"all" | "clients" | "admins">("all");
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<MarketAiAuditSessionDetail | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [statsRes, sessRes] = await Promise.all([
        fetchMarketAiAdminStats(),
        fetchMarketAiAdminSessions(audience, 50, 0),
      ]);
      setStats(statsRes);
      setSessions(sessRes.sessions);
      setTotal(sessRes.total);
    } catch (e: any) {
      setError(e?.message ?? "Erro ao carregar IA de Mercado");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [audience]);

  useEffect(() => {
    loadData(false);
  }, [audience, loadData]);

  const handleSelectSession = async (id: string) => {
    setSelectedSessionId(id);
    setDetailLoading(true);
    setDetail(null);
    try {
      const data = await fetchMarketAiAuditSession(id);
      setDetail(data);
    } catch (e: any) {
      Alert.alert("Erro", e?.message ?? "Erro ao carregar detalhes");
      setSelectedSessionId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore || sessions.length >= total) return;
    setLoadingMore(true);
    try {
      const result = await fetchMarketAiAdminSessions(audience, 50, sessions.length);
      setSessions(current => [...current, ...result.sessions.filter(item => !current.some(existing => existing.id === item.id))]);
      setTotal(result.total);
    } catch (error: any) {
      Alert.alert("Erro", error?.message ?? "Não foi possível carregar mais conversas.");
    } finally {
      setLoadingMore(false);
    }
  };

  const topPad = Platform.OS === "web" ? 0 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)}>
          <Feather name="menu" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>IA de Mercado</Text>
        <TouchableOpacity onPress={() => loadData(true)}>
          <Feather name="refresh-cw" size={22} color={colors.navy} />
        </TouchableOpacity>
      </View>

      {!selectedSessionId ? (
        <KeyboardAwareScrollViewCompat style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 20 }}>
          
          {stats && (
            <View style={styles.kpiGrid}>
              <View style={[styles.kpiCard, { borderColor: colors.border }]}>
                <Text style={styles.kpiLabel}>Sessões</Text>
                <Text style={[styles.kpiValue, { color: colors.navy }]}>{stats.totals.sessions}</Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: colors.border }]}>
                <Text style={styles.kpiLabel}>Mensagens</Text>
                <Text style={[styles.kpiValue, { color: "#c9a84c" }]}>{stats.totals.messages}</Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: colors.border }]}>
                <Text style={styles.kpiLabel}>Usuários</Text>
                <Text style={[styles.kpiValue, { color: "#10b981" }]}>{stats.totals.users}</Text>
              </View>
            </View>
          )}
          
          <View style={styles.filtersRow}>
            {(["all", "clients", "admins"] as const).map((a) => (
              <TouchableOpacity 
                key={a} 
                onPress={() => setAudience(a)} 
                style={[
                  styles.filterBtn, 
                  { borderColor: colors.border, backgroundColor: audience === a ? "#c9a84c15" : "#fff" },
                  audience === a && { borderColor: "#c9a84c" }
                ]}
              >
                <Text style={{ fontSize: 12, color: audience === a ? "#c9a84c" : colors.mutedForeground, fontWeight: "600" }}>
                  {a === "all" ? "Todos" : a === "clients" ? "Clientes" : "Admins"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#c9a84c" style={{ marginTop: 40 }} />
          ) : error ? (
            <Text style={{ color: "#ef4444", textAlign: "center", marginTop: 40 }}>{error}</Text>
          ) : sessions.length === 0 ? (
            <Text style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 40 }}>Nenhuma sessão encontrada.</Text>
          ) : (
            <View style={{ gap: 12 }}>
              {sessions.map((s) => (
                <TouchableOpacity 
                  key={s.id} 
                  activeOpacity={0.7} 
                  onPress={() => handleSelectSession(s.id)}
                  style={[styles.card, { borderColor: colors.border }]}
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { color: colors.navy }]} numberOfLines={1}>{s.title || "Sessão sem título"}</Text>
                    <Text style={[styles.cardDate, { color: colors.mutedForeground }]}>{formatDate(s.updated_at)}</Text>
                  </View>
                  <View style={styles.cardUserRow}>
                    <Text style={[styles.cardUser, { color: colors.foreground }]}><Feather name="user" size={12} /> {s.user_name || "Usuário"}</Text>
                    {s.plan && (
                      <View style={styles.planBadge}>
                        <Text style={styles.planText}>{s.plan}</Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              ))}
              {sessions.length < total && (
                <TouchableOpacity
                  onPress={loadMore}
                  disabled={loadingMore}
                  style={[styles.loadMoreButton, { borderColor: colors.border }]}
                >
                  {loadingMore
                    ? <ActivityIndicator size="small" color="#c9a84c" />
                    : <Text style={{ color: colors.navy, fontWeight: "700", fontSize: 13 }}>Carregar mais</Text>}
                </TouchableOpacity>
              )}
            </View>
          )}
        </KeyboardAwareScrollViewCompat>
      ) : (
        <View style={{ flex: 1, backgroundColor: "#f8f9fa" }}>
          <View style={[styles.detailHeader, { borderBottomColor: colors.border, backgroundColor: "#fff" }]}>
            <TouchableOpacity onPress={() => setSelectedSessionId(null)} style={styles.backBtn}>
              <Feather name="chevron-left" size={24} color={colors.navy} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: colors.navy }]} numberOfLines={1}>{detail?.session?.title || "Carregando..."}</Text>
              {detail && <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{detail.session.user_name} • {detail.session.active_plan || "Sem plano"}</Text>}
            </View>
          </View>
          
          {detailLoading ? (
            <ActivityIndicator size="large" color="#c9a84c" style={{ marginTop: 40 }} />
          ) : detail ? (
            <KeyboardAwareScrollViewCompat style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}>
              
              {detail.session.filtros && Object.keys(detail.session.filtros).length > 0 && (
                <View style={[styles.filterBox, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                  <Text style={styles.sectionTitle}>Filtros Aplicados</Text>
                  <Text style={{ fontSize: 12, color: colors.foreground }}>{JSON.stringify(detail.session.filtros, null, 2)}</Text>
                </View>
              )}

              <Text style={styles.sectionTitle}>Histórico de Mensagens</Text>
              <View style={[styles.msgContainer, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                {detail.messages.filter(m => m.role !== "system").map(m => {
                  const isUser = m.role === "user";
                  return (
                    <View key={m.id} style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAi]}>
                      <Text style={[styles.bubbleName, { color: isUser ? "#8a6d20" : "#1d4ed8" }]}>{isUser ? detail.session.user_name : "IA de Mercado"}</Text>
                      <Text style={{ fontSize: 13, color: "#1f2937" }}>{m.content}</Text>
                    </View>
                  );
                })}
              </View>
            </KeyboardAwareScrollViewCompat>
          ) : (
            <Text style={{ textAlign: "center", marginTop: 40 }}>Sessão não encontrada</Text>
          )}
        </View>
      )}

      <AdminDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} activeRoute="/admin/market-ai" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: "700" },
  kpiGrid: { flexDirection: "row", gap: 10, marginBottom: 16 },
  kpiCard: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 12, alignItems: "center", backgroundColor: "#fff" },
  kpiLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 2 },
  kpiValue: { fontSize: 20, fontWeight: "900" },
  filtersRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  filterBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, alignItems: "center" },
  card: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 10, padding: 14 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  cardTitle: { fontSize: 14, fontWeight: "700", flex: 1, marginRight: 8 },
  cardDate: { fontSize: 10 },
  cardUserRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardUser: { fontSize: 12 },
  planBadge: { backgroundColor: "#f3f4f6", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  planText: { fontSize: 10, fontWeight: "700", color: "#4b5563" },
  loadMoreButton: { borderWidth: 1, borderRadius: 10, paddingVertical: 13, alignItems: "center", backgroundColor: "#fff" },
  
  detailHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 1 },
  backBtn: { padding: 4, marginRight: 8 },
  sectionTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 8 },
  filterBox: { padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 16 },
  msgContainer: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 12 },
  bubble: { padding: 12, borderRadius: 12, maxWidth: "90%" },
  bubbleUser: { backgroundColor: "#fef9c3", alignSelf: "flex-end", borderBottomRightRadius: 4 },
  bubbleAi: { backgroundColor: "#eff6ff", alignSelf: "flex-start", borderBottomLeftRadius: 4 },
  bubbleName: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", marginBottom: 4 },
});
