import { useRouter } from "expo-router";
import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";

const BASES = [
  { name: "Brasil", icon: "🇧🇷", description: "Importação, exportação, varejo e mercado brasileiro." },
  { name: "Global", icon: "🌍", description: "Comércio internacional de vinhos em 63 países." },
  { name: "Argentina", icon: "🇦🇷", description: "Exportações argentinas de vinho." },
  { name: "Chile", icon: "🇨🇱", description: "Exportações chilenas de vinho." },
  { name: "Colômbia", icon: "🇨🇴", description: "Importações de vinho na Colômbia." },
  { name: "México", icon: "🇲🇽", description: "Importações de vinho no México." },
];

export default function MarketAIPublicScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const openAuth = (path: "login" | "register") => {
    router.push({
      pathname: `/(auth)/${path}`,
      params: { redirect: "market-ai" },
    } as any);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 10, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <Feather name="arrow-left" size={21} color={colors.gold} />
        </TouchableOpacity>
        <View style={styles.headerBrand}>
          <Feather name="cpu" size={19} color={colors.gold} />
          <Text style={[styles.headerTitle, { color: colors.foreground }]}>IA de Mercado</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { backgroundColor: colors.navy }]}>
          <View style={[styles.heroIcon, { backgroundColor: `${colors.gold}20`, borderColor: colors.gold }]}>
            <Feather name="cpu" size={31} color={colors.gold} />
          </View>
          <Text style={[styles.eyebrow, { color: colors.gold }]}>IDEAL.BI × IBHUB</Text>
          <Text style={styles.heroTitle}>Inteligência para o mercado de vinhos</Text>
          <Text style={styles.heroText}>
            Encontre respostas sobre importação, exportação, varejo e tendências com dados especializados.
          </Text>
        </View>

        <View style={styles.intro}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Como funciona</Text>
          <View style={styles.steps}>
            {[
              ["1", "Escolha uma base", "Selecione o mercado que deseja analisar."],
              ["2", "Faça sua pergunta", "A IA interpreta os dados para você."],
              ["3", "Tome decisões melhores", "Receba uma análise clara e prática."],
            ].map(([number, title, text]) => (
              <View key={number} style={styles.step}>
                <View style={[styles.stepNumber, { backgroundColor: `${colors.gold}20` }]}>
                  <Text style={[styles.stepNumberText, { color: colors.gold }]}>{number}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stepTitle, { color: colors.foreground }]}>{title}</Text>
                  <Text style={[styles.stepText, { color: colors.mutedForeground }]}>{text}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.basesHeader}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Explore as bases disponíveis</Text>
          <Text style={[styles.sectionSubtitle, { color: colors.mutedForeground }]}>Veja o que você poderá consultar.</Text>
        </View>
        <View style={styles.bases}>
          {BASES.map(base => (
            <TouchableOpacity
              key={base.name}
              style={[styles.baseCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => openAuth("login")}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${base.name}. Entrar para explorar`}
            >
              <View style={styles.baseTop}>
                <Text style={styles.baseIcon}>{base.icon}</Text>
                <Feather name="lock" size={14} color={colors.gold} />
              </View>
              <Text style={[styles.baseName, { color: colors.foreground }]}>{base.name}</Text>
              <Text style={[styles.baseDescription, { color: colors.mutedForeground }]}>{base.description}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={[styles.cta, { backgroundColor: colors.card, borderColor: `${colors.gold}55` }]}>
          <Text style={[styles.ctaTitle, { color: colors.foreground }]}>Pronto para consultar o mercado?</Text>
          <Text style={[styles.ctaText, { color: colors.mutedForeground }]}>
            Entre ou crie sua conta para começar a usar a IA de Mercado.
          </Text>
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: colors.gold }]}
            onPress={() => openAuth("register")}
            activeOpacity={0.85}
          >
            <Text style={[styles.primaryButtonText, { color: colors.navy }]}>Criar conta grátis</Text>
            <Feather name="arrow-right" size={17} color={colors.navy} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => openAuth("login")} style={styles.loginButton} activeOpacity={0.8}>
            <Text style={[styles.loginButtonText, { color: colors.foreground }]}>Já tenho uma conta</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.footnote, { color: colors.mutedForeground }]}>
          O cadastro é necessário para proteger seu histórico e controlar seus créditos de IA.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { minHeight: 59, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, borderBottomWidth: 1 },
  backButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerBrand: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { fontSize: 16, fontWeight: "800" },
  content: { padding: 16 },
  hero: { borderRadius: 22, padding: 24, alignItems: "center", overflow: "hidden" },
  heroIcon: { width: 70, height: 70, borderRadius: 35, alignItems: "center", justifyContent: "center", borderWidth: 1, marginBottom: 17 },
  eyebrow: { fontSize: 10, fontWeight: "900", letterSpacing: 2, marginBottom: 10 },
  heroTitle: { color: "#fff", fontSize: 26, lineHeight: 32, fontWeight: "900", textAlign: "center" },
  heroText: { color: "rgba(255,255,255,0.72)", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 12 },
  intro: { paddingTop: 26 },
  sectionTitle: { fontSize: 18, fontWeight: "900" },
  steps: { gap: 15, marginTop: 16 },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepNumber: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  stepNumberText: { fontSize: 14, fontWeight: "900" },
  stepTitle: { fontSize: 14, fontWeight: "800" },
  stepText: { fontSize: 12, lineHeight: 18, marginTop: 2 },
  basesHeader: { marginTop: 30, marginBottom: 14 },
  sectionSubtitle: { fontSize: 13, marginTop: 5 },
  bases: { gap: 10 },
  baseCard: { borderWidth: 1, borderRadius: 14, padding: 14 },
  baseTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  baseIcon: { fontSize: 24 },
  baseName: { fontSize: 15, fontWeight: "900", marginTop: 8 },
  baseDescription: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  cta: { marginTop: 26, borderWidth: 1, borderRadius: 16, padding: 18 },
  ctaTitle: { fontSize: 16, fontWeight: "900" },
  ctaText: { fontSize: 13, lineHeight: 19, marginTop: 5 },
  primaryButton: { minHeight: 48, borderRadius: 11, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 16 },
  primaryButtonText: { fontSize: 14, fontWeight: "900" },
  loginButton: { alignItems: "center", paddingVertical: 13 },
  loginButtonText: { fontSize: 13, fontWeight: "800" },
  footnote: { fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 16, paddingHorizontal: 12 },
});