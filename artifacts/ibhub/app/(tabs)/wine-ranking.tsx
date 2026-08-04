/**
 * wine-ranking.tsx — Wine Evaluation Hub portal (mobile)
 * Replaces the old EAN community ranking with the new source-agnostic Hub.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import {
  fetchHubWines,
  HubWine,
  WineScore,
  WineHubFacets,
} from "@/services/api/wineHub";

const PAGE_SIZE = 20;

const FLAG_MAP: Record<string, string> = {
  "Brasil": "🇧🇷", "France": "🇫🇷", "França": "🇫🇷",
  "Italy": "🇮🇹", "Itália": "🇮🇹", "Spain": "🇪🇸", "Espanha": "🇪🇸",
  "Portugal": "🇵🇹", "Argentina": "🇦🇷", "Chile": "🇨🇱",
  "USA": "🇺🇸", "EUA": "🇺🇸", "Germany": "🇩🇪", "Alemanha": "🇩🇪",
  "Australia": "🇦🇺", "Austrália": "🇦🇺", "South Africa": "🇿🇦", "África do Sul": "🇿🇦",
  "Uruguay": "🇺🇾", "Uruguai": "🇺🇾",
};
function flag(c?: string | null) { return c ? (FLAG_MAP[c] ?? "🌐") : ""; }

// ── ScorePill ─────────────────────────────────────────────────────────────────
function ScorePill({ score, colors }: { score: WineScore; colors: ReturnType<typeof useColors> }) {
  const nota = score.is_official ? score.nota : score.avg;
  if (nota == null) return null;
  return (
    <View style={[
      { flexDirection: "row", alignItems: "center", gap: 3,
        borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
      score.is_official
        ? { backgroundColor: colors.gold + "20", borderColor: colors.gold + "66" }
        : { backgroundColor: "#f0f0f0", borderColor: colors.border },
    ]}>
      <Text style={{ fontSize: 10, fontWeight: "800", color: score.is_official ? colors.navy : colors.mutedForeground }}>
        {score.is_official ? "🏅" : "👥"} {Math.round(nota)}/100
      </Text>
      {!score.is_official && (score.count > 0) && (
        <Text style={{ fontSize: 9, color: colors.mutedForeground }}>({score.count})</Text>
      )}
    </View>
  );
}

// ── WineCard ──────────────────────────────────────────────────────────────────
function WineCard({
  wine, colors, onPress,
}: { wine: HubWine; colors: ReturnType<typeof useColors>; onPress: () => void }) {
  const officialScores  = wine.scores.filter((s) => s.is_official);
  const communityScore  = wine.scores.find((s) => !s.is_official);
  const topScore        = officialScores[0]?.nota;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.wineName, { color: colors.navy }]} numberOfLines={1}>
          {wine.nome}
        </Text>
        <Text style={[styles.wineSub, { color: colors.mutedForeground }]} numberOfLines={1}>
          {wine.produtor}{wine.safra ? ` · ${wine.safra}` : ""}
        </Text>

        {/* Country + type */}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 4, alignItems: "center", flexWrap: "wrap" }}>
          {wine.pais && (
            <Text style={{ fontSize: 11, color: colors.mutedForeground }}>
              {flag(wine.pais)} {wine.pais}
            </Text>
          )}
          {wine.tipo && (
            <View style={{ backgroundColor: colors.gold + "18", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: colors.gold }}>{wine.tipo}</Text>
            </View>
          )}
        </View>

        {/* Official score + source name */}
        {officialScores.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {officialScores.slice(0, 2).map((s) => (
              <View
                key={s.source}
                style={{ flexDirection: "row", alignItems: "center", gap: 4,
                  backgroundColor: colors.gold + "18", borderRadius: 6,
                  paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: colors.gold + "55" }}
              >
                <Text style={{ fontSize: 12, fontWeight: "900", color: colors.gold }}>
                  {s.nota != null ? Math.round(s.nota) : "–"}
                </Text>
                <Text style={{ fontSize: 10, color: colors.mutedForeground, fontWeight: "600" }}>pts</Text>
                <Text style={{ fontSize: 9, color: colors.mutedForeground }}>· {s.source}</Text>
              </View>
            ))}
            {communityScore && <ScorePill score={communityScore} colors={colors} />}
          </View>
        )}
        {officialScores.length === 0 && communityScore && (
          <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
            <ScorePill score={communityScore} colors={colors} />
          </View>
        )}
      </View>

      {/* Right score badge */}
      <View style={{ alignItems: "flex-end", justifyContent: "space-between", paddingLeft: 10 }}>
        {topScore != null ? (
          <View style={[styles.scoreBadge, { backgroundColor: colors.gold }]}>
            <Text style={styles.scoreBadgeNum}>{Math.round(topScore)}</Text>
            <Text style={styles.scoreBadgeUnit}>pts</Text>
          </View>
        ) : null}
        <Feather name="chevron-right" size={14} color={colors.border} style={{ marginTop: "auto" }} />
      </View>
    </TouchableOpacity>
  );
}

