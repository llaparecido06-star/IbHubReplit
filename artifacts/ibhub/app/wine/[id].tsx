import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { useColors } from "@/hooks/useColors";
import { useAuth, supabase } from "@/context/AuthContext";
import {
  fetchHubWineById,
  submitHubWineReview,
  deleteMyHubWineReview,
  HubWine,
  HubWineReview,
} from "@/services/api/wineHub";

const FLAG_MAP: Record<string, string> = {
  "Brasil": "🇧🇷", "France": "🇫🇷", "França": "🇫🇷",
  "Italy": "🇮🇹", "Itália": "🇮🇹", "Spain": "🇪🇸", "Espanha": "🇪🇸",
  "Portugal": "🇵🇹", "Argentina": "🇦🇷", "Chile": "🇨🇱",
  "USA": "🇺🇸", "EUA": "🇺🇸", "Germany": "🇩🇪", "Alemanha": "🇩🇪",
  "Australia": "🇦🇺", "Austrália": "🇦🇺", "South Africa": "🇿🇦", "África do Sul": "🇿🇦",
  "Uruguay": "🇺🇾", "Uruguai": "🇺🇾",
};
function flag(c?: string | null) { return c ? (FLAG_MAP[c] ?? "🌐") : ""; }

function timeAgo(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d === 0) return "hoje";
  if (d === 1) return "ontem";
  if (d < 30) return `${d}d atrás`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

