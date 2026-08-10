import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { useColors } from "@/hooks/useColors";
import {
  fetchMyIdentities,
  fetchMyArticles,
  createArticle,
  updateArticle,
  uploadArticleCover,
  plainTextToHtml,
  htmlToPlainText,
  fetchArticle,
  type PublishIdentity,
} from "@/services/api/articles";

interface Props {
  /** Existing article id when editing; undefined when creating. */
  articleId?: string;
}

export default function ArticleComposer({ articleId }: Props) {
  const { t }  = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isEditing = !!articleId;

  const [identities, setIdentities]     = useState<PublishIdentity[]>([]);
  const [selectedIdentity, setSelectedIdentity] = useState<string | null>(null); // company_page_id | null (person)
  const [title, setTitle]               = useState("");
  const [summary, setSummary]           = useState("");
  const [bodyText, setBodyText]         = useState("");
  const [tags, setTags]                 = useState<string[]>([]);
  const [tagInput, setTagInput]         = useState("");
  const [coverUrl, setCoverUrl]         = useState<string | null>(null);
  const [coverLocal, setCoverLocal]     = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [loading, setLoading]           = useState(isEditing);
  const [saving, setSaving]             = useState(false);

  const topPad    = Platform.OS === "web" ? 24 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : insets.bottom;

  // Load identities and (when editing) the existing article.
  useEffect(() => {
    (async () => {
      const idsRes = await fetchMyIdentities();
      setIdentities(idsRes.identities);

      if (isEditing && articleId) {
        // Find in "mine" first (has drafts); fall back to detail-by-slug if needed.
        const mine = await fetchMyArticles();
        const found = mine.find((a) => a.id === articleId);
        if (!found) {
          // Article not accessible (deleted, unauthorized, or bad link) — bail out.
          Alert.alert(t("common.error"), t("articles.not_found_or_forbidden"));
          router.back();
          return;
        }
        setTitle(found.title);
        setSummary(found.summary ?? "");
        setTags(found.tags ?? []);
        setCoverUrl(found.cover_url ?? null);
        setSelectedIdentity(found.company_page_id ?? null);
        // Need full content — the list item lacks it. Fetch by slug.
        const detail = await fetchArticle(found.slug);
        setBodyText(detail ? htmlToPlainText(detail.article.content) : "");
        setLoading(false);
      } else {
        // Default identity: first available (person if present)
        setSelectedIdentity(idsRes.identities[0]?.company_page_id ?? null);
      }
    })().catch(() => setLoading(false));
  }, [articleId, isEditing]);

  const pickCover = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(t("common.permission_required"), t("articles.gallery_permission"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
      base64: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setCoverLocal(asset.uri);
    setUploadingCover(true);
    try {
      const ext = asset.uri.split(".").pop()?.split("?")[0]?.toLowerCase() ?? "jpg";
      const mime = ext === "png" ? "image/png" : "image/jpeg";
      const fileName = `cover_${Date.now()}.${ext}`;
      const b64 = asset.base64;
      if (!b64) throw new Error("no base64");
      const url = await uploadArticleCover(b64, fileName, mime);
      if (url) setCoverUrl(url);
      else { setCoverLocal(null); Alert.alert(t("common.error"), t("articles.cover_upload_error")); }
    } catch {
      setCoverLocal(null);
      Alert.alert(t("common.error"), t("articles.cover_upload_error"));
    } finally {
      setUploadingCover(false);
    }
  };

  const addTag = () => {
    const v = tagInput.trim().replace(/^#/, "");
    if (!v) return;
    if (!tags.includes(v) && tags.length < 10) setTags((prev) => [...prev, v]);
    setTagInput("");
  };

  const removeTag = (tag: string) => setTags((prev) => prev.filter((x) => x !== tag));

  const save = async (publish: boolean) => {
    if (!title.trim()) { Alert.alert(t("common.error"), t("articles.title_required")); return; }
    if (!bodyText.trim()) { Alert.alert(t("common.error"), t("articles.body_required")); return; }
    setSaving(true);
    const payload = {
      title: title.trim(),
      summary: summary.trim() || undefined,
      content: plainTextToHtml(bodyText),
      cover_url: coverUrl,
      tags,
      company_page_id: selectedIdentity,
      publish,
    };
    const res = isEditing && articleId
      ? await updateArticle(articleId, payload)
      : await createArticle(payload);
    setSaving(false);
    if (res) {
      router.replace("/artigos/meus" as any);
    } else {
      Alert.alert(t("common.error"), t("articles.save_error"));
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
          <Pressable onPress={() => router.back()} hitSlop={10}><Feather name="arrow-left" size={24} color={colors.foreground} /></Pressable>
          <View style={{ flex: 1 }} />
        </View>
        <View style={styles.center}><ActivityIndicator size="large" color={colors.navy} /></View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: colors.background, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Feather name="arrow-left" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>
          {isEditing ? t("articles.edit_title") : t("articles.new_title")}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: bottomPad + 120 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Cover picker */}
          <TouchableOpacity
            style={[styles.coverPicker, { backgroundColor: colors.secondary, borderColor: colors.border, borderRadius: colors.radius }]}
            activeOpacity={0.85}
            onPress={pickCover}
            disabled={uploadingCover}
          >
            {coverLocal || coverUrl ? (
              <Image source={{ uri: coverLocal ?? coverUrl ?? "" }} style={styles.coverImg} contentFit="cover" />
            ) : (
              <View style={styles.coverPlaceholder}>
                <Feather name="image" size={30} color={colors.mutedForeground} />
                <Text style={[styles.coverHint, { color: colors.mutedForeground }]}>{t("articles.add_cover")}</Text>
              </View>
            )}
            {uploadingCover && (
              <View style={styles.coverOverlay}><ActivityIndicator color="#fff" /></View>
            )}
            {(coverLocal || coverUrl) && !uploadingCover && (
              <View style={[styles.coverEdit, { backgroundColor: colors.navy }]}>
                <Feather name="camera" size={14} color="#fff" />
              </View>
            )}
          </TouchableOpacity>

          {/* Identity selector */}
          {identities.length > 1 && (
            <View style={{ gap: 8 }}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>{t("articles.publish_as")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {identities.map((idn) => {
                  const active = (idn.company_page_id ?? null) === selectedIdentity;
                  return (
                    <TouchableOpacity
                      key={idn.company_page_id ?? "person"}
                      style={[styles.identityChip, { backgroundColor: active ? colors.navy : colors.secondary, borderColor: active ? colors.navy : colors.border }]}
                      onPress={() => setSelectedIdentity(idn.company_page_id ?? null)}
                    >
                      <Avatar uri={idn.avatar_url} name={idn.name} size={22} />
                      <Text style={[styles.identityChipText, { color: active ? "#fff" : colors.foreground }]} numberOfLines={1}>
                        {idn.name ?? (idn.kind === "person" ? t("articles.person_author") : t("articles.company_author"))}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Title */}
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>{t("articles.field_title")}</Text>
            <TextInput
              style={[styles.input, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.card }]}
              placeholder={t("articles.field_title_placeholder")}
              placeholderTextColor={colors.mutedForeground}
              value={title}
              onChangeText={setTitle}
            />
          </View>

          {/* Summary */}
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>{t("articles.field_summary")}</Text>
            <TextInput
              style={[styles.textarea, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.card }]}
              placeholder={t("articles.field_summary_placeholder")}
              placeholderTextColor={colors.mutedForeground}
              value={summary}
              onChangeText={setSummary}
              multiline
              textAlignVertical="top"
            />
          </View>

          {/* Tags */}
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>{t("articles.field_tags")}</Text>
            <View style={styles.tagInputRow}>
              <TextInput
                style={[styles.input, { flex: 1, borderColor: colors.border, color: colors.foreground, backgroundColor: colors.card }]}
                placeholder={t("articles.field_tags_placeholder")}
                placeholderTextColor={colors.mutedForeground}
                value={tagInput}
                onChangeText={setTagInput}
                onSubmitEditing={addTag}
                returnKeyType="done"
                autoCapitalize="none"
              />
              <TouchableOpacity style={[styles.tagAddBtn, { backgroundColor: colors.navy }]} onPress={addTag}>
                <Feather name="plus" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
            {tags.length > 0 && (
              <View style={styles.tagsWrap}>
                {tags.map((tag) => (
                  <View key={tag} style={[styles.tagChip, { backgroundColor: colors.gold + "18", borderColor: colors.gold + "40" }]}>
                    <Text style={[styles.tagChipText, { color: colors.gold }]}>{tag}</Text>
                    <TouchableOpacity onPress={() => removeTag(tag)} hitSlop={6}>
                      <Feather name="x" size={13} color={colors.gold} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Body */}
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>{t("articles.field_body")}</Text>
            <TextInput
              style={[styles.bodyInput, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.card }]}
              placeholder={t("articles.field_body_placeholder")}
              placeholderTextColor={colors.mutedForeground}
              value={bodyText}
              onChangeText={setBodyText}
              multiline
              textAlignVertical="top"
            />
          </View>

          {/* Actions */}
          <View style={styles.saveRow}>
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: colors.secondary, borderWidth: 1, borderColor: colors.border }]}
              onPress={() => save(false)}
              disabled={saving}
            >
              <Text style={[styles.saveBtnText, { color: colors.foreground }]}>{t("articles.save_draft")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: colors.gold }]}
              onPress={() => save(true)}
              disabled={saving}
            >
              {saving ? <ActivityIndicator color={colors.navy} /> : <Text style={[styles.saveBtnText, { color: colors.navy }]}>{t("articles.publish")}</Text>}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1 },
  header:      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  headerTitle: { fontSize: 18, fontWeight: "800" },
  center:      { flex: 1, alignItems: "center", justifyContent: "center" },
  label:       { fontSize: 13, fontWeight: "700" },
  coverPicker: { height: 170, borderWidth: 1, overflow: "hidden", justifyContent: "center", alignItems: "center" },
  coverImg:    { width: "100%", height: "100%" },
  coverPlaceholder: { alignItems: "center", gap: 8 },
  coverHint:   { fontSize: 13, fontWeight: "600" },
  coverOverlay:{ ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  coverEdit:   { position: "absolute", bottom: 10, right: 10, width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  identityChip:{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 22, borderWidth: 1, maxWidth: 220 },
  identityChipText: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  input:       { height: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 15 },
  textarea:    { minHeight: 74, borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 15 },
  bodyInput:   { minHeight: 240, borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 15, lineHeight: 22 },
  tagInputRow: { flexDirection: "row", gap: 8 },
  tagAddBtn:   { width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tagsWrap:    { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  tagChip:     { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1 },
  tagChipText: { fontSize: 13, fontWeight: "700" },
  saveRow:     { flexDirection: "row", gap: 12, marginTop: 6 },
  saveBtn:     { flex: 1, height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  saveBtnText: { fontSize: 15, fontWeight: "800" },
});