// ── Filter Modal ──────────────────────────────────────────────────────────────
function FilterModal({
  visible, facets, filters, onApply, onClose, colors,
}: {
  visible: boolean;
  facets: WineHubFacets;
  filters: { tipo: string; pais: string; sort: string };
  onApply: (f: { tipo: string; pais: string; sort: string }) => void;
  onClose: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const [local, setLocal] = useState(filters);

  useEffect(() => { if (visible) setLocal(filters); }, [visible]);

  const SORT_OPTIONS = [
    { key: "score",      label: "🏅 Maior Pontuação" },
    { key: "reviews",    label: "📊 Mais Avaliados" },
    { key: "price_asc",  label: "💰 Menor Preço" },
    { key: "price_desc", label: "💎 Maior Preço" },
    { key: "recent",     label: "🕐 Mais Recentes" },
  ];

  function chip(label: string, active: boolean, onPress: () => void) {
    return (
      <TouchableOpacity
        key={label}
        onPress={onPress}
        style={[styles.filterChip, {
          backgroundColor: active ? colors.navy : "#fff",
          borderColor: active ? colors.navy : colors.border,
        }]}
      >
        <Text style={[styles.filterChipText, { color: active ? "#fff" : colors.mutedForeground }]}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={[styles.modalSheet, { backgroundColor: "#fff" }]} onPress={() => {}}>
          <View style={[styles.modalHandle, { backgroundColor: colors.border }]} />
          <Text style={[styles.modalTitle, { color: colors.navy }]}>Filtros</Text>

          <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>ORDENAR</Text>
          <View style={styles.chipRow}>
            {SORT_OPTIONS.map((o) => chip(o.label, local.sort === o.key, () => setLocal({ ...local, sort: o.key })))}
          </View>

          {facets.tipos.length > 0 && (
            <>
              <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>TIPO</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={[styles.chipRow, { flexWrap: "nowrap" }]}>
                  {chip("Todos", !local.tipo, () => setLocal({ ...local, tipo: "" }))}
                  {facets.tipos.map((t) => chip(t, local.tipo === t, () => setLocal({ ...local, tipo: local.tipo === t ? "" : t })))}
                </View>
              </ScrollView>
            </>
          )}

          {facets.paises.length > 0 && (
            <>
              <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>PAÍS</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={[styles.chipRow, { flexWrap: "nowrap" }]}>
                  {chip("Todos", !local.pais, () => setLocal({ ...local, pais: "" }))}
                  {facets.paises.map((p) => chip(flag(p) + " " + p, local.pais === p, () => setLocal({ ...local, pais: local.pais === p ? "" : p })))}
                </View>
              </ScrollView>
            </>
          )}

          <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
            <TouchableOpacity
              onPress={() => { setLocal({ tipo: "", pais: "", sort: "score" }); }}
              style={[styles.modalBtn, { borderColor: colors.border, borderWidth: 1 }]}
            >
              <Text style={{ fontWeight: "700", color: colors.mutedForeground }}>Limpar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { onApply(local); onClose(); }}
              style={[styles.modalBtn, { backgroundColor: colors.gold, flex: 2 }]}
            >
              <Text style={{ fontWeight: "800", color: "#fff", fontSize: 14 }}>Aplicar</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function WineHubScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const colors  = useColors();
  const { session } = useAuth();

  const [wines, setWines]           = useState<HubWine[]>([]);
  const [total, setTotal]           = useState(0);
  const [page, setPage]             = useState(1);
  const [loading, setLoading]       = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [facets, setFacets]         = useState<WineHubFacets>({ paises: [], tipos: [], importadores: [], sources: [] });
  const [search, setSearch]         = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filters, setFilters]       = useState({ tipo: "", pais: "", sort: "score" });
  const [showFilters, setShowFilters] = useState(false);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  // Debounce search
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedQ(search.trim()), 400);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async (reset = true) => {
    const nextPage = reset ? 1 : page + 1;
    if (reset) setLoading(true); else setLoadingMore(true);
    const result = await fetchHubWines({
      q: debouncedQ || undefined,
      tipo: filters.tipo || undefined,
      pais: filters.pais || undefined,
      sort: filters.sort,
      page: nextPage,
      page_size: PAGE_SIZE,
    });
    if (reset) {
      setWines(result.wines);
      setPage(1);
    } else {
      setWines((prev) => [...prev, ...result.wines]);
      setPage(nextPage);
    }
    setTotal(result.total);
    if (result.facets.tipos.length) setFacets(result.facets);
    setLoading(false);
    setLoadingMore(false);
  }, [debouncedQ, filters, page]);

  useEffect(() => { load(true); }, [debouncedQ, filters]);

  const hasMore = wines.length < total;
  const hasActiveFilters = !!(filters.tipo || filters.pais);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View>
            <Text style={[styles.headerTitle, { color: colors.navy }]}>🍷 Pontuação de Vinhos</Text>
            <Text style={[styles.headerSub, { color: colors.mutedForeground }]}>
              Avaliações na escala de 100 pontos
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setShowFilters(true)}
            style={[styles.filterBtn, { borderColor: hasActiveFilters ? colors.gold : colors.border, backgroundColor: hasActiveFilters ? colors.gold + "15" : "#fff" }]}
          >
            <Feather name="sliders" size={16} color={hasActiveFilters ? colors.gold : colors.mutedForeground} />
            {hasActiveFilters && (
              <View style={[styles.filterDot, { backgroundColor: colors.gold }]} />
            )}
          </TouchableOpacity>
        </View>

        {/* Search bar */}
        <View style={[styles.searchBar, { borderColor: colors.border }]}>
          <Feather name="search" size={15} color={colors.mutedForeground} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar vinho, produtor…"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.searchInput, { color: colors.foreground }]}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")} style={{ padding: 4 }}>
              <Feather name="x" size={14} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.gold} />
        </View>
      ) : wines.length === 0 ? (
        <View style={styles.center}>
          <Feather name="wine" size={44} color={colors.border} />
          <Text style={[styles.emptyTitle, { color: colors.mutedForeground }]}>
            Nenhum vinho encontrado
          </Text>
          <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
            Ajuste os filtros ou aguarde novas importações
          </Text>
        </View>
      ) : (
        <FlatList
          data={wines}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <WineCard
              wine={item}
              colors={colors}
              onPress={() => router.push(`/wine/${item.id}` as any)}
            />
          )}
          contentContainerStyle={{ padding: 12, gap: 8, paddingBottom: bottomPad }}
          showsVerticalScrollIndicator={false}
          onEndReached={() => { if (hasMore && !loadingMore) load(false); }}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <Text style={[styles.listHeader, { color: colors.mutedForeground }]}>
              {total} vinho{total !== 1 ? "s" : ""} com avaliação
            </Text>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16, alignItems: "center" }}>
                <ActivityIndicator color={colors.gold} size="small" />
              </View>
            ) : null
          }
        />
      )}

      {/* Add wine FAB */}
      {session && (
        <TouchableOpacity
          onPress={() => router.push("/add-wine" as any)}
          style={[styles.fab, { backgroundColor: colors.gold, bottom: bottomPad }]}
        >
          <Feather name="plus" size={18} color="#fff" />
          <Text style={styles.fabText}>Adicionar vinho</Text>
        </TouchableOpacity>
      )}

      {/* Filter Modal */}
      <FilterModal
        visible={showFilters}
        facets={facets}
        filters={filters}
        onApply={setFilters}
        onClose={() => setShowFilters(false)}
        colors={colors}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1 },
  header:          { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, gap: 10 },
  headerTitle:     { fontSize: 20, fontWeight: "900" },
  headerSub:       { fontSize: 12, marginTop: 1 },
  filterBtn:       { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  filterDot:       { position: "absolute", top: 6, right: 6, width: 7, height: 7, borderRadius: 3.5 },
  searchBar:       { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, backgroundColor: "#f8f8f8" },
  searchInput:     { flex: 1, fontSize: 14 },
  center:          { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 40 },
  emptyTitle:      { fontSize: 15, fontWeight: "700", textAlign: "center" },
  emptySub:        { fontSize: 13, textAlign: "center", lineHeight: 18 },
  listHeader:      { fontSize: 12, marginBottom: 4 },
  card:            { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 14, gap: 4 },
  wineName:        { fontSize: 14, fontWeight: "800", marginBottom: 2 },
  wineSub:         { fontSize: 12 },
  scoreBadge:      { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center", minWidth: 52 },
  scoreBadgeNum:   { fontSize: 18, fontWeight: "900", color: "#fff", lineHeight: 20 },
  scoreBadgeUnit:  { fontSize: 9, color: "rgba(255,255,255,0.8)", fontWeight: "600" },
  fab:             { position: "absolute", right: 20, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 13, borderRadius: 30, elevation: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowOffset: { width: 0, height: 3 }, shadowRadius: 8 },
  fabText:         { color: "#fff", fontWeight: "800", fontSize: 14 },
  filterChip:      { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, marginRight: 6 },
  filterChipText:  { fontSize: 12, fontWeight: "700" },
  chipRow:         { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  filterLabel:     { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, marginBottom: 8 },
  modalOverlay:    { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  modalSheet:      { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, maxHeight: "85%" as any },
  modalHandle:     { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 20 },
  modalTitle:      { fontSize: 18, fontWeight: "900", marginBottom: 18 },
  modalBtn:        { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 12, padding: 14 },
});
