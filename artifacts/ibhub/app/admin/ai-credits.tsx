import React, { useCallback, useEffect, useState, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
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
  fetchIaCreditUsers,
  fetchCreditTopUsers,
  fetchCreditDailyStats,
  adjustIaCredits,
  IaCreditUser,
  CreditUserStat,
  CreditDailyPoint,
} from "@/services/ai-admin-api";
import { KeyboardAwareScrollView as KeyboardAwareScrollViewCompat } from "react-native-keyboard-controller";

export default function AdminAiCreditsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [iaUsers, setIaUsers] = useState<IaCreditUser[]>([]);
  const [topUsers, setTopUsers] = useState<CreditUserStat[]>([]);
  const [daily, setDaily] = useState<CreditDailyPoint[]>([]);
  
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"saldos" | "uso">("saldos");
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [adjustment, setAdjustment] = useState("");
  const [savingAdjustment, setSavingAdjustment] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [iaRes, topRes, dailyRes] = await Promise.all([
        fetchIaCreditUsers(),
        fetchCreditTopUsers(30, 50),
        fetchCreditDailyStats(30),
      ]);
      setIaUsers(iaRes.users);
      setTopUsers(topRes);
      setDaily(dailyRes);
    } catch (e: any) {
      setError(e?.message ?? "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredSaldos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return iaUsers;
    return iaUsers.filter((u) => 
      (u.full_name?.toLowerCase() || "").includes(q) || 
      (u.username?.toLowerCase() || "").includes(q)
    );
  }, [iaUsers, search]);

  const filteredUso = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return topUsers;
    return topUsers.filter((u) => 
      (u.full_name?.toLowerCase() || "").includes(q) || 
      (u.username?.toLowerCase() || "").includes(q)
    );
  }, [topUsers, search]);

  const topPad = Platform.OS === "web" ? 0 : insets.top;

  const handleAdjustment = async (user: IaCreditUser, direction: 1 | -1) => {
    const value = Number.parseInt(adjustment, 10);
    if (!Number.isInteger(value) || value <= 0) {
      Alert.alert("Valor inválido", "Informe uma quantidade inteira maior que zero.");
      return;
    }
    const signedAmount = value * direction;
    Alert.alert(
      direction > 0 ? "Adicionar créditos" : "Remover créditos",
      `${direction > 0 ? "Adicionar" : "Remover"} ${value} crédito(s) de ${user.full_name || user.username || "Usuário"}?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Confirmar",
          style: direction > 0 ? "default" : "destructive",
          onPress: async () => {
            setSavingAdjustment(true);
            try {
              const result = await adjustIaCredits(user.user_id, signedAmount);
              if (!result.ok) throw new Error("A API recusou o ajuste.");
              setIaUsers(current => current.map(item => item.user_id === user.user_id
                ? { ...item, credits_remaining: result.credits_remaining ?? item.credits_remaining }
                : item));
              setAdjustment("");
              setEditingUserId(null);
              Alert.alert("Saldo atualizado", "O ajuste foi aplicado ao saldo da IA de Mercado.");
            } catch (error: any) {
              Alert.alert("Erro", error?.message ?? "Não foi possível ajustar os créditos.");
            } finally {
              setSavingAdjustment(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)}>
          <Feather name="menu" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>Créditos IA</Text>
        <TouchableOpacity onPress={loadData}>
          <Feather name="refresh-cw" size={22} color={colors.navy} />
        </TouchableOpacity>
      </View>

      <View style={[styles.tabsWrap, { borderBottomColor: colors.border, backgroundColor: "#fff" }]}>
        <TouchableOpacity 
          style={[styles.tab, tab === "saldos" && { borderBottomColor: "#c9a84c" }]} 
          onPress={() => setTab("saldos")}
        >
          <Text style={[styles.tabText, { color: tab === "saldos" ? "#c9a84c" : colors.mutedForeground, fontWeight: tab === "saldos" ? "700" : "500" }]}>Saldos (Mercado)</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, tab === "uso" && { borderBottomColor: "#c9a84c" }]} 
          onPress={() => setTab("uso")}
        >
          <Text style={[styles.tabText, { color: tab === "uso" ? "#c9a84c" : colors.mutedForeground, fontWeight: tab === "uso" ? "700" : "500" }]}>Uso (30d)</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAwareScrollViewCompat style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 20 }}>
        
        {loading ? (
          <ActivityIndicator size="large" color="#c9a84c" style={{ marginTop: 40 }} />
        ) : error ? (
          <Text style={{ color: "#ef4444", textAlign: "center", marginTop: 40 }}>{error}</Text>
        ) : (
          <>
            {tab === "saldos" && (
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                  <Text style={styles.kpiLabel}>Total Usuários</Text>
                  <Text style={[styles.kpiValue, { color: colors.navy }]}>{iaUsers.length}</Text>
                </View>
                <View style={[styles.kpiCard, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                  <Text style={styles.kpiLabel}>Com Saldo</Text>
                  <Text style={[styles.kpiValue, { color: "#10b981" }]}>{iaUsers.filter(u => u.credits_remaining > 0).length}</Text>
                </View>
              </View>
            )}

            {tab === "uso" && (
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                  <Text style={styles.kpiLabel}>Consumo 30d</Text>
                  <Text style={[styles.kpiValue, { color: colors.navy }]}>{daily.reduce((acc, d) => acc + d.total, 0)}</Text>
                </View>
                <View style={[styles.kpiCard, { borderColor: colors.border, backgroundColor: "#fff" }]}>
                  <Text style={styles.kpiLabel}>Usuários Ativos</Text>
                  <Text style={[styles.kpiValue, { color: "#c9a84c" }]}>{topUsers.length}</Text>
                </View>
              </View>
            )}

            <View style={styles.searchWrap}>
              <Feather name="search" size={16} color={colors.mutedForeground} style={styles.searchIcon} />
              <TextInput
                style={[styles.searchInput, { borderColor: colors.border, color: colors.foreground }]}
                placeholder="Buscar usuário..."
                placeholderTextColor={colors.mutedForeground}
                value={search}
                onChangeText={setSearch}
              />
            </View>

            {tab === "saldos" && (
              <View style={{ gap: 12 }}>
                {filteredSaldos.length === 0 && (
                  <Text style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 20 }}>Nenhum usuário encontrado.</Text>
                )}
                {filteredSaldos.map((u) => (
                  <View key={u.user_id} style={[styles.card, { borderColor: colors.border }]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.userName, { color: colors.navy }]} numberOfLines={1}>{u.full_name || u.username || "—"}</Text>
                        <Text style={[styles.userPlan, { color: colors.mutedForeground }]}>{u.plan || "Sem plano"}</Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={styles.creditsTitle}>Saldo IA</Text>
                        <Text style={[styles.creditsValue, { color: u.credits_remaining > 0 ? "#10b981" : "#ef4444" }]}>
                          {u.credits_remaining} / {u.credits_total}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingUserId(current => current === u.user_id ? null : u.user_id);
                        setAdjustment("");
                      }}
                      style={[styles.adjustToggle, { borderTopColor: colors.border }]}
                    >
                      <Feather name="edit-3" size={13} color={colors.navy} />
                      <Text style={{ color: colors.navy, fontSize: 12, fontWeight: "700" }}>Ajustar saldo</Text>
                    </TouchableOpacity>
                    {editingUserId === u.user_id && (
                      <View style={styles.adjustForm}>
                        <TextInput
                          value={adjustment}
                          onChangeText={setAdjustment}
                          keyboardType="number-pad"
                          placeholder="Quantidade"
                          placeholderTextColor={colors.mutedForeground}
                          style={[styles.adjustInput, { borderColor: colors.border, color: colors.foreground }]}
                        />
                        <TouchableOpacity
                          disabled={savingAdjustment}
                          onPress={() => handleAdjustment(u, 1)}
                          style={[styles.adjustButton, { backgroundColor: "#15803d" }]}
                        >
                          <Text style={styles.adjustButtonText}>Adicionar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={savingAdjustment}
                          onPress={() => handleAdjustment(u, -1)}
                          style={[styles.adjustButton, { backgroundColor: "#b91c1c" }]}
                        >
                          <Text style={styles.adjustButtonText}>Remover</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}

            {tab === "uso" && (
              <View style={{ gap: 12 }}>
                {filteredUso.length === 0 && (
                  <Text style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 20 }}>Nenhum uso encontrado.</Text>
                )}
                {filteredUso.map((u) => (
                  <View key={u.user_id} style={[styles.card, { borderColor: colors.border }]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.userName, { color: colors.navy }]} numberOfLines={1}>{u.full_name || u.username || "—"}</Text>
                        <Text style={[styles.userPlan, { color: colors.mutedForeground }]}>Último: {new Date(u.last_used).toLocaleDateString("pt-BR")}</Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={styles.creditsTitle}>Total Uso (30d)</Text>
                        <Text style={[styles.creditsValue, { color: colors.navy }]}>{u.total}</Text>
                      </View>
                    </View>
                    <View style={styles.usageBreakdown}>
                      <View style={styles.usageItem}>
                        <Text style={[styles.usageLabel, { color: "#d946ef" }]}>IA Mercado</Text>
                        <Text style={styles.usageNum}>{u.market_ia || 0}</Text>
                      </View>
                      <View style={styles.usageItem}>
                        <Text style={[styles.usageLabel, { color: "#c9a84c" }]}>Busca</Text>
                        <Text style={styles.usageNum}>{u.ai_search}</Text>
                      </View>
                      <View style={styles.usageItem}>
                        <Text style={[styles.usageLabel, { color: "#10b981" }]}>Revelação</Text>
                        <Text style={styles.usageNum}>{u.bi_reveal}</Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </KeyboardAwareScrollViewCompat>

      <AdminDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} activeRoute="/admin/ai-credits" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: "700" },
  tabsWrap: { flexDirection: "row", borderBottomWidth: 1 },
  tab: { flex: 1, paddingVertical: 14, alignItems: "center", borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabText: { fontSize: 14 },
  kpiGrid: { flexDirection: "row", gap: 10, marginBottom: 16 },
  kpiCard: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 14, alignItems: "center" },
  kpiLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 4 },
  kpiValue: { fontSize: 24, fontWeight: "800" },
  searchWrap: { position: "relative", marginBottom: 16 },
  searchIcon: { position: "absolute", left: 12, top: 12, zIndex: 1 },
  searchInput: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 8, paddingLeft: 36, paddingRight: 12, paddingVertical: 10, fontSize: 14 },
  card: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 10, padding: 14 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  userName: { fontSize: 15, fontWeight: "700", marginBottom: 2 },
  userPlan: { fontSize: 12 },
  creditsTitle: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", color: "#9ca3af", marginBottom: 2 },
  creditsValue: { fontSize: 18, fontWeight: "800" },
  usageBreakdown: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "#e8eaed", marginTop: 12, paddingTop: 12 },
  usageItem: { flex: 1, alignItems: "center" },
  usageLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", marginBottom: 4 },
  usageNum: { fontSize: 15, fontWeight: "800", color: "#0d1b2a" },
  adjustToggle: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  adjustForm: { marginTop: 10, flexDirection: "row", gap: 8, alignItems: "center" },
  adjustInput: { flex: 1, minWidth: 80, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: "#fff", fontSize: 13 },
  adjustButton: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 10 },
  adjustButtonText: { color: "#fff", fontSize: 11, fontWeight: "800" },
});