export default function WineDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const colors  = useColors();
  const { user, session } = useAuth();

  const [wine, setWine]         = useState<HubWine | null>(null);
  const [reviews, setReviews]   = useState<HubWineReview[]>([]);
  const [loading, setLoading]   = useState(true);
  const [importerCompanyId, setImporterCompanyId] = useState<string | null>(null);

  // Review modal state
  const [showModal, setShowModal] = useState(false);
  const [nota, setNota]           = useState("");
  const [resenha, setResenha]     = useState("");
  const [saving, setSaving]       = useState(false);
  const [deleting, setDeleting]   = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const data = await fetchHubWineById(id as string);
    if (data) {
      setWine(data.wine);
      setReviews(data.reviews);
      // Look up importer company page
      if (data.wine.importador) {
        const { data: cp } = await supabase
          .from("company_pages")
          .select("id")
          .ilike("name", `%${data.wine.importador}%`)
          .limit(1)
          .maybeSingle();
        if (cp?.id) setImporterCompanyId(cp.id);
      }
    }
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const myReview = session
    ? reviews.find((r) => !r.is_official && r.reviewer_id === user?.id) ?? null
    : null;

  const officialReviews  = reviews.filter((r) => r.is_official);
  const communityReviews = reviews.filter((r) => !r.is_official);

  function openModal() {
    if (!session) { Alert.alert("Entre na sua conta para avaliar."); return; }
    setNota(myReview ? String(myReview.nota) : "");
    setResenha(myReview?.resenha ?? "");
    setShowModal(true);
  }

  async function saveReview() {
    const n = parseInt(nota, 10);
    if (isNaN(n) || n < 0 || n > 100) {
      Alert.alert("Nota inválida", "Digite um número entre 0 e 100.");
      return;
    }
    setSaving(true);
    const result = await submitHubWineReview(id as string, n, resenha.trim() || undefined);
    if (result) {
      setReviews((prev) => {
        const withoutMine = prev.filter((r) => r.is_official || r.reviewer_id !== user?.id);
        return [...withoutMine, result];
      });
      setShowModal(false);
    } else {
      Alert.alert("Erro", "Não foi possível salvar. Tente novamente.");
    }
    setSaving(false);
  }

  async function deleteReview() {
    Alert.alert("Excluir avaliação?", "Esta ação não pode ser desfeita.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir", style: "destructive",
        onPress: async () => {
          setDeleting(true);
          const ok = await deleteMyHubWineReview(id as string);
          if (ok) {
            setReviews((prev) => prev.filter((r) => r.is_official || r.reviewer_id !== user?.id));
            setShowModal(false);
          }
          setDeleting(false);
        },
      },
    ]);
  }

  const topScore = wine?.scores.find((s) => s.is_official)?.nota;

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.gold} />
      </View>
    );
  }

  if (!wine) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={{ fontSize: 40 }}>🍷</Text>
        <Text style={{ fontSize: 15, color: colors.mutedForeground, marginTop: 8 }}>Vinho não encontrado</Text>
        <TouchableOpacity onPress={() => router.back()} style={[styles.btn, { backgroundColor: colors.navy, marginTop: 16 }]}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>← Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]} numberOfLines={1}>
          {wine.nome}
        </Text>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }} showsVerticalScrollIndicator={false}>

        {/* Wine Hero */}
        <View style={[styles.heroCard, { borderColor: colors.border }]}>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.wineName, { color: colors.navy }]}>{wine.nome}</Text>
              <Text style={[styles.wineProducer, { color: colors.mutedForeground }]}>
                {wine.produtor}{wine.safra ? ` · ${wine.safra}` : ""}
              </Text>
            </View>
            {topScore != null && (
              <View style={[styles.scoreBadgeLarge, { backgroundColor: colors.gold }]}>
                <Text style={styles.scoreLargeNum}>{Math.round(topScore)}</Text>
                <Text style={styles.scoreLargeUnit}>pts</Text>
              </View>
            )}
          </View>

          {/* Tags */}
          <View style={styles.tagsRow}>
            {wine.pais && (
              <Text style={[styles.tag, { color: colors.mutedForeground }]}>
                {flag(wine.pais)} {wine.pais}{wine.regiao ? ` · ${wine.regiao}` : ""}
              </Text>
            )}
            {wine.tipo && (
              <View style={[styles.typePill, { backgroundColor: colors.gold + "20" }]}>
                <Text style={[styles.typePillText, { color: colors.gold }]}>{wine.tipo}</Text>
              </View>
            )}
            {wine.teor_alcoolico && (
              <Text style={[styles.tag, { color: colors.mutedForeground }]}>🍾 {wine.teor_alcoolico}</Text>
            )}
            {wine.preco_real != null && (
              <Text style={[styles.tag, { color: colors.mutedForeground }]}>
                R$ {wine.preco_real.toLocaleString("pt-BR")}
              </Text>
            )}
          </View>

          {/* Scores */}
          {wine.scores.length > 0 && (
            <View style={styles.scoresRow}>
              {wine.scores.map((s) => {
                const nota = s.is_official ? s.nota : s.avg;
                if (nota == null) return null;
                return (
                  <View key={s.source} style={[
                    styles.scorePill,
                    { backgroundColor: s.is_official ? colors.gold + "20" : "#f0f0f0",
                      borderColor: s.is_official ? colors.gold + "66" : colors.border },
                  ]}>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: s.is_official ? colors.navy : colors.mutedForeground }}>
                      {s.is_official ? "🏅" : "👥"} {Math.round(nota)}/100
                    </Text>
                    {!s.is_official && s.count > 0 && (
                      <Text style={{ fontSize: 10, color: colors.mutedForeground, marginLeft: 2 }}>({s.count})</Text>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {/* Importer */}
          {wine.importador && (
            <View style={[styles.importerRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.importerText, { color: colors.mutedForeground }]}>
                🏢 {wine.importador}
              </Text>
              {importerCompanyId && (
                <TouchableOpacity
                  onPress={() => router.push(`/empresa/${importerCompanyId}` as any)}
                  style={[styles.importerBtn, { borderColor: colors.gold }]}
                >
                  <Text style={[styles.importerBtnText, { color: colors.navy }]}>
                    Ver empresa no ibhub →
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* Official Evaluations */}
        {officialReviews.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>🏅 AVALIAÇÕES OFICIAIS</Text>
            {officialReviews.map((rev) => (
              <View key={rev.id} style={[styles.officialCard, { borderColor: colors.gold + "44" }]}>
                <View style={styles.officialHeader}>
                  <View>
                    <Text style={[styles.officialSource, { color: colors.navy }]}>🏅 {rev.source}</Text>
                    {rev.tasting_date && (
                      <Text style={[styles.officialDate, { color: colors.mutedForeground }]}>
                        {new Date(rev.tasting_date).toLocaleDateString("pt-BR", { year: "numeric", month: "short" })}
                      </Text>
                    )}
                  </View>
                  <Text style={[styles.officialNota, { color: colors.gold }]}>{rev.nota}<Text style={[styles.officialNotaMax, { color: colors.mutedForeground }]}>/100</Text></Text>
                </View>
                {rev.resenha && (
                  <Text style={[styles.resenha, { color: colors.foreground }]}>{rev.resenha}</Text>
                )}
              </View>
            ))}
          </View>
        )}

        {/* Community Reviews */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            👥 COMUNIDADE {communityReviews.length > 0 && `(${communityReviews.length})`}
          </Text>
          {communityReviews.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Nenhuma avaliação ainda. Seja o primeiro!
            </Text>
          ) : (
            communityReviews.map((rev) => (
              <View key={rev.id} style={[styles.communityCard, { borderColor: colors.border }]}>
                <View style={styles.communityHeader}>
                  <Avatar
                    name={rev.reviewer?.full_name ?? "?"}
                    uri={rev.reviewer?.avatar_url ?? undefined}
                    size={36}
                  />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.reviewerName, { color: colors.navy }]}>
                      {rev.reviewer?.full_name ?? "Usuário"}
                    </Text>
                    <Text style={[styles.reviewDate, { color: colors.mutedForeground }]}>
                      {timeAgo(rev.created_at)}
                    </Text>
                  </View>
                  <Text style={[styles.communityNota, { color: colors.navy }]}>
                    {rev.nota}<Text style={[styles.communityNotaMax, { color: colors.mutedForeground }]}>/100</Text>
                  </Text>
                </View>
                {rev.resenha && (
                  <Text style={[styles.resenha, { color: colors.foreground }]}>{rev.resenha}</Text>
                )}
              </View>
            ))
          )}
        </View>

      </ScrollView>

      {/* Floating Avaliar Button */}
      {session && (
        <TouchableOpacity
          onPress={openModal}
          style={[styles.fab, { backgroundColor: colors.gold, bottom: insets.bottom + 20 }]}
        >
          <Feather name="star" size={18} color="#fff" />
          <Text style={styles.fabText}>{myReview ? "Editar avaliação" : "Avaliar"}</Text>
        </TouchableOpacity>
      )}

      {/* Review Modal */}
      <Modal visible={showModal} transparent animationType="slide" onRequestClose={() => setShowModal(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setShowModal(false)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={{ width: "100%" }}
          >
            <Pressable style={[styles.modalSheet, { backgroundColor: "#fff", paddingBottom: insets.bottom + 20 }]} onPress={() => {}}>
              <View style={[styles.modalHandle, { backgroundColor: colors.border }]} />
              <Text style={[styles.modalTitle, { color: colors.navy }]}>
                {myReview ? "✏️ Editar avaliação" : "⭐ Avaliar vinho"}
              </Text>
              <Text style={[styles.modalWineName, { color: colors.navy }]} numberOfLines={2}>{wine.nome}</Text>

              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Nota (0–100)</Text>
              <TextInput
                value={nota}
                onChangeText={setNota}
                keyboardType="number-pad"
                maxLength={3}
                placeholder="Ex: 90"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.notaInput, { borderColor: colors.border, color: colors.foreground }]}
              />

              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Resenha (opcional)</Text>
              <TextInput
                value={resenha}
                onChangeText={setResenha}
                placeholder="Escreva sua impressão…"
                placeholderTextColor={colors.mutedForeground}
                multiline
                numberOfLines={4}
                style={[styles.resenhaInput, { borderColor: colors.border, color: colors.foreground }]}
              />

              <View style={styles.modalActions}>
                {myReview && (
                  <TouchableOpacity
                    onPress={deleteReview}
                    disabled={deleting}
                    style={[styles.modalBtn, { borderColor: "#dc2626", borderWidth: 1 }]}
                  >
                    <Text style={{ fontWeight: "800", color: "#dc2626", fontSize: 14 }}>
                      {deleting ? "…" : "🗑️ Excluir"}
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={saveReview}
                  disabled={saving || !nota}
                  style={[styles.modalBtn, { backgroundColor: colors.gold, flex: 2, opacity: (saving || !nota) ? 0.6 : 1 }]}
                >
                  <Text style={{ fontWeight: "800", color: "#fff", fontSize: 14 }}>
                    {saving ? "Salvando…" : "💾 Salvar"}
                  </Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1 },
  center:           { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  header:           { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  backBtn:          { padding: 4 },
  headerTitle:      { flex: 1, fontSize: 16, fontWeight: "800", textAlign: "center", marginHorizontal: 8 },
  heroCard:         { backgroundColor: "#fff", margin: 12, borderRadius: 16, borderWidth: 1, padding: 20 },
  heroRow:          { flexDirection: "row", gap: 12, alignItems: "flex-start", marginBottom: 12 },
  wineName:         { fontSize: 19, fontWeight: "900", marginBottom: 4 },
  wineProducer:     { fontSize: 13 },
  scoreBadgeLarge:  { minWidth: 64, borderRadius: 14, padding: 10, alignItems: "center", flexShrink: 0 },
  scoreLargeNum:    { fontSize: 26, fontWeight: "900", color: "#fff", lineHeight: 28 },
  scoreLargeUnit:   { fontSize: 10, color: "rgba(255,255,255,0.8)", fontWeight: "600" },
  tagsRow:          { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12, alignItems: "center" },
  tag:              { fontSize: 12 },
  typePill:         { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  typePillText:     { fontSize: 11, fontWeight: "800" },
  scoresRow:        { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  scorePill:        { flexDirection: "row", alignItems: "center", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1 },
  importerRow:      { borderTopWidth: 1, paddingTop: 12, marginTop: 4 },
  importerText:     { fontSize: 13, marginBottom: 8 },
  importerBtn:      { borderWidth: 1, borderRadius: 10, padding: 10, alignItems: "center" },
  importerBtnText:  { fontSize: 13, fontWeight: "700" },
  section:          { marginHorizontal: 12, marginTop: 16 },
  sectionTitle:     { fontSize: 11, fontWeight: "800", letterSpacing: 0.8, marginBottom: 10 },
  emptyText:        { fontSize: 13, textAlign: "center", paddingVertical: 20 },
  officialCard:     { backgroundColor: "#fff", borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 10 },
  officialHeader:   { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 },
  officialSource:   { fontSize: 14, fontWeight: "800" },
  officialDate:     { fontSize: 11, marginTop: 2 },
  officialNota:     { fontSize: 24, fontWeight: "900" },
  officialNotaMax:  { fontSize: 12, fontWeight: "400" },
  communityCard:    { backgroundColor: "#fff", borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 8 },
  communityHeader:  { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  reviewerName:     { fontSize: 13, fontWeight: "700" },
  reviewDate:       { fontSize: 11, marginTop: 1 },
  communityNota:    { fontSize: 20, fontWeight: "900" },
  communityNotaMax: { fontSize: 11, fontWeight: "400" },
  resenha:          { fontSize: 13, lineHeight: 19 },
  btn:              { paddingHorizontal: 24, paddingVertical: 11, borderRadius: 10 },
  fab:              { position: "absolute", right: 20, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 14, borderRadius: 30, elevation: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowOffset: { width: 0, height: 3 }, shadowRadius: 8 },
  fabText:          { color: "#fff", fontWeight: "800", fontSize: 14 },
  modalOverlay:     { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  modalSheet:       { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, paddingTop: 12 },
  modalHandle:      { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 20 },
  modalTitle:       { fontSize: 17, fontWeight: "900", marginBottom: 4 },
  modalWineName:    { fontSize: 14, fontWeight: "600", marginBottom: 20, opacity: 0.7 },
  inputLabel:       { fontSize: 12, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  notaInput:        { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 18, fontWeight: "800", marginBottom: 16, width: 100 },
  resenhaInput:     { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 14, marginBottom: 20, textAlignVertical: "top", minHeight: 100 },
  modalActions:     { flexDirection: "row", gap: 10 },
  modalBtn:         { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 12, padding: 14 },
});
