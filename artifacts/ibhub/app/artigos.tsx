import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { useColors } from "@/hooks/useColors";
import {
  fetchArticles,
  fetchFeaturedArticle,
  fetchMyIdentities,
  type ArticleListItem,
} from "@/services/api/articles";

function fmtDate(dateStr: string | null): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

export default function ArtigosScreen() {
  const { t }  = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [articles, setArticles]   = useState<ArticleListItem[]>([]);
  const [featured, setFeatured]   = useState<ArticleListItem | null>(null);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery]         = useState("");
  const [searching, setSearching] = useState(false);
  const [canPublish, setCanPublish] = useState(false);

  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const topPad    = Platform.OS === "web" ? 24 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : insets.bottom;

  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async (q: string, silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(false);
    const isSearch = q.trim().length > 0;
    setSearching(isSearch);
    try {
      const [list, feat] = await Promise.all([
        fetchArticles({ q: q.trim() || undefined, limit: 30 }),
        isSearch ? Promise.resolve(null) : fetchFeaturedArticle(),
      ]);
      setArticles(list);
      setFeatured(feat);
    } catch {
      setLoadError(true);
      setArticles([]);
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => { load(""); }, [load]);

  useEffect(() => {
    fetchMyIdentities().then((r) => setCanPublish(r.can_publish)).catch(() => {});
  }, []);

  const onChangeQuery = (val: string) => {
    setQuery(val);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { load(val, true); }, 350);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load(query, true);
    setRefreshing(false);
  };

  const openAuthor = (a: ArticleListItem["author"]) => {
    if (a.is_company && a.company_page_id) router.push(`/empresa/${a.company_page_id}` as any);
    else router.push(`/profile/${a.id}` as any);
  };

  const FeaturedHero = () => {
    if (!featured || searching) return null;
    return (
      <TouchableOpacity
        activeOpacity={0.9}
        style={[styles.hero, { backgroundColor: colors.navy, borderRadius: colors.radius }]}
        onPress={() => router.push(`/artigo/${featured.slug}` as any)}
      >
        {featured.cover_url ? (
          <Image source={{ uri: featured.cover_url }} style={styles.heroImg} contentFit="cover" />
        ) : (
          <View style={[styles.heroImg, { backgroundColor: colors.navyMid, alignItems: "center", justifyContent: "center" }]}>
            <Feather name="file-text" size={40} color={colors.gold} />
          </View>
        )}
        <View style={styles.heroBody}>
          <View style={[styles.featuredBadge, { backgroundColor: colors.gold }]}>
            <Feather name="star" size={11} color={colors.navy} />
            <Text style={[styles.featuredBadgeText, { color: colors.navy }]}>{t("articles.featured")}</Text>
          </View>
          <Text style={[styles.heroTitle, { color: "#fff" }]} numberOfLines={3}>{featured.title}</Text>
          {featured.summary ? (
            <Text style={[styles.heroSummary, { color: "#ffffffcc" }]} numberOfLines={2}>{featured.summary}</Text>
          ) : null}
          <View style={styles.heroMeta}>
            <Avatar uri={featured.author.avatar_url} name={featured.author.name} size={26} />
            <Text style={[styles.heroAuthor, { color: "#fff" }]} numberOfLines={1}>{featured.author.name ?? "—"}</Text>
            <Text style={[styles.heroDot, { color: "#ffffff88" }]}>·</Text>
            <Text style={[styles.heroReadTime, { color: "#ffffff88" }]}>
              {t("articles.read_time", { count: featured.read_time_minutes ?? 1 })}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const ArticleCard = ({ item }: { item: ArticleListItem }) => (
    <TouchableOpacity
      activeOpacity={0.9}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}
      onPress={() => router.push(`/artigo/${item.slug}` as any)}
    >
      {item.cover_url ? (
        <Image source={{ uri: item.cover_url }} style={styles.cardCover} contentFit="cover" />
      ) : (
        <View style={[styles.cardCover, { backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" }]}>
          <Feather name="file-text" size={28} color={colors.mutedForeground} />
        </View>
      )}
      <View style={styles.cardBody}>
        <Text style={[styles.cardTitle, { color: colors.foreground }]} numberOfLines={2}>{item.title}</Text>
        {item.summary ? (
          <Text style={[styles.cardSummary, { color: colors.mutedForeground }]} numberOfLines={2}>{item.summary}</Text>
        ) : null}
        <View style={styles.cardMeta}>
          <Pressable style={styles.cardAuthor} onPress={() => openAuthor(item.author)} hitSlop={6}>
            <Avatar uri={item.author.avatar_url} name={item.author.name} size={24} />
            <Text style={[styles.cardAuthorName, { color: colors.foreground }]} numberOfLines={1}>{item.author.name ?? "—"}</Text>
          </Pressable>
        </View>
        <View style={styles.cardMeta}>
          <Text style={[styles.cardMetaText, { color: colors.mutedForeground }]}>{fmtDate(item.published_at ?? item.created_at)}</Text>
          <Text style={[styles.heroDot, { color: colors.mutedForeground }]}>·</Text>
          <Text style={[styles.cardMetaText, { color: colors.mutedForeground }]}>
            {t("articles.read_time", { count: item.read_time_minutes ?? 1 })}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.background, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Feather name="arrow-left" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>{t("articles.title")}</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Search bar */}
      <View style={{ paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.background }}>
        <View style={[styles.searchWrap, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
          <Feather name="search" size={17} color={colors.mutedForeground} />
          <TextInput
            style={[styles.searchInput, { color: colors.foreground }]}
            placeholder={t("articles.search_placeholder")}
            placeholderTextColor={colors.mutedForeground}
            value={query}
            onChangeText={onChangeQuery}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => onChangeQuery("")} hitSlop={8}>
              <Feather name="x-circle" size={17} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Author actions */}
      {canPublish && (
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.gold }]}
            onPress={() => router.push("/artigo/novo" as any)}
          >
            <Feather name="edit-3" size={15} color={colors.navy} />
            <Text style={[styles.actionBtnText, { color: colors.navy }]}>{t("articles.write")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.secondary, borderWidth: 1, borderColor: colors.border }]}
            onPress={() => router.push("/artigos/meus" as any)}
          >
            <Feather name="file-text" size={15} color={colors.foreground} />
            <Text style={[styles.actionBtnText, { color: colors.foreground }]}>{t("articles.my_articles")}</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.navy} /></View>
      ) : loadError ? (
        <View style={styles.center}>
          <Feather name="alert-circle" size={36} color={colors.mutedForeground} />
          <Text style={[styles.emptyText, { color: colors.mutedForeground, marginTop: 12 }]}>{t("common.error")}</Text>
          <TouchableOpacity onPress={() => load(query)} style={{ marginTop: 14, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.navy }}>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{t("common.retry")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={articles}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={<FeaturedHero />}
          renderItem={({ item }) => <ArticleCard item={item} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.navy} />}
          contentContainerStyle={{ padding: 16, rowGap: 14, paddingBottom: bottomPad + 40 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Feather name="file-text" size={40} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                {searching ? t("articles.empty_search") : t("articles.empty")}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1 },
  header:      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  headerTitle: { fontSize: 22, fontWeight: "800" },
  searchWrap:  { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, height: 44, borderRadius: 12, borderWidth: 1 },
  searchInput: { flex: 1, fontSize: 15 },
  actionRow:   { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  actionBtn:   { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, height: 42, borderRadius: 12 },
  actionBtnText: { fontSize: 14, fontWeight: "700" },
  center:      { flex: 1, alignItems: "center", justifyContent: "center" },
  hero:        { overflow: "hidden" },
  heroImg:     { width: "100%", height: 180 },
  heroBody:    { padding: 16, gap: 8 },
  featuredBadge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  featuredBadgeText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  heroTitle:   { fontSize: 20, fontWeight: "800", lineHeight: 27 },
  heroSummary: { fontSize: 13, lineHeight: 19 },
  heroMeta:    { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  heroAuthor:  { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  heroDot:     { fontSize: 13 },
  heroReadTime:{ fontSize: 12 },
  card:        { borderWidth: 1, overflow: "hidden" },
  cardCover:   { width: "100%", height: 150 },
  cardBody:    { padding: 14, gap: 7 },
  cardTitle:   { fontSize: 16, fontWeight: "800", lineHeight: 22 },
  cardSummary: { fontSize: 13, lineHeight: 19 },
  cardMeta:    { flexDirection: "row", alignItems: "center", gap: 7 },
  cardAuthor:  { flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1 },
  cardAuthorName: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  cardMetaText:{ fontSize: 12 },
  empty:       { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 12 },
  emptyText:   { fontSize: 15, textAlign: "center" },
});
