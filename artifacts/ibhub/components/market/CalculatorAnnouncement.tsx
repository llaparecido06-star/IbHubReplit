import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { TAX_TONE as T } from "@workspace/import-tax";
import { useCalculatorAnnouncement } from "@/hooks/useCalculatorAnnouncement";

const TITLE = "Calculadora de importação pós-reforma";
const BODY = "Veja como a reforma pode impactar o custo da sua importação e o preço de venda. Simule sua operação e antecipe os impactos no caixa. Projeção gerencial com premissas editáveis, sem economia garantida.";
const STEPS = ["Custos da carga", "Tributos", "Preço final"];

export default function CalculatorAnnouncement() {
  const { showPopup, showBanner, error, onClosePopup, onDismissBanner, onOpenCalculator, retry } = useCalculatorAnnouncement();
  const insets = useSafeAreaInsets();
  if (!showPopup && !showBanner && !error) return null;

  return (
    <View style={{ gap: 10, marginVertical: 14 }}>
      {error && (
        <View style={s.err} accessibilityLiveRegion="polite" testID="calculator-announcement-error">
          <Feather name="alert-triangle" size={14} color={T.amber} />
          <Text style={s.errText}>{error}</Text>
          <Pressable onPress={retry} style={s.errBtn} accessibilityRole="button" testID="button-calculator-notice-retry">
            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>Tentar novamente</Text>
          </Pressable>
        </View>
      )}

      {showBanner && (
        <View style={s.banner} accessibilityLabel={TITLE} testID="calculator-announcement-banner">
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingRight: 30 }}>
            <View style={[s.icon, s.iconSm]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Feather name="bar-chart-2" size={17} color={T.navy} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>NOVO NO MERCADO</Text>
              <Text style={s.bannerTitle} accessibilityRole="header">{TITLE}</Text>
              <Text style={s.bannerText}>Veja como a reforma pode afetar seu caixa, custo e preço de venda.</Text>
            </View>
          </View>
          <Pressable onPress={onOpenCalculator} style={({ pressed }) => [s.cta, pressed && { opacity: 0.85 }]} accessibilityRole="button"
            testID="button-calculator-announcement-open-banner">
            <Text style={s.ctaText}>Simular minha importação</Text>
            <Feather name="arrow-right" size={15} color={T.navy} />
          </Pressable>
          <Pressable onPress={onDismissBanner} style={s.x} hitSlop={8} accessibilityRole="button"
            accessibilityLabel="Dispensar aviso da calculadora" testID="button-calculator-banner-dismiss">
            <Feather name="x" size={17} color="#c8cfd9" />
          </Pressable>
        </View>
      )}

      <Modal visible={showPopup} transparent animationType="fade" onRequestClose={onClosePopup} statusBarTranslucent>
        <View style={[s.overlay, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClosePopup} accessibilityLabel="Fechar" accessibilityRole="button" />
          <View style={[s.dialog, { maxHeight: "100%" }]} accessibilityViewIsModal testID="calculator-announcement-popup">
            <ScrollView style={{ flexGrow: 0 }} bounces={false} contentContainerStyle={{ flexGrow: 0 }}>
            <View style={s.hero}>
              <View style={s.ring} pointerEvents="none" />
              <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Feather name="bar-chart-2" size={24} color={T.navy} />
              </View>
              <Text style={[s.eyebrow, { marginTop: 12 }]}>NOVO NO MERCADO</Text>
              <Text style={s.title} accessibilityRole="header">{TITLE}</Text>
            </View>
            <View style={{ padding: 18, gap: 14 }}>
              <Text style={s.body}>{BODY}</Text>
              <View style={s.steps} accessibilityLabel="Etapas: custos da carga, tributos, preço final">
                {STEPS.map((l, i) => (
                  <View key={l} style={s.step}>
                    <View style={s.stepNum}><Text style={s.stepNumText}>{i + 1}</Text></View>
                    <Text style={s.stepText}>{l}</Text>
                  </View>
                ))}
              </View>
              <Pressable onPress={onOpenCalculator} style={({ pressed }) => [s.cta, pressed && { opacity: 0.85 }]} accessibilityRole="button"
                testID="button-calculator-announcement-open-popup">
                <Text style={s.ctaText}>Simular minha importação</Text>
                <Feather name="arrow-right" size={15} color={T.navy} />
              </Pressable>
              <Pressable onPress={onClosePopup} style={s.later} accessibilityRole="button" testID="button-calculator-announcement-later">
                <Text style={{ color: T.navy, fontSize: 14, fontWeight: "700" }}>Agora não</Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  err: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, padding: 10, borderRadius: 10, backgroundColor: T.amberBg, borderWidth: 1, borderColor: T.amberLine },
  errText: { flex: 1, color: T.amber, fontSize: 12.5, fontWeight: "600" },
  errBtn: { backgroundColor: T.amber, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  banner: { backgroundColor: T.navy, borderRadius: 14, borderTopWidth: 3, borderTopColor: T.gold, padding: 14, gap: 12 },
  bannerTitle: { color: "#f5f0e8", fontSize: 15, fontWeight: "800", marginTop: 2 },
  bannerText: { color: "#c8cfd9", fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  x: { position: "absolute", top: 6, right: 6, width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  icon: { width: 48, height: 48, borderRadius: 13, backgroundColor: T.gold, alignItems: "center", justifyContent: "center" },
  iconSm: { width: 38, height: 38, borderRadius: 10 },
  eyebrow: { color: T.gold, fontSize: 10.5, fontWeight: "800", letterSpacing: 1.3 },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, borderRadius: 12, backgroundColor: T.gold, paddingHorizontal: 16 },
  ctaText: { color: T.navy, fontSize: 15, fontWeight: "800" },
  overlay: { flex: 1, justifyContent: "center", paddingHorizontal: 20, backgroundColor: "rgba(13,27,42,0.62)" },
  dialog: { backgroundColor: "#fff", borderRadius: 18, overflow: "hidden", maxWidth: 440, width: "100%", alignSelf: "center" },
  hero: { backgroundColor: T.navy, borderTopWidth: 3, borderTopColor: T.gold, padding: 20, overflow: "hidden" },
  ring: { position: "absolute", right: -50, top: -60, width: 170, height: 170, borderRadius: 85, borderWidth: 22, borderColor: "rgba(201,168,76,0.08)" },
  title: { color: "#f5f0e8", fontSize: 20, fontWeight: "800", lineHeight: 25, marginTop: 4 },
  body: { color: "#3d4a5c", fontSize: 14, lineHeight: 21 },
  steps: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  step: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, borderRadius: 999, backgroundColor: T.goldSoft },
  stepNum: { width: 18, height: 18, borderRadius: 9, backgroundColor: T.navy, alignItems: "center", justifyContent: "center" },
  stepNumText: { color: T.gold, fontSize: 10.5, fontWeight: "800" },
  stepText: { color: T.navy, fontSize: 12, fontWeight: "700" },
  later: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: T.line },
});
