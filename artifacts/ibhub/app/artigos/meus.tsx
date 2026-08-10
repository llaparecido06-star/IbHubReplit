import { useRouter, useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import {
  fetchMyArticles,
  updateArticle,
  deleteArticle,
  type ArticleListItem,
} from "@/services/api/articles";

function fmtDate(dateStr: string | null): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

export default function MyArticlesScreen() {
  const { t }  = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [articles, setArticles]   = useState<ArticleListItem[]>([]);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId]       = useState<string | null>(null);

  const topPad    = Platform.OS === "web" ? 24 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : insets.bottom;

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const list = await fetchMyArticles();
    setArticles(list);
    if (!silent) setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(true); }, [load]));

  React.useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const togglePublish = async (item: ArticleListItem) => {
    setBusyId(item.id);
    const publish = !item.published_at;
    const updated = await updateArticle(item.id, { publish });
    if (updated) {
      setArticles((prev) => prev.map((a) => (a.id === item.id ? { ...a, published_at: updated.published_at } : a)));
    } else {
      Alert.alert(t("common.error"), t("articles.action_error"));
    }
    setBusyId(null);
  };

  const confirmDelete = (item: ArticleListItem) => {
    Alert.alert(
      t("articles.delete_title"),
      t("articles.delete_message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("articles.delete_confirm"),
          style: "destructive",
          onPress: async () => {
            setBusyId(item.id);
            const ok = await deleteArticle(item.id);
            if (ok) setArticles((prev) => prev.filter((a) => a.id !== item.id));
            else Alert.alert(t("common.error"), t("articles.action_error"));
            setBusyId(null);
          },
        },
      ],
    );
  };

  const Card = ({ item }: { item: ArticleListItem }) => {
    const published = !!item.published_at;
    return (
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
        <View style={styles.cardTop}>
          {item.cover_url ? (
            <Image source={{ uri: item.cover_url }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, { backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" }]}>
              <Feather name="file-text" size={22} color={colors.mutedForeground} />
            </View>
          )}
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]} numberOfLines={2}>{item.title}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { backgroundColor: published ? "#16a34a18" : colors.secondary, borderColor: published ? "#16a34a55" : colors.border }]}>
                <Text style={[styles.badgeText, { color: published ? "#16a34a" : colors.mutedForeground }]}>
                  {published ? t("articles.status_published") : t("articles.status_draft")}
                </Text>
              </View>
              <View style={styles.viewsInline}>
                <Feather name="eye" size={12} color={colors.mutedForeground} />
                <Text style={[styles.viewsInlineText, { color: colors.mutedForeground }]}>{item.views_count ?? 0}</Text>
              </View>
            </View>
            <Text style={[styles.dateText, { color: colors.mutedForeground }]}>{fmtDate(item.published_at ?? item.created_at)}</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.border }]}
            onPress={() => router.push(`/artigo/editar/${item.id}` as any)}
            disabled={busyId === item.id}
          >
            <Feather name="edit-2" size={14} color={colors.foreground} />
            <Text style={[styles.actionText, { color: colors.foreground }]}>{t("articles.edit")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.border }]}
            onPress={() => togglePublish(item)}
            disabled={busyId === item.id}
          >
            {busyId === item.id ? (
              <ActivityIndicator size="small" color={colors.foreground} />
            ) : (
              <>
                <Feather name={published ? "eye-off" : "upload"} size={14} color={colors.foreground} />
                <Text style={[styles.actionText, { color: colors.foreground }]}>
                  {published ? t("articles.unpublish") : t("articles.publish")}
                </Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.destructive + "55" }]}
            onPress={() => confirmDelete(item)}
            disabled={busyId === item.id}
          >
            <Feather name="trash-2" size={14} color={colors.destructive} />
            <Text style={[styles.actionText, { color: colors.destructive }]}>{t("articles.delete")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.background, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Feather name="arrow-left" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>{t("articles.my_articles")}</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <TouchableOpacity
          style={[styles.writeBtn, { backgroundColor: colors.gold }]}
          onPress={() => router.push("/artigo/novo" as any)}
        >
          <Feather name="edit-3" size={16} color={colors.navy} />
          <Text style={[styles.writeBtnText, { color: colors.navy }]}>{t("articles.write")}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.navy} /></View>
      ) : (
        <FlatList
          data={articles}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <Card item={item} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.navy} />}
          contentContainerStyle={{ padding: 16, rowGap: 14, paddingBottom: bottomPad + 40 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Feather name="file-text" size={40} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>{t("articles.my_empty")}</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1 },
  header:     { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  headerTitle:{ fontSize: 22, fontWeight: "800" },
  writeBtn:   { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 46, borderRadius: 12 },
  writeBtnText: { fontSize: 15, fontWeight: "700" },
  center:     { flex: 1, alignItems: "center", justifyContent: "center" },
  card:       { borderWidth: 1, padding: 14, gap: 12 },
  cardTop:    { flexDirection: "row", gap: 12 },
  thumb:      { width: 72, height: 72, borderRadius: 10 },
  cardTitle:  { fontSize: 15, fontWeight: "800", lineHeight: 21 },
  badgeRow:   { flexDirection: "row", alignItems: "center", gap: 10 },
  badge:      { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  badgeText:  { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  viewsInline:{ flexDirection: "row", alignItems: "center", gap: 4 },
  viewsInlineText: { fontSize: 12, fontWeight: "600" },
  dateText:   { fontSize: 12 },
  actions:    { flexDirection: "row", gap: 8 },
  actionBtn:  { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, height: 38, borderRadius: 10, borderWidth: 1 },
  actionText: { fontSize: 12, fontWeight: "700" },
  empty:      { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 12 },
  emptyText:  { fontSize: 15, textAlign: "center" },
});
