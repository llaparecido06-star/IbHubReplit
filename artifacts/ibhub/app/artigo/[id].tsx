import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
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
  fetchArticleTranslationLanguages,
  fetchArticleTranslation,
  registerArticleView,
  parseArticleBlocks,
  ARTICLE_SHARE_BASE,
  type ArticleDetail,
  type ArticleListItem,
  type ArticleBlock,
  type ArticleTranslation,
} from "@/services/api/articles";

function fmtDate(dateStr: string | null): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

const LANG_LABELS: Record<string, string> = { pt: "PT", en: "EN", es: "ES", fr: "FR", it: "IT" };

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

  // Translation state
  const [transLangs, setTransLangs]   = useState<string[]>([]);
  const [activeLang, setActiveLang]   = useState("pt");
  const [translation, setTranslation] = useState<ArticleTranslation | null>(null);
  const [transLoading, setTransLoading] = useState(false);
  // Monotonically-increasing counter; every switchLang call captures the value
  // before its await. If the counter has moved on (slug changed or another lang
  // was tapped while fetching), the stale result is discarded.
  const switchGenRef = useRef(0);

  const topPad    = Platform.OS === "web" ? 24 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : insets.bottom;

  useEffect(() => {
    if (!slug) return;
    // `cancelled` prevents stale async results from a prior slug applying to the
    // current screen when the user navigates quickly between articles.
    let cancelled = false;
    // Invalidate any in-flight switchLang request from the previous slug.
    switchGenRef.current += 1;
    setLoading(true);
    setNotFound(false);
    setActiveLang("pt");
    setTranslation(null);
    setTransLangs([]);
    setTransLoading(false);

    (async () => {
      const res = await fetchArticle(String(slug));
      if (cancelled) return;
      if (!res) { setNotFound(true); setLoading(false); return; }
      setArticle(res.article);
      setIsAuthor(res.is_author);
      setBlocks(parseArticleBlocks(res.article.content));
      setLoading(false);

      // Register a view — best-effort, never blocks the UI.
      registerArticleView(String(slug));

      // Load translation languages in the background (non-blocking).
      fetchArticleTranslationLanguages(String(slug))
        .then((langs) => { if (!cancelled) setTransLangs(langs); })
        .catch(() => {});

      // Load "more from this author".
      const list = await fetchArticlesByAuthor(res.article.author.id, { limit: 3, exclude: res.article.slug });
      if (!cancelled) setMore(list);
    })();

    return () => { cancelled = true; };
  }, [slug]);

  const switchLang = async (lang: string) => {
    if (lang === activeLang) return;
    setActiveLang(lang);
    if (lang === "pt") {
      setTranslation(null);
      if (article) setBlocks(parseArticleBlocks(article.content));
      return;
    }
    // Capture the generation before the await. If slug changes or another pill
    // is tapped while this fetch is in-flight, switchGenRef.current will have
    // moved on and we discard the stale result.
    const gen = ++switchGenRef.current;
    setTransLoading(true);
    try {
      const t = await fetchArticleTranslation(String(slug), lang);
      if (switchGenRef.current !== gen) return;
      setTranslation(t ?? null);
      if (t) {
        setBlocks(parseArticleBlocks(t.content));
      } else {
        // Translation fetch returned null (e.g. 404) — fall back to PT.
        setActiveLang("pt");
        if (article) setBlocks(parseArticleBlocks(article.content));
      }
    } catch {
      // Network or timeout error — fall back to PT so controls stay usable.
      if (switchGenRef.current !== gen) return;
      setActiveLang("pt");
      setTranslation(null);
      if (article) setBlocks(parseArticleBlocks(article.content));
    } finally {
      if (switchGenRef.current === gen) setTransLoading(false);
    }
  };

  const onShare = async () => {
    if (!article) return;
    const title = translation?.title ?? article.title;
    try {
      await Share.share({ message: `${title} ${ARTICLE_SHARE_BASE}/${article.slug}` });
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

  const displayTitle = translation?.title ?? article.title;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Nav bar */}
      <View style={[styles.bar, { paddingTop: topPad + 8, borderBottomColor: colors.border, backgroundColor: colors.background }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Feather name="arrow-left" size={24} color={colors.foreground} /></Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={onShare} hitSlop={10}><Feather name="share-2" size={22} color={colors.foreground} /></Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: bottomPad + 40 }} showsVerticalScrollIndicator={false}>
        {/* Cover — always from master article */}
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

          {/* Title — translated when a translation is active */}
          <Text style={[styles.title, { color: colors.foreground }]}>{displayTitle}</Text>

          {/* Tags — always from master article */}
          {article.tags && article.tags.length > 0 ? (
            <View style={styles.tagsRow}>
              {article.tags.map((tag) => (
                <View key={tag} style={[styles.tagChip, { backgroundColor: colors.gold + "18", borderColor: colors.gold + "40" }]}>
                  <Text style={[styles.tagChipText, { color: colors.gold }]}>{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Author row — always from master article */}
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

          {/* Language selector — shown only when translations are available */}
          {transLangs.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.langScroll}
              contentContainerStyle={styles.langRow}
            >
              {[{ code: "pt" }, ...transLangs.map((l) => ({ code: l }))].map(({ code }) => {
                const active = activeLang === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => switchLang(code)}
                    disabled={transLoading}
                    style={[
                      styles.langPill,
                      {
                        borderColor: active ? colors.gold : colors.border,
                        backgroundColor: active ? colors.gold + "18" : "transparent",
                      },
                    ]}
                  >
                    <Text style={[styles.langPillText, { color: active ? colors.gold : colors.mutedForeground }]}>
                      {LANG_LABELS[code] ?? code.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
              {transLoading ? (
                <ActivityIndicator size="small" color={colors.gold} style={{ marginLeft: 6 }} />
              ) : null}
            </ScrollView>
          ) : null}

          {/* Views (author only) */}
          {isAuthor ? (
            <View style={[styles.viewsRow, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
              <Feather name="eye" size={14} color={colors.mutedForeground} />
              <Text style={[styles.viewsText, { color: colors.mutedForeground }]}>
                {t("articles.views_count", { count: article.views_count ?? 0 })}
              </Text>
            </View>
          ) : null}

          {/* Body — blocks re-parsed from translation content when active */}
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
  container:    { flex: 1 },
  bar:          { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  center:       { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  cover:        { width: "100%", height: 220 },
  content:      { padding: 16, gap: 12 },
  metaRow:      { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText:     { fontSize: 12 },
  dot:          { fontSize: 12 },
  title:        { fontSize: 26, fontWeight: "900", lineHeight: 33 },
  tagsRow:      { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tagChip:      { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  tagChipText:  { fontSize: 12, fontWeight: "700" },
  authorRow:    { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  authorName:   { fontSize: 15, fontWeight: "800" },
  authorSub:    { fontSize: 12, marginTop: 2 },
  langScroll:   { marginVertical: 2 },
  langRow:      { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  langPill:     { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  langPillText: { fontSize: 12, fontWeight: "700" },
  viewsRow:     { flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  viewsText:    { fontSize: 13, fontWeight: "600" },
  body:         { gap: 14, marginTop: 6 },
  para:         { fontSize: 16, lineHeight: 25 },
  h2:           { fontSize: 21, fontWeight: "800", lineHeight: 28, marginTop: 6 },
  h3:           { fontSize: 18, fontWeight: "800", lineHeight: 24, marginTop: 4 },
  liRow:        { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  liBullet:     { fontSize: 16, lineHeight: 25, fontWeight: "800" },
  moreSection:  { marginTop: 28, gap: 12 },
  moreTitle:    { fontSize: 18, fontWeight: "800" },
  miniCard:     { flexDirection: "row", gap: 12, padding: 10, borderWidth: 1, alignItems: "center" },
  miniCover:    { width: 72, height: 72, borderRadius: 10 },
  miniTitle:    { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  emptyText:    { fontSize: 15, textAlign: "center" },
});
