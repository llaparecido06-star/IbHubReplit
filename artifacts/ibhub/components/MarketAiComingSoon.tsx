import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

/**
 * Tela "Em breve" da IA de Mercado — exibida para usuários sem acesso
 * enquanto o módulo não é lançado oficialmente. Mostra um mock de chat
 * desfocado (blur) com um selo central.
 */
export default function MarketAiComingSoon() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Mock de conteúdo atrás do blur */}
      <View style={styles.mock}>
        <View style={styles.mockHeader}>
          <View style={styles.mockLogo} />
          <View style={styles.mockTitle} />
        </View>
        {[0.9, 0.65, 0.8, 0.5, 0.72, 0.6].map((w, i) => (
          <View
            key={i}
            style={[
              styles.bubble,
              i % 2 === 0 ? styles.bubbleLeft : styles.bubbleRight,
              { width: `${w * 100}%` },
            ]}
          />
        ))}
        <View style={styles.mockInput} />
      </View>

      <BlurView intensity={35} tint="dark" style={StyleSheet.absoluteFill} />
      {/* Véu extra para plataformas onde o blur é fraco (Android) */}
      <View style={styles.veil} />

      <View style={styles.center} pointerEvents="none">
        <View style={styles.badge}>
          <Feather name="cpu" size={34} color={GOLD} />
        </View>
        <Text style={styles.title}>{t("market_ai.title")}</Text>
        <Text style={styles.soon}>{t("market_ai.coming_soon")}</Text>
        <Text style={styles.subtitle}>{t("market_ai.subtitle")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: NAVY },
  mock: { flex: 1, padding: 20, gap: 14 },
  mockHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  mockLogo: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(201,168,76,0.5)" },
  mockTitle: { width: 140, height: 16, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.25)" },
  bubble: { height: 54, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.14)" },
  bubbleLeft: { alignSelf: "flex-start" },
  bubbleRight: { alignSelf: "flex-end", backgroundColor: "rgba(201,168,76,0.28)" },
  mockInput: { height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.18)", marginTop: "auto" },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(13,27,42,0.55)" },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: 32 },
  badge: {
    width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(201,168,76,0.12)", borderWidth: 1.5, borderColor: GOLD, marginBottom: 18,
  },
  title: { color: "#fff", fontSize: 24, fontWeight: "800", marginBottom: 6 },
  soon: {
    color: GOLD, fontSize: 13, fontWeight: "800", letterSpacing: 4,
    borderWidth: 1, borderColor: GOLD, borderRadius: 999,
    paddingHorizontal: 14, paddingVertical: 5, overflow: "hidden", marginBottom: 14,
  },
  subtitle: { color: "rgba(255,255,255,0.75)", fontSize: 14, lineHeight: 21, textAlign: "center" },
});
