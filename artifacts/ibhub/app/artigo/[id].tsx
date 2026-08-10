import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { useColors } from "@/hooks/useColors";
import {
  fetchArticle,
  fetchArticlesByAuthor,
  registerArticleView,
  parseArticleBlocks,
  ARTICLE_SHARE_BASE,
  type ArticleDetail,
  type ArticleListItem,
  type ArticleBlock,
} from "@/services/api/articles";

function fmtDate(dateStr: string | null): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

export default function ArticleDetailScreen() {
  const { t }  = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id: slug } = useLocalSearchParams<{ id: string }>();

  const [article, setArticle]   = useState<ArticleDetail | null>(null);
  const [isAuthor, setIsAuthor] = useState(false);
  const [blocks, setBlocks]     = useState<ArticleBlock[]>([]);
  const [more, setMore]         = useState<ArticleListItem[]>([]);
  const [loading, setLoading]   = useState(true);
  const [notFound, setNotFound] = useState(false);

  const topPad    = Platform.OS === "web" ? 24 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : insets.bottom;

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    const res = await fetchArticle(String(slug));
    if (!res) { setNotFound(true); setLoading(false); return; }
    setArticle(res.article);
    setIsAuthor(res.is_author);
    setBlocks(parseArticleBlocks(res.article.content));
    setLoading(false);
    // Register a view (server ignores author views)
    registerArticleView(String(slug));
    // Load "more from this author"
    const list = await fetchArticlesByAuthor(res.article.author.id, { limit: 3, exclude: res.article.slug });
    setMore(list);
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  const onShare = async () => {
    if (!article) return;
    try {
      await Share.share({ message: `${article.title} ${ARTICLE_SHARE_BASE}/${article.slug}` });
    } catch {
      // user dismissed / share unavailable
    }
  };

  const openAuthor = () => {
    if (!article) return;
    const a = article.author;
    if (a.is_company && a.company_page_id) router.push(`/empresa/${a.company_page_id}` as any);
    else router.push(`/profile/${a.id}` as any);
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.bar, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
          <Pressable onPress={() => router.back()} hitSlop={10}><Feather name="arrow-left" size={24} color={colors.foreground} /></Pressable>
          <View style={{ flex: 1 }} />
        </View>
        <View style={styles.center}><ActivityIndicator size="large" color={colors.navy} /></View>
      </View>
    );
  }

  if (notFound || !article) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.bar, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
          <Pressable onPress={() => router.back()} hitSlop={10}><Feather name="arrow-left" size={24} color={colors.foreground} /></Pressable>
          <View style={{ flex: 1 }} />
        </View>
        <View style={styles.center}>
          <Feather name="alert-circle" size={40} color={colors.mutedForeground} />
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>{t("articles.not_found")}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Nav bar */}
      <View style={[styles.bar, { paddingTop: topPad + 8, borderBottomColor: colors.border, backgroundColor: colors.background }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Feather name="arrow-left" size={24} color={colors.foreground} /></Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={onShare} hitSlop={10}><Feather name="share-2" size={22} color={colors.foreground} /></Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: bottomPad + 40 }} showsVerticalScrollIndicator={false}>
        {/* Cover */}
        {article.cover_url ? (
          <Image source={{ uri: article.cover_url }} style={styles.cover} contentFit="cover" />
        ) : null}

        <View style={styles.content}>
          {/* Read time + date */}
          <View style={styles.metaRow}>
            <Feather name="clock" size={13} color={colors.mutedForeground} />
            <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
              {t("articles.read_time", { count: article.read_time_minutes ?? 1 })}
            </Text>
            <Text style={[styles.dot, { color: colors.mutedForeground }]}>·</Text>
            <Text style={[styles.metaText, { color: colors.mutedForeground }]}>{fmtDate(article.published_at ?? article.created_at)}</Text>
          </View>

          {/* Title */}
          <Text style={[styles.title, { color: colors.foreground }]}>{article.title}</Text>

          {/* Tags */}
          {article.tags && article.tags.length > 0 ? (
            <View style={styles.tagsRow}>
              {article.tags.map((tag) => (
                <View key={tag} style={[styles.tagChip, { backgroundColor: colors.gold + "18", borderColor: colors.gold + "40" }]}>
                  <Text style={[styles.tagChipText, { color: colors.gold }]}>{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Author row */}
          <TouchableOpacity style={styles.authorRow} onPress={openAuthor} activeOpacity={0.7}>
            <Avatar uri={article.author.avatar_url} name={article.author.name} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.authorName, { color: colors.foreground }]} numberOfLines={1}>{article.author.name ?? "—"}</Text>
              <Text style={[styles.authorSub, { color: colors.mutedForeground }]}>
                {article.author.is_company ? t("articles.company_author") : t("articles.person_author")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
          </TouchableOpacity>

          {/* Views (author only) */}
          {isAuthor ? (
            <View style={[styles.viewsRow, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
              <Feather name="eye" size={14} color={colors.mutedForeground} />
              <Text style={[styles.viewsText, { color: colors.mutedForeground }]}>
                {t("articles.views_count", { count: article.views_count ?? 0 })}
              </Text>
            </View>
          ) : null}

          {/* Body */}
          <View style={styles.body}>
            {blocks.map((b, i) => {
              if (b.type === "h2") return <Text key={i} style={[styles.h2, { color: colors.foreground }]}>{b.text}</Text>;
              if (b.type === "h3") return <Text key={i} style={[styles.h3, { color: colors.foreground }]}>{b.text}</Text>;
              if (b.type === "li") return (
                <View key={i} style={styles.liRow}>
                  <Text style={[styles.liBullet, { color: colors.gold }]}>•</Text>
                  <Text style={[styles.para, { color: colors.foreground, flex: 1 }]}>{b.text}</Text>
                </View>
              );
              return <Text key={i} style={[styles.para, { color: colors.foreground }]}>{b.text}</Text>;
            })}
          </View>

          {/* More from this author */}
          {more.length > 0 ? (
            <View style={styles.moreSection}>
              <Text style={[styles.moreTitle, { color: colors.foreground }]}>{t("articles.more_from_author")}</Text>
              {more.map((m) => (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.miniCard, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}
                  activeOpacity={0.85}
                  onPress={() => router.push(`/artigo/${m.slug}` as any)}
                >
                  {m.cover_url ? (
                    <Image source={{ uri: m.cover_url }} style={styles.miniCover} contentFit="cover" />
                  ) : (
                    <View style={[styles.miniCover, { backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" }]}>
                      <Feather name="file-text" size={20} color={colors.mutedForeground} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[styles.miniTitle, { color: colors.foreground }]} numberOfLines={2}>{m.title}</Text>
                    <Text style={[styles.metaText, { color: colors.mutedForeground }]}>{fmtDate(m.published_at ?? m.created_at)}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  bar:       { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  center:    { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  cover:     { width: "100%", height: 220 },
  content:   { padding: 16, gap: 12 },
  metaRow:   { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText:  { fontSize: 12 },
  dot:       { fontSize: 12 },
  title:     { fontSize: 26, fontWeight: "900", lineHeight: 33 },
  tagsRow:   { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tagChip:   { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  tagChipText: { fontSize: 12, fontWeight: "700" },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  authorName:{ fontSize: 15, fontWeight: "800" },
  authorSub: { fontSize: 12, marginTop: 2 },
  viewsRow:  { flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  viewsText: { fontSize: 13, fontWeight: "600" },
  body:      { gap: 14, marginTop: 6 },
  para:      { fontSize: 16, lineHeight: 25 },
  h2:        { fontSize: 21, fontWeight: "800", lineHeight: 28, marginTop: 6 },
  h3:        { fontSize: 18, fontWeight: "800", lineHeight: 24, marginTop: 4 },
  liRow:     { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  liBullet:  { fontSize: 16, lineHeight: 25, fontWeight: "800" },
  moreSection: { marginTop: 28, gap: 12 },
  moreTitle: { fontSize: 18, fontWeight: "800" },
  miniCard:  { flexDirection: "row", gap: 12, padding: 10, borderWidth: 1, alignItems: "center" },
  miniCover: { width: 72, height: 72, borderRadius: 10 },
  miniTitle: { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  emptyText: { fontSize: 15, textAlign: "center" },
});
