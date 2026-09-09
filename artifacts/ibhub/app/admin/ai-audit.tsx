import React, { useCallback, useEffect, useState, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import AdminDrawer from "@/components/AdminDrawer";
import { useColors } from "@/hooks/useColors";
import {
  fetchMarketAiAudit,
  fetchMarketAiAuditSession,
  updateMarketAiAuditFinding,
  MarketAiAuditSnapshot,
  MarketAiAuditSessionDetail,
  MarketAiAuditCase,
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

const REVIEW_LABELS: Record<string, string> = {
  pending: "Pendente",
  confirmed: "Confirmada",
  false_positive: "Falso Positivo",
  corrected: "Corrigida",
};

export default function AdminAiAuditScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [hours, setHours] = useState(12);
  const [snapshot, setSnapshot] = useState<MarketAiAuditSnapshot | null>(null);
  
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<MarketAiAuditSessionDetail | null>(null);
  
  // Review form states inside detail
  const [savingReview, setSavingReview] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<string>("");
  const [reviewNote, setReviewNote] = useState("");
  const [reviewCredits, setReviewCredits] = useState("");

  const loadData = useCallback(async (isRefresh = false, hrs = hours) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await fetchMarketAiAudit({ hours: hrs, refresh: isRefresh });
      setSnapshot(data);
    } catch (e: any) {
      setError(e?.message ?? "Erro ao carregar auditoria");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [hours]);

  useEffect(() => {
    loadData(false, hours);
  }, [hours, loadData]);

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

  const handleSaveReview = async (caseItem: MarketAiAuditCase) => {
    setSavingReview(caseItem.finding_id);
    try {
      await updateMarketAiAuditFinding(caseItem.finding_id, {
        status: reviewStatus || caseItem.review_status,
        review_note: reviewNote.trim() || null,
        manual_credit_adjustment: reviewCredits === "" ? null : Number(reviewCredits),
      });
      Alert.alert("Sucesso", "Revisão salva com sucesso");
      // update local state
      if (detail && detail.audit) {
        setDetail({
          ...detail,
          audit: {
            ...detail.audit,
            cases: detail.audit.cases.map(c => 
              c.finding_id === caseItem.finding_id 
                ? { ...c, review_status: (reviewStatus as any) || c.review_status, review_note: reviewNote.trim(), manual_credit_adjustment: reviewCredits === "" ? null : Number(reviewCredits) }
                : c
            )
          }
        });
      }
    } catch (e: any) {
      Alert.alert("Erro", e?.message ?? "Não foi possível salvar a revisão");
    } finally {
      setSavingReview(null);
    }
  };

  const filteredSessions = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.sessions.filter(s => {
      if (search) {
        const q = search.toLowerCase();
        const match = s.title?.toLowerCase().includes(q) || s.user_name?.toLowerCase().includes(q) || s.session_id.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (severityFilter !== "all" && !s.cases.some(c => c.severity === severityFilter)) return false;
      if (reviewFilter !== "all" && !s.cases.some(c => c.review_status === reviewFilter)) return false;
      return true;
    });
  }, [snapshot, search, severityFilter, reviewFilter]);

  const topPad = Platform.OS === "web" ? 0 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)}>
          <Feather name="menu" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>Auditoria IA</Text>
        <TouchableOpacity onPress={() => loadData(true, hours)}>
          <Feather name="refresh-cw" size={22} color={colors.navy} />
        </TouchableOpacity>
      </View>

      {!selectedSessionId ? (
        <KeyboardAwareScrollViewCompat style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 20 }}>
          <View style={styles.infoBox}>
            <Feather name="info" size={16} color="#2563eb" />
            <Text style={styles.infoText}>A detecção é automática, a decisão é manual. Não altera saldos automaticamente.</Text>
          </View>

          {snapshot && (
            <View style={styles.kpiGrid}>
              <View style={[styles.kpiCard, { borderColor: colors.border }]}>
                <Text style={styles.kpiLabel}>Analisadas</Text>
                <Text style={[styles.kpiValue, { color: colors.navy }]}>{snapshot.sessions_scanned}</Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: colors.border }]}>
                <Text style={styles.kpiLabel}>Críticos</Text>
                <Text style={[styles.kpiValue, { color: "#722f37" }]}>{snapshot.critical_cases}</Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: colors.border }]}>
                <Text style={styles.kpiLabel}>Pendentes</Text>
                <Text style={[styles.kpiValue, { color: "#d97706" }]}>{snapshot.review_counts.pending}</Text>
              </View>
            </View>
          )}

          <View style={styles.searchWrap}>
            <Feather name="search" size={16} color={colors.mutedForeground} style={styles.searchIcon} />
            <TextInput
              style={[styles.searchInput, { borderColor: colors.border, color: colors.foreground }]}
              placeholder="Buscar sessão, usuário..."
              placeholderTextColor={colors.mutedForeground}
              value={search}
              onChangeText={setSearch}
            />
          </View>
          
          <View style={styles.filtersRow}>
            <TouchableOpacity onPress={() => setHours(hours === 12 ? 24 : 12)} style={[styles.filterBtn, { borderColor: colors.border }]}>
              <Text style={{ fontSize: 12, color: colors.navy, fontWeight: "600" }}>{hours} Horas</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSeverityFilter(severityFilter === "all" ? "critical" : "all")} style={[styles.filterBtn, { borderColor: colors.border, backgroundColor: severityFilter === "critical" ? "#722f3715" : "transparent" }]}>
              <Text style={{ fontSize: 12, color: severityFilter === "critical" ? "#722f37" : colors.navy, fontWeight: "600" }}>{severityFilter === "all" ? "Todas Gravidades" : "Apenas Críticos"}</Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#c9a84c" style={{ marginTop: 40 }} />
          ) : error ? (
            <Text style={{ color: "#ef4444", textAlign: "center", marginTop: 40 }}>{error}</Text>
          ) : filteredSessions.length === 0 ? (
            <Text style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 40 }}>Nenhuma sessão flaggada encontrada.</Text>
          ) : (
            <View style={{ gap: 12 }}>
              {filteredSessions.map((s) => (
                <TouchableOpacity 
                  key={s.session_id} 
                  activeOpacity={0.7} 
                  onPress={() => handleSelectSession(s.session_id)}
                  style={[styles.card, { borderColor: colors.border }]}
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { color: colors.navy }]} numberOfLines={1}>{s.title || "Sessão sem título"}</Text>
                    <Text style={[styles.cardDate, { color: colors.mutedForeground }]}>{formatDate(s.updated_at)}</Text>
                  </View>
                  <Text style={[styles.cardUser, { color: colors.mutedForeground }]}><Feather name="user" size={12} /> {s.user_name || "Usuário"}</Text>
                  <View style={styles.tagsRow}>
                    {s.cases.slice(0, 3).map((c, i) => (
                      <View key={i} style={[styles.tag, { backgroundColor: c.severity === "critical" ? "#722f3715" : "#c9a84c15" }]}>
                        <Text style={[styles.tagText, { color: c.severity === "critical" ? "#722f37" : "#a68630" }]}>{c.code}</Text>
                      </View>
                    ))}
                  </View>
                </TouchableOpacity>
              ))}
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
              {detail && <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{detail.session.user_name}</Text>}
            </View>
          </View>
          
          {detailLoading ? (
            <ActivityIndicator size="large" color="#c9a84c" style={{ marginTop: 40 }} />
          ) : detail ? (
            <KeyboardAwareScrollViewCompat style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}>
              <Text style={styles.sectionTitle}>Histórico de Mensagens</Text>
              <View style={[styles.msgContainer, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                {detail.messages.filter(m => m.role !== "system").map(m => {
                  const isUser = m.role === "user";
                  return (
                    <View key={m.id} style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAi]}>
                      <Text style={[styles.bubbleName, { color: isUser ? "#8a6d20" : "#1d4ed8" }]}>{isUser ? "Usuário" : "IA"}</Text>
                      <Text style={{ fontSize: 13, color: "#1f2937" }}>{m.content}</Text>
                    </View>
                  );
                })}
              </View>

              <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Casos Sinalizados</Text>
              {detail.audit?.cases.map((c, i) => (
                <View key={i} style={[styles.caseCard, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                  <View style={styles.caseHeader}>
                    <Text style={[styles.caseCode, { color: c.severity === "critical" ? "#722f37" : "#d97706" }]}>{c.code}</Text>
                    <View style={[styles.statusBadge, { backgroundColor: c.review_status === "confirmed" ? "#fee2e2" : "#f3f4f6" }]}>
                      <Text style={[styles.statusText, { color: c.review_status === "confirmed" ? "#b91c1c" : "#4b5563" }]}>{REVIEW_LABELS[c.review_status] || c.review_status}</Text>
                    </View>
                  </View>
                  <Text style={styles.caseDesc}>{c.detail}</Text>
                  
                  <View style={[styles.reviewForm, { backgroundColor: "#f9fafb", borderColor: colors.border }]}>
                    <Text style={styles.formTitle}>Revisão (Não altera o saldo)</Text>
                    
                    <View style={styles.formRow}>
                      <TouchableOpacity 
                        style={[styles.formBtn, (reviewStatus || c.review_status) === "confirmed" && styles.formBtnActiveRed]}
                        onPress={() => { setReviewStatus("confirmed"); setReviewNote(c.review_note || ""); setReviewCredits(c.manual_credit_adjustment ? String(c.manual_credit_adjustment) : ""); }}
                      >
                        <Text style={[styles.formBtnText, (reviewStatus || c.review_status) === "confirmed" && { color: "#fff" }]}>Confirmar</Text>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={[styles.formBtn, (reviewStatus || c.review_status) === "false_positive" && styles.formBtnActiveGray]}
                        onPress={() => { setReviewStatus("false_positive"); setReviewNote(c.review_note || ""); setReviewCredits(c.manual_credit_adjustment ? String(c.manual_credit_adjustment) : ""); }}
                      >
                        <Text style={[styles.formBtnText, (reviewStatus || c.review_status) === "false_positive" && { color: "#fff" }]}>Falso Positivo</Text>
                      </TouchableOpacity>
                    </View>

                    <TextInput
                      style={[styles.input, { borderColor: colors.border, backgroundColor: "#fff" }]}
                      placeholder="Observações da revisão..."
                      value={reviewStatus ? reviewNote : (c.review_note || "")}
                      onChangeText={setReviewNote}
                      multiline
                    />
                    
                    <TextInput
                      style={[styles.input, { borderColor: colors.border, backgroundColor: "#fff", marginTop: 8 }]}
                      placeholder="Ajuste manual de créditos (apenas registro)"
                      keyboardType="numeric"
                      value={reviewStatus ? reviewCredits : (c.manual_credit_adjustment ? String(c.manual_credit_adjustment) : "")}
                      onChangeText={setReviewCredits}
                    />

                    {reviewStatus !== "" && (
                      <TouchableOpacity 
                        style={styles.saveBtn}
                        onPress={() => handleSaveReview(c)}
                        disabled={savingReview === c.finding_id}
                      >
                        <Text style={styles.saveBtnText}>{savingReview === c.finding_id ? "Salvando..." : "Salvar Revisão"}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))}
            </KeyboardAwareScrollViewCompat>
          ) : (
            <Text style={{ textAlign: "center", marginTop: 40 }}>Sessão não encontrada</Text>
          )}
        </View>
      )}

      <AdminDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} activeRoute="/admin/ai-audit" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: "700" },
  infoBox: { flexDirection: "row", alignItems: "center", backgroundColor: "#eff6ff", borderColor: "#bfdbfe", borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 16, gap: 10 },
  infoText: { flex: 1, fontSize: 12, color: "#1e3a8a" },
  kpiGrid: { flexDirection: "row", gap: 10, marginBottom: 16 },
  kpiCard: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 12, alignItems: "center", backgroundColor: "#fff" },
  kpiLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 2 },
  kpiValue: { fontSize: 20, fontWeight: "900" },
  searchWrap: { position: "relative", marginBottom: 12 },
  searchIcon: { position: "absolute", left: 12, top: 12, zIndex: 1 },
  searchInput: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 8, paddingLeft: 36, paddingRight: 12, paddingVertical: 10, fontSize: 14 },
  filtersRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  filterBtn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, backgroundColor: "#fff" },
  card: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 10, padding: 14 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  cardTitle: { fontSize: 14, fontWeight: "700", flex: 1, marginRight: 8 },
  cardDate: { fontSize: 10 },
  cardUser: { fontSize: 12, marginBottom: 8 },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tagText: { fontSize: 9, fontWeight: "700", textTransform: "uppercase" },
  
  detailHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 1 },
  backBtn: { padding: 4, marginRight: 8 },
  sectionTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 8 },
  msgContainer: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 12 },
  bubble: { padding: 12, borderRadius: 12, maxWidth: "90%" },
  bubbleUser: { backgroundColor: "#fef9c3", alignSelf: "flex-end", borderBottomRightRadius: 4 },
  bubbleAi: { backgroundColor: "#eff6ff", alignSelf: "flex-start", borderBottomLeftRadius: 4 },
  bubbleName: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", marginBottom: 4 },
  
  caseCard: { borderWidth: 1, borderRadius: 10, padding: 14, marginBottom: 12 },
  caseHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  caseCode: { fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  statusText: { fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  caseDesc: { fontSize: 13, color: "#374151", marginBottom: 12 },
  
  reviewForm: { borderWidth: 1, borderRadius: 8, padding: 12 },
  formTitle: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", color: "#6b7280", marginBottom: 8 },
  formRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  formBtn: { flex: 1, paddingVertical: 8, alignItems: "center", borderWidth: 1, borderColor: "#d1d5db", borderRadius: 6, backgroundColor: "#fff" },
  formBtnActiveRed: { backgroundColor: "#ef4444", borderColor: "#ef4444" },
  formBtnActiveGray: { backgroundColor: "#4b5563", borderColor: "#4b5563" },
  formBtnText: { fontSize: 12, fontWeight: "600", color: "#374151" },
  input: { borderWidth: 1, borderRadius: 6, padding: 10, fontSize: 13, minHeight: 40 },
  saveBtn: { backgroundColor: "#0d1b2a", paddingVertical: 10, borderRadius: 6, alignItems: "center", marginTop: 12 },
  saveBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
});
