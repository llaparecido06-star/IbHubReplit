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

type SectionItem = { label: string | null; text: string };
type Section = { title: string; body?: string; items?: SectionItem[] };

function SectionContent({ section, bodyColor }: { section: Section; bodyColor: string }) {
  if (section.body) {
    return <Text style={[styles.sectionBody, { color: bodyColor }]}>{section.body}</Text>;
  }
  if (section.items) {
    return (
      <View style={{ gap: 8 }}>
        {section.items.map((item, i) => (
          <Text key={i} style={[styles.sectionBody, { color: bodyColor }]}>
            {item.label ? <Text style={{ fontWeight: "700" }}>{item.label}: </Text> : null}
            {item.text}
          </Text>
        ))}
      </View>
    );
  }
  return null;
}

export default function TermsOfUseScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  const sections: Section[] = useMemo(() => [
    {
      title: t("terms_of_use.s1_title"),
      body: t("terms_of_use.s1_body"),
    },
    {
      title: t("terms_of_use.s2_title"),
      body: t("terms_of_use.s2_body"),
    },
    {
      title: t("terms_of_use.s3_title"),
      items: [
        { label: null, text: t("terms_of_use.s3_0") },
        { label: t("terms_of_use.s3_billing_label"), text: t("terms_of_use.s3_billing") },
        { label: t("terms_of_use.s3_auto_label"), text: t("terms_of_use.s3_auto") },
        { label: t("terms_of_use.s3_renew_label"), text: t("terms_of_use.s3_renew") },
        { label: t("terms_of_use.s3_manage_label"), text: t("terms_of_use.s3_manage") },
        { label: t("terms_of_use.s3_cancel_label"), text: t("terms_of_use.s3_cancel") },
      ],
    },
    {
      title: t("terms_of_use.s4_title"),
      items: [
        { label: null, text: t("terms_of_use.s4_0") },
        { label: t("terms_of_use.s4_zero_label"), text: t("terms_of_use.s4_zero") },
        { label: t("terms_of_use.s4_report_label"), text: t("terms_of_use.s4_report") },
      ],
    },
    {
      title: t("terms_of_use.s5_title"),
      body: t("terms_of_use.s5_body"),
    },
    {
      title: t("terms_of_use.s6_title"),
      body: t("terms_of_use.s6_body"),
    },
    {
      title: t("terms_of_use.s7_title"),
      body: t("terms_of_use.s7_body"),
    },
    {
      title: t("terms_of_use.s8_title"),
      body: t("terms_of_use.s8_body"),
    },
    {
      title: t("terms_of_use.s9_title"),
      body: t("terms_of_use.s9_body"),
    },
    {
      title: t("terms_of_use.s10_title"),
      body: t("terms_of_use.s10_body"),
    },
    {
      title: t("terms_of_use.s11_title"),
      body: t("terms_of_use.s11_body"),
    },
  ], [t]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>{t("terms_of_use.title")}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <Text style={[styles.lastUpdated, { color: colors.mutedForeground }]}>
            {t("terms_of_use.last_updated")}
          </Text>
          <Text style={[styles.intro, { color: colors.navy }]}>
            {t("terms_of_use.intro")}
          </Text>
        </View>

        {sections.map((section, i) => (
          <View key={i} style={[styles.sectionCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionDot, { backgroundColor: colors.gold }]} />
              <Text style={[styles.sectionTitle, { color: colors.navy }]}>{section.title}</Text>
            </View>
            <SectionContent section={section} bodyColor={colors.foreground} />
          </View>
        ))}

        <View style={[styles.footerCard, { backgroundColor: colors.gold + "15", borderColor: colors.gold + "40" }]}>
          <Feather name="info" size={16} color={colors.gold} />
          <Text style={[styles.footerText, { color: colors.navy }]}>
            {t("terms_of_use.footer")}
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
