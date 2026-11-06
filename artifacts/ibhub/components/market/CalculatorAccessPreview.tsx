import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { BlurView } from "expo-blur";
import { Feather } from "@/components/ui/Icon";
import { TAX_TONE as T } from "@workspace/import-tax";

const WIDTHS = ["62%", "48%", "70%", "54%", "66%", "50%"] as const;

/** Static, decorative locked preview. No real calculator, inputs or values. */
export default function CalculatorAccessPreview() {
  const canShowPlans = Platform.OS === "ios";
  return (
    <View style={s.card} testID="calculator-locked-preview">
      <View style={s.head}>
        <View style={s.ring} pointerEvents="none" />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Feather name="bar-chart-2" size={22} color={T.navy} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>HOJE 2026 VS CENÁRIO 2027</Text>
            <Text style={s.title} accessibilityRole="header">Calculadora de importação pós-reforma</Text>
          </View>
        </View>
        <Text style={s.headText}>Simule o impacto da reforma no caixa, no custo e no preço de venda da sua importação.</Text>
      </View>

      <View style={s.body}>
        {/* Blur decorative placeholders only; never mount usable inputs or real results. */}
        <View style={s.ghost} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {WIDTHS.map((w, i) => (
            <View key={i} style={{ gap: 6 }}>
              <View style={[s.line, { width: w }]} />
              <View style={s.box} />
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            {[0, 1, 2].map(i => <View key={i} style={s.miniCard}><View style={[s.line, { width: "60%" }]} /><View style={s.goldLine} /></View>)}
          </View>
        </View>
        <BlurView intensity={24} tint="light" experimentalBlurMethod="dimezisBlurView"
          style={s.veil} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <View style={s.lock}>
          <View style={s.lockIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Feather name="lock" size={19} color={T.gold} />
          </View>
          <Text style={s.lockTitle}>Disponível a partir do Starter</Text>
          <Text style={s.lockText}>
            {canShowPlans ? "Compare hoje e o cenário da reforma com as premissas da sua operação." : "Esta ferramenta requer acesso ao plano Starter ou superior na sua conta."}
          </Text>
          {canShowPlans && (
            <Pressable onPress={() => router.push("/subscription")} style={({ pressed }) => [s.cta, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" testID="button-calculator-plans">
              <Text style={s.ctaText}>Ver planos</Text>
              <Feather name="arrow-right" size={15} color={T.navy} />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: T.line, backgroundColor: "#fff" },
  head: { backgroundColor: T.navy, borderTopWidth: 3, borderTopColor: T.gold, padding: 18, gap: 10, overflow: "hidden" },
  ring: { position: "absolute", right: -50, top: -60, width: 170, height: 170, borderRadius: 85, borderWidth: 22, borderColor: "rgba(201,168,76,0.08)" },
  icon: { width: 48, height: 48, borderRadius: 13, backgroundColor: T.gold, alignItems: "center", justifyContent: "center" },
  eyebrow: { color: T.gold, fontSize: 10.5, fontWeight: "800", letterSpacing: 1.3 },
  title: { color: "#f5f0e8", fontSize: 19, fontWeight: "800", lineHeight: 24, marginTop: 2 },
  headText: { color: "#c8cfd9", fontSize: 13.5, lineHeight: 19 },
  body: { minHeight: 320 },
  ghost: { padding: 18, gap: 12, opacity: 0.35 },
  line: { height: 9, borderRadius: 5, backgroundColor: "rgba(13,27,42,0.25)" },
  box: { height: 40, borderRadius: 10, backgroundColor: T.paper, borderWidth: 1, borderColor: "#d8dce2" },
  miniCard: { flex: 1, padding: 10, gap: 6, borderRadius: 10, backgroundColor: T.goldSoft },
  goldLine: { height: 12, borderRadius: 6, width: "80%", backgroundColor: T.gold },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(251,250,246,0.72)" },
  lock: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: 22, gap: 8 },
  lockIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: T.navy, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  lockTitle: { color: T.navy, fontSize: 16, fontWeight: "800", textAlign: "center" },
  lockText: { color: "#3d4a5c", fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 320 },
  cta: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46, borderRadius: 12, backgroundColor: T.gold, paddingHorizontal: 20 },
  ctaText: { color: T.navy, fontSize: 15, fontWeight: "800" },
});
