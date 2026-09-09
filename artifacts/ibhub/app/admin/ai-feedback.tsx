import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { fetchIaFeedback, IaFeedbackItem, IaFeedbackTotals } from "@/services/ai-admin-api";
import { KeyboardAwareScrollView as KeyboardAwareScrollViewCompat } from "react-native-keyboard-controller";

export default function AdminAIFeedbackScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<IaFeedbackItem[]>([]);
  const [totals, setTotals] = useState<IaFeedbackTotals | null>(null);
  const [filter, setFilter] = useState<"all" | "positive" | "negative">("all");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchIaFeedback();
      setItems(data.items);
      setTotals(data.totals);
    } catch (e: any) {
      setError(e?.message ?? "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = items.filter((item) => {
    if (filter === "positive" && item.type !== "positive") return false;
    if (filter === "negative" && item.type !== "negative") return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!item.question.toLowerCase().includes(q) && !item.user_name.toLowerCase().includes(q) && !item.ai_response.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const pctPos = totals && totals.total > 0 ? Math.round((totals.positives / totals.total) * 100) : 0;
  const pctNeg = totals && totals.total > 0 ? Math.round((totals.negatives / totals.total) * 100) : 0;

  const topPad = Platform.OS === "web" ? 0 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)}>
          <Feather name="menu" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>Feedback IA</Text>
        <TouchableOpacity onPress={loadData}>
          <Feather name="refresh-cw" size={22} color={colors.navy} />
        </TouchableOpacity>
      </View>

      <KeyboardAwareScrollViewCompat style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 20 }}>
        {/* KPIs */}
        <View style={styles.kpiGrid}>
          <View style={[styles.kpiCard, { borderColor: colors.border, borderTopColor: "#c9a84c" }]}>
            <Text style={styles.kpiLabel}>Total</Text>
            <Text style={[styles.kpiValue, { color: colors.navy }]}>{totals?.total ?? "—"}</Text>
            <Text style={styles.kpiSub}>avaliações</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: colors.border, borderTopColor: "#10b981" }]}>
            <Text style={[styles.kpiLabel, { color: "#10b981" }]}>👍 Positivos</Text>
            <Text style={[styles.kpiValue, { color: colors.navy }]}>{totals?.positives ?? "—"}</Text>
            <Text style={styles.kpiSub}>{pctPos}% do total</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: colors.border, borderTopColor: "#ef4444" }]}>
            <Text style={[styles.kpiLabel, { color: "#ef4444" }]}>👎 Negativos</Text>
            <Text style={[styles.kpiValue, { color: colors.navy }]}>{totals?.negatives ?? "—"}</Text>
            <Text style={styles.kpiSub}>{pctNeg}% do total</Text>
          </View>
        </View>

        {/* Filters */}
        <View style={styles.filtersRow}>
          {(["all", "positive", "negative"] as const).map((f) => (
            <TouchableOpacity
              key={f}
              style={[
                styles.filterBtn,
                { borderColor: filter === f ? "#c9a84c" : colors.border },
                filter === f && { backgroundColor: "#c9a84c15" },
              ]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.filterText, { color: filter === f ? "#c9a84c" : colors.mutedForeground, fontWeight: filter === f ? "700" : "500" }]}>
                {f === "all" ? "Todos" : f === "positive" ? "Positivos" : "Negativos"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.searchWrap}>
          <Feather name="search" size={16} color={colors.mutedForeground} style={styles.searchIcon} />
          <TextInput
            style={[styles.searchInput, { borderColor: colors.border, color: colors.foreground }]}
            placeholder="Buscar feedback..."
            placeholderTextColor={colors.mutedForeground}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#c9a84c" style={{ marginTop: 40 }} />
        ) : error ? (
          <Text style={{ color: "#ef4444", textAlign: "center", marginTop: 40 }}>{error}</Text>
        ) : filtered.length === 0 ? (
          <Text style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 40 }}>Nenhum feedback encontrado.</Text>
        ) : (
          <View style={{ gap: 12 }}>
            {filtered.map((item) => {
              const isPos = item.type === "positive";
              const isExp = expandedId === item.id;
              return (
                <View key={item.id} style={[styles.card, { borderColor: colors.border, borderLeftColor: isPos ? "#10b981" : "#ef4444" }]}>
                  <TouchableOpacity activeOpacity={0.7} onPress={() => setExpandedId(isExp ? null : item.id)} style={styles.cardHead}>
                    <View style={styles.cardHeaderRow}>
                      <Text style={{ fontSize: 18 }}>{isPos ? "👍" : "👎"}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.cardUser, { color: colors.navy }]} numberOfLines={1}>{item.user_name}</Text>
                        <Text style={[styles.cardDate, { color: colors.mutedForeground }]}>{new Date(item.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</Text>
                      </View>
                      <Feather name={isExp ? "chevron-up" : "chevron-down"} size={18} color={colors.mutedForeground} />
                    </View>
                    <Text style={[styles.cardPreview, { color: colors.foreground }]} numberOfLines={isExp ? undefined : 2}>
                      <Text style={{ fontWeight: "700" }}>P: </Text>{item.question}
                    </Text>
                  </TouchableOpacity>

                  {isExp && (
                    <View style={[styles.cardBody, { borderTopColor: colors.border, backgroundColor: "#f9fafb" }]}>
                      <Text style={[styles.label, { color: colors.mutedForeground }]}>Resposta da IA</Text>
                      <Text style={[styles.answer, { color: "#374151" }]}>{item.ai_response}</Text>
                      {item.session_id && <Text style={[styles.sessionId, { color: colors.mutedForeground }]}>ID: {item.session_id}</Text>}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </KeyboardAwareScrollViewCompat>

      <AdminDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} activeRoute="/admin/ai-feedback" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: "700" },
  kpiGrid: { flexDirection: "row", gap: 10, marginBottom: 16, flexWrap: "wrap" },
  kpiCard: { flex: 1, minWidth: 100, backgroundColor: "#fff", borderWidth: 1, borderTopWidth: 3, borderRadius: 10, padding: 12 },
  kpiLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 4 },
  kpiValue: { fontSize: 22, fontWeight: "800", marginBottom: 2 },
  kpiSub: { fontSize: 10, color: "#9ca3af" },
  filtersRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  filterBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1 },
  filterText: { fontSize: 12 },
  searchWrap: { position: "relative", marginBottom: 16 },
  searchIcon: { position: "absolute", left: 12, top: 12, zIndex: 1 },
  searchInput: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 8, paddingLeft: 36, paddingRight: 12, paddingVertical: 10, fontSize: 14 },
  card: { backgroundColor: "#fff", borderWidth: 1, borderLeftWidth: 4, borderRadius: 10, overflow: "hidden" },
  cardHead: { padding: 12 },
  cardHeaderRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  cardUser: { fontSize: 14, fontWeight: "700" },
  cardDate: { fontSize: 11 },
  cardPreview: { fontSize: 13, lineHeight: 18 },
  cardBody: { padding: 12, borderTopWidth: 1 },
  label: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", marginBottom: 4 },
  answer: { fontSize: 13, lineHeight: 18 },
  sessionId: { fontSize: 10, marginTop: 8 },
});
