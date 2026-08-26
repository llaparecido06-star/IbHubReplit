import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useTranslation } from "react-i18next";

export default function PrivacyPolicyScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  const sections = useMemo(() => [
    { title: t("privacy_policy.s1_title"), body: t("privacy_policy.s1_body") },
    { title: t("privacy_policy.s2_title"), body: t("privacy_policy.s2_body") },
    { title: t("privacy_policy.s3_title"), body: t("privacy_policy.s3_body") },
    { title: t("privacy_policy.s4_title"), body: t("privacy_policy.s4_body") },
    { title: t("privacy_policy.s5_title"), body: t("privacy_policy.s5_body") },
    { title: t("privacy_policy.s6_title"), body: t("privacy_policy.s6_body") },
    { title: t("privacy_policy.s7_title"), body: t("privacy_policy.s7_body") },
    { title: t("privacy_policy.s8_title"), body: t("privacy_policy.s8_body") },
    { title: t("privacy_policy.s9_title"), body: t("privacy_policy.s9_body") },
    { title: t("privacy_policy.s10_title"), body: t("privacy_policy.s10_body") },
    { title: t("privacy_policy.s11_title"), body: t("privacy_policy.s11_body") },
    { title: t("privacy_policy.s12_title"), body: t("privacy_policy.s12_body") },
  ], [t]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>{t("privacy_policy.title")}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <Text style={[styles.lastUpdated, { color: colors.mutedForeground }]}>
            {t("privacy_policy.last_updated")}
          </Text>
          <Text style={[styles.intro, { color: colors.navy }]}>
            {t("privacy_policy.intro")}
          </Text>
        </View>

        {sections.map((section, i) => (
          <View key={i} style={[styles.sectionCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionDot, { backgroundColor: colors.gold }]} />
              <Text style={[styles.sectionTitle, { color: colors.navy }]}>{section.title}</Text>
            </View>
            <Text style={[styles.sectionBody, { color: colors.foreground }]}>{section.body}</Text>
          </View>
        ))}

        <View style={[styles.footerCard, { backgroundColor: colors.gold + "15", borderColor: colors.gold + "40" }]}>
          <Feather name="shield" size={16} color={colors.gold} />
          <Text style={[styles.footerText, { color: colors.navy }]}>
            {t("privacy_policy.footer")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container:     { flex: 1 },
  header:        { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle:   { fontSize: 20, fontWeight: "700" },
  card:          { borderRadius: 12, borderWidth: 1, padding: 16, marginBottom: 12 },
  lastUpdated:   { fontSize: 12, marginBottom: 10 },
  intro:         { fontSize: 14, lineHeight: 22 },
  sectionCard:   { borderRadius: 12, borderWidth: 1, padding: 16, marginBottom: 10, gap: 8 },
  sectionHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  sectionDot:    { width: 6, height: 6, borderRadius: 3, marginTop: 7, flexShrink: 0 },
  sectionTitle:  { fontSize: 15, fontWeight: "700", flex: 1 },
  sectionBody:   { fontSize: 14, lineHeight: 22 },
  footerCard:    { flexDirection: "row", alignItems: "flex-start", gap: 10, borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8 },
  footerText:    { fontSize: 13, lineHeight: 20, flex: 1 },
});
