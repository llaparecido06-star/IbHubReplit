import React, { useEffect, useState, useCallback } from "react";
import {
  ActivityIndicator,
  FlatList,
  Text,
  TouchableOpacity,
  View,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import MarketAiAccessGate from "@/components/MarketAiAccessGate";
import { API_URL } from "@/constants/backendConfig";
import { guardedFetch } from "@/services/api/_shared";
import appColors from "@/constants/colors";
import { MarketAiSessionRename } from "@/components/MarketAiSessionRename";

interface Session {
  id:         string;
  title:      string;
  filtros:    Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

const THEME = appColors.light;
const SOFT_GOLD = `${THEME.gold}18`;

function timeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)   return "Agora";
  if (mins < 60)  return `${mins}min atrás`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return `${hrs}h atrás`;
  const days = Math.floor(hrs / 24);
  if (days < 7)   return `${days}d atrás`;
  return new Date(isoString).toLocaleDateString("pt-BR");
}

export default function MarketAIHistoryScreen() {
  return (
    <MarketAiAccessGate>
      <MarketAIHistoryScreenInner />
    </MarketAiAccessGate>
  );
}

function MarketAIHistoryScreenInner() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();

  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Session | null>(null);
  useEffect(() => { setRenaming(null); setSessions([]); }, [session?.user.id]);

  const load = useCallback(async () => {
    if (!session?.access_token) {
      setError("Sessão expirada. Entre novamente.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res  = await guardedFetch(`${API_URL}/market-ai/sessions`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const data = await res.json() as { sessions?: Session[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Erro ao carregar histórico.");
      setSessions(data.sessions ?? []);
    } catch {
      setError("Erro ao carregar histórico.");
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const openSession = (s: Session) => {
    router.push({ pathname: "/(tabs)/market-ai", params: { session_id: s.id } } as any);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.gold} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Histórico de Sessões</Text>
        <TouchableOpacity onPress={load}>
          <Feather name="refresh-cw" size={18} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.gold} size="large" />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Feather name="alert-circle" size={24} color="#ef4444" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={load}>
            <Text style={styles.retryText}>Tentar novamente</Text>
          </TouchableOpacity>
        </View>
      ) : sessions.length === 0 ? (
        <View style={styles.center}>
          <Feather name="message-square" size={40} color={colors.mutedForeground} />
          <Text style={styles.emptyText}>Nenhuma sessão ainda</Text>
          <Text style={styles.emptySubText}>Suas conversas com a IA aparecerão aqui</Text>
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={s => s.id}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 16 }}
          renderItem={({ item: s }) => (
            <View style={styles.sessionCard}>
              <TouchableOpacity onPress={() => openSession(s)} activeOpacity={0.8}
                style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={styles.sessionIcon}>
                <Feather name="cpu" size={18} color={colors.gold} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sessionTitle} numberOfLines={2}>{s.title}</Text>
                <Text style={styles.sessionDate}>{timeAgo(s.updated_at)}</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setRenaming(s)} accessibilityRole="button"
                accessibilityLabel={`Renomear conversa: ${s.title}`}
                style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <Feather name="edit-2" size={18} color={colors.gold} />
              </TouchableOpacity>
            </View>
          )}
        />
      )}
      {renaming && session?.access_token ? <MarketAiSessionRename key={renaming.id} item={renaming}
        token={session.access_token} onClose={() => setRenaming(null)}
        onSaved={(id, title) => setSessions(items => items.map(item => item.id === id ? { ...item, title } : item))} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1 },
  header:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14, backgroundColor: THEME.card, borderBottomWidth: 1, borderBottomColor: THEME.border },
  backBtn:      { padding: 4 },
  headerTitle:  { fontSize: 17, fontWeight: "700", color: THEME.navy },
  center:       { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  errorText:    { fontSize: 14, color: THEME.destructive },
  retryBtn:     { paddingHorizontal: 20, paddingVertical: 10, backgroundColor: THEME.gold, borderRadius: 10 },
  retryText:    { fontSize: 14, fontWeight: "700", color: THEME.navy },
  emptyText:    { fontSize: 16, fontWeight: "700", color: THEME.mutedForeground, marginTop: 12 },
  emptySubText: { fontSize: 13, color: THEME.mutedForeground, textAlign: "center", maxWidth: 240 },
  sessionCard:  { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: THEME.card, borderWidth: 1, borderColor: THEME.border, borderRadius: 14, padding: 14 },
  sessionIcon:  { width: 38, height: 38, borderRadius: 19, backgroundColor: SOFT_GOLD, alignItems: "center", justifyContent: "center" },
  sessionTitle: { fontSize: 14, fontWeight: "600", color: THEME.navy, lineHeight: 19 },
  sessionDate:  { fontSize: 12, color: THEME.mutedForeground, marginTop: 3 },
});
