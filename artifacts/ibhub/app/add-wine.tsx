/**
 * add-wine.tsx
 * 3-step wizard to add a wine to the Pontuação de Vinhos hub (mobile).
 *
 * Step 1 — Ficha Básica
 * Step 2 — Vinificação
 * Step 3 — Análise Sensorial + Identidade do avaliador
 */
import React, { useEffect, useState } from "react";
import {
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
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useAuth, supabase } from "@/context/AuthContext";
import {
  createHubWine,
  lookupWineByEan,
  submitHubWineReview,
  HubWine,
} from "@/services/api/wineHub";

// ── Static option lists ────────────────────────────────────────────────────────
const TIPO_OPTIONS      = ["Vinho", "Espumante", "Champagne"];
const COR_OPTIONS       = ["Tinto", "Branco", "Rosé", "Laranja"];
const DOÇURA_OPTIONS    = ["Nature", "Extra Brut", "Brut", "Seco", "Demi-Sec", "Doce"];
const BARRICA_TIPOS     = ["Carvalho Francês", "Carvalho Americano", "Misto", "Inox", "Acácia"];
const TEMP_SERVICO_OPTS = ["6–8°C", "8–10°C", "10–12°C", "12–14°C", "14–16°C", "16–18°C", "18–20°C"];
const CORPO_OPTIONS     = ["Leve", "Médio", "Encorpado"];
const ACIDEZ_OPTIONS    = ["Baixa", "Média", "Alta"];
const TANINOS_OPTIONS   = ["Baixo", "Médio", "Alto"];
const POT_EVOL_OPTIONS  = ["Pronto para beber", "No pico", "Pode evoluir", "Em declínio"];

interface CompanyOption { id: string; name: string; avatar_url: string | null }

// ── Chip picker (replaces <select> on RN) ─────────────────────────────────────
function ChipPicker({
  label, value, options, onChange, colors, required,
}: {
  label: string; value: string; options: string[];
  onChange: (v: string) => void;
  colors: ReturnType<typeof useColors>;
  required?: boolean;
}) {
  return (
    <View style={{ marginBottom: 4 }}>
      <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>
        {label}{required ? <Text style={{ color: colors.gold }}> *</Text> : null}
      </Text>
      <View style={s.chipRow}>
        {options.map((o) => {
          const active = value === o;
          return (
            <TouchableOpacity
              key={o}
              onPress={() => onChange(active ? "" : o)}
              style={[s.chip, {
                backgroundColor: active ? colors.navy : "#fff",
                borderColor: active ? colors.navy : colors.border,
              }]}
            >
              <Text style={[s.chipText, { color: active ? "#fff" : colors.mutedForeground }]}>
                {o}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ── Text field wrapper ─────────────────────────────────────────────────────────
function Field({
  label, value, onChange, placeholder, keyboardType, required, gold, colors, multiline,
}: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; keyboardType?: TextInput["props"]["keyboardType"];
  required?: boolean; gold?: boolean; colors: ReturnType<typeof useColors>;
  multiline?: boolean;
}) {
  return (
    <View style={{ marginBottom: 4 }}>
      <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>
        {label}{required ? <Text style={{ color: colors.gold }}> *</Text> : null}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        keyboardType={keyboardType}
        multiline={multiline}
        style={[
          s.input,
          { borderColor: gold ? colors.gold : colors.border, color: colors.foreground },
          multiline && { minHeight: 80, textAlignVertical: "top" },
        ]}
      />
    </View>
  );
}

// ── Step progress indicator ────────────────────────────────────────────────────
const STEP_LABELS = ["Ficha Básica", "Vinificação", "Análise"];

function StepDots({ current, colors }: { current: 1 | 2 | 3; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={s.dotsRow}>
      {STEP_LABELS.map((label, i) => {
        const num    = i + 1;
        const done   = num < current;
        const active = num === current;
        return (
          <React.Fragment key={num}>
            {i > 0 && (
              <View style={[s.connector, { backgroundColor: done ? colors.gold : colors.border }]} />
            )}
            <View style={{ alignItems: "center", gap: 4 }}>
              <View style={[s.dot, {
                backgroundColor: done || active ? (done ? colors.gold : colors.navy) : "#fff",
                borderColor: done ? colors.gold : active ? colors.navy : colors.border,
              }]}>
                <Text style={[s.dotText, { color: done || active ? "#fff" : colors.mutedForeground }]}>
                  {done ? "✓" : num}
                </Text>
              </View>
              <Text style={[s.dotLabel, {
                color: active ? colors.navy : done ? colors.gold : colors.mutedForeground,
                fontWeight: active ? "800" : "500",
              }]}>
                {label}
              </Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

// ── Evaluator identity selector ────────────────────────────────────────────────
function EvalIdentity({
  mode, onMode, companies, sourceName, onSourceName, profile, colors,
}: {
  mode: string; onMode: (m: string) => void;
  companies: CompanyOption[]; sourceName: string; onSourceName: (v: string) => void;
  profile: any; colors: ReturnType<typeof useColors>;
}) {
  const TABS: { key: string; label: string; disabled?: boolean }[] = [
    { key: "profile", label: "👤 Meu perfil" },
    { key: "company", label: "🏢 Empresa", disabled: companies.length === 0 },
    { key: "source",  label: "📰 Fonte" },
  ];

  const companyMode = mode.startsWith("company:");
  const selectedCompId = companyMode ? mode.slice("company:".length) : companies[0]?.id ?? "";
  const selectedComp   = companies.find((c) => c.id === selectedCompId) ?? companies[0] ?? null;

  return (
    <View>
      <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>IDENTIDADE DO AVALIADOR</Text>

      {/* Tab row */}
      <View style={[s.evalTabs, { backgroundColor: colors.muted }]}>
        {TABS.map((tab) => {
          const isActive = tab.key === "profile" ? mode === "profile"
                         : tab.key === "company" ? companyMode
                         : mode === "source";
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => {
                if (tab.disabled) return;
                if (tab.key === "company" && companies.length > 0) {
                  onMode(`company:${companies[0].id}`);
                } else {
                  onMode(tab.key);
                }
              }}
              style={[s.evalTab, {
                backgroundColor: isActive ? "#fff" : "transparent",
                opacity: tab.disabled ? 0.35 : 1,
              }]}
            >
              <Text style={[s.evalTabText, {
                color: isActive ? colors.navy : colors.mutedForeground,
                fontWeight: isActive ? "800" : "500",
              }]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Profile card */}
      {mode === "profile" && (
        <View style={[s.evalCard, { backgroundColor: colors.muted }]}>
          <View style={[s.evalAvatar, { backgroundColor: colors.navy }]}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
              {profile?.full_name?.charAt(0)?.toUpperCase() ?? profile?.username?.charAt(0)?.toUpperCase() ?? "?"}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.evalCardName, { color: colors.navy }]}>
              {profile?.full_name || profile?.username || "Meu perfil"}
            </Text>
            <Text style={[s.evalCardSub, { color: colors.mutedForeground }]}>
              Avaliação vinculada ao seu perfil pessoal
            </Text>
          </View>
        </View>
      )}

      {/* Company selector */}
      {companyMode && selectedComp && (
        <View>
          {companies.length > 1 && (
            <View style={s.chipRow}>
              {companies.map((c) => {
                const active = c.id === selectedCompId;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => onMode(`company:${c.id}`)}
                    style={[s.chip, {
                      backgroundColor: active ? colors.navy : "#fff",
                      borderColor: active ? colors.navy : colors.border,
                    }]}
                  >
                    <Text style={[s.chipText, { color: active ? "#fff" : colors.mutedForeground }]}>
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
          <View style={[s.evalCard, { backgroundColor: colors.muted }]}>
            <View style={[s.evalAvatar, { backgroundColor: colors.gold + "33", borderRadius: 8 }]}>
              <Text style={{ fontSize: 18 }}>🏢</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.evalCardName, { color: colors.navy }]}>{selectedComp.name}</Text>
              <Text style={[s.evalCardSub, { color: colors.mutedForeground }]}>
                Avaliação vinculada a esta empresa
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* External source input */}
      {mode === "source" && (
        <View style={{ marginTop: 6 }}>
          <TextInput
            value={sourceName}
            onChangeText={onSourceName}
            placeholder="Ex: Revista Adega, Wine Spectator, Robert Parker…"
            placeholderTextColor={colors.mutedForeground}
            style={[s.input, { borderColor: colors.border, color: colors.foreground }]}
          />
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Para registrar pontuações de publicações e críticos.
          </Text>
        </View>
      )}
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function AddWineScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const colors  = useColors();
  const { user, session, profile } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // ── Step 1 ──
  const [ean, setEan]               = useState("");
  const [nome, setNome]             = useState("");
  const [produtor, setProdutor]     = useState("");
  const [safra, setSafra]           = useState("");
  const [tipo, setTipo]             = useState("");
  const [cor, setCor]               = useState("");
  const [uva, setUva]               = useState("");
  const [pais, setPais]             = useState("");
  const [regiao, setRegiao]         = useState("");
  const [denominacao, setDenominacao] = useState("");

  // ── Step 2 ──
  const [preco, setPreco]               = useState("");
  const [teorAlc, setTeorAlc]           = useState("");
  const [importadorF, setImportadorF]   = useState("");
  const [barrica, setBarrica]           = useState(false);
  const [barricaMeses, setBarricaMeses] = useState("");
  const [barricaTipo, setBarricaTipo]   = useState("");
  const [nivelDoçura, setNivelDoçura]   = useState("");
  const [potGuarda, setPotGuarda]       = useState("");
  const [tempServico, setTempServico]   = useState("");
  const [harmonizacao, setHarmonizacao] = useState("");

  // ── Step 3 ──
  const [nota, setNota]       = useState("");
  const [corpo, setCorpo]     = useState("");
  const [acidez, setAcidez]   = useState("");
  const [taninos, setTaninos] = useState("");
  const [potEvol, setPotEvol] = useState("");
  const [resenha, setResenha] = useState("");
  const [evalMode, setEvalMode]     = useState("profile");
  const [sourceName, setSourceName] = useState("");

  // Companies
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from("company_pages")
      .select("id, name, avatar_url")
      .eq("owner_id", user.id)
      .order("name")
      .then(({ data }) => setCompanies((data ?? []) as CompanyOption[]));
  }, [user?.id]);

  const [saving, setSaving] = useState(false);

  const showTaninos = tipo === "Vinho" && (cor === "Tinto" || cor === "Laranja");

  function validateStep(): boolean {
    if (step === 1) {
      if (!nome.trim()) { Alert.alert("Campo obrigatório", "Informe o nome do vinho."); return false; }
      if (!produtor.trim()) { Alert.alert("Campo obrigatório", "Informe o produtor."); return false; }
    }
    return true;
  }

  function handleNext() {
    if (!validateStep()) return;
    setStep((step < 3 ? step + 1 : 3) as 1 | 2 | 3);
  }

  function handleBack() {
    setStep((step > 1 ? step - 1 : 1) as 1 | 2 | 3);
  }

  async function handleSubmit() {
    if (!validateStep()) return;
    setSaving(true);

    const result = await createHubWine({
      nome: nome.trim(),
      produtor: produtor.trim(),
      safra: safra.trim() || undefined,
      tipo: tipo || undefined,
      cor: tipo === "Vinho" && cor ? cor : undefined,
      uva: uva.trim() || undefined,
      pais: pais.trim() || undefined,
      regiao: regiao.trim() || undefined,
      denominacao: denominacao.trim() || undefined,
      preco_real: preco.trim() || undefined,
      teor_alcoolico: teorAlc.trim() || undefined,
      importador: importadorF.trim() || undefined,
      barrica,
      barrica_meses: barricaMeses ? parseInt(barricaMeses, 10) || undefined : undefined,
      barrica_tipo: barricaTipo || undefined,
      nivel_doçura: nivelDoçura || undefined,
      potencial_guarda: potGuarda.trim() || undefined,
      temperatura_servico: tempServico || undefined,
      harmonizacao: harmonizacao.trim() || undefined,
      ean: ean.trim() || undefined,
    });

    if (!result) {
      setSaving(false);
      Alert.alert("Erro", "Não foi possível cadastrar o vinho. Tente novamente.");
      return;
    }

    // Optional review
    const notaInt = parseInt(nota, 10);
    if (!isNaN(notaInt) && notaInt >= 0 && notaInt <= 100 && session) {
      let resolvedSource: string | undefined;
      if (evalMode === "source") {
        resolvedSource = sourceName.trim() || undefined;
      } else if (evalMode.startsWith("company:")) {
        const cid = evalMode.slice("company:".length);
        resolvedSource = companies.find((c) => c.id === cid)?.name;
      }
      await submitHubWineReview(result.wine.id, notaInt, {
        resenha: resenha.trim() || undefined,
        source_name: resolvedSource,
        corpo: corpo || undefined,
        acidez: acidez || undefined,
        taninos: showTaninos && taninos ? taninos : undefined,
        potencial_evolucao: potEvol || undefined,
      });
    }

    setSaving(false);
    router.replace(`/wine/${result.wine.id}` as any);
  }

  const canAdvanceStep1 = nome.trim() && produtor.trim();

  return (
    <View style={[s.screen, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[s.header, { paddingTop: insets.top + 10, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => (step > 1 ? handleBack() : router.back())} style={s.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: colors.navy }]}>🍷 Adicionar Vinho</Text>
        <View style={{ width: 34 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Step progress */}
          <StepDots current={step} colors={colors} />

          {/* ── STEP 1: Ficha Básica ── */}
          {step === 1 && (
            <>
              <Field label="EAN / Código de barras" value={ean} onChange={setEan}
                placeholder="Ex: 7898147980000" keyboardType="numeric" colors={colors} />
              <Field label="Nome do vinho" value={nome} onChange={setNome}
                placeholder="Ex: Château Pichon Baron" required gold colors={colors} />
              <Field label="Produtor / Quinta" value={produtor} onChange={setProdutor}
                placeholder="Ex: Château Pichon Baron" required gold colors={colors} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Safra" value={safra} onChange={setSafra}
                    placeholder="2021" keyboardType="numeric" colors={colors} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="País" value={pais} onChange={setPais}
                    placeholder="França" colors={colors} />
                </View>
              </View>
              <ChipPicker label="TIPO DE VINHO" value={tipo} options={TIPO_OPTIONS}
                onChange={(v) => { setTipo(v); if (v !== "Vinho") setCor(""); }} colors={colors} />
              {tipo === "Vinho" && (
                <ChipPicker label="COR" value={cor} options={COR_OPTIONS} onChange={setCor} colors={colors} />
              )}
              <Field label="Uva(s)" value={uva} onChange={setUva}
                placeholder="Ex: Cabernet Sauvignon, Merlot" colors={colors} />
              <Field label="Região" value={regiao} onChange={setRegiao}
                placeholder="Ex: Bordeaux" colors={colors} />
              <Field label="Denominação de origem" value={denominacao} onChange={setDenominacao}
                placeholder="Ex: Pauillac AOC" colors={colors} />
            </>
          )}

          {/* ── STEP 2: Vinificação ── */}
          {step === 2 && (
            <>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Teor alcoólico (%ABV)" value={teorAlc} onChange={setTeorAlc}
                    placeholder="13,5" keyboardType="decimal-pad" colors={colors} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Valor (R$)" value={preco} onChange={setPreco}
                    placeholder="189,90" keyboardType="decimal-pad" colors={colors} />
                </View>
              </View>
              <Field label="Importador" value={importadorF} onChange={setImportadorF}
                placeholder="Ex: Mistral" colors={colors} />

              {/* Barrica toggle */}
              <View>
                <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>ESTÁGIO EM BARRICA</Text>
                <View style={s.chipRow}>
                  {([false, true] as const).map((v) => (
                    <TouchableOpacity
                      key={String(v)}
                      onPress={() => setBarrica(v)}
                      style={[s.chip, {
                        backgroundColor: barrica === v ? colors.navy : "#fff",
                        borderColor: barrica === v ? colors.navy : colors.border,
                      }]}
                    >
                      <Text style={[s.chipText, { color: barrica === v ? "#fff" : colors.mutedForeground }]}>
                        {v ? "✅ Sim" : "❌ Não"}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {barrica && (
                <View style={[s.barrierBox, { backgroundColor: colors.muted }]}>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Field label="Meses em barrica" value={barricaMeses} onChange={setBarricaMeses}
                        placeholder="12" keyboardType="numeric" colors={colors} />
                    </View>
                  </View>
                  <ChipPicker label="TIPO DE MADEIRA" value={barricaTipo} options={BARRICA_TIPOS}
                    onChange={setBarricaTipo} colors={colors} />
                </View>
              )}

              <ChipPicker label="NÍVEL DE DOÇURA" value={nivelDoçura} options={DOÇURA_OPTIONS}
                onChange={setNivelDoçura} colors={colors} />
              <ChipPicker label="TEMPERATURA DE SERVIÇO" value={tempServico} options={TEMP_SERVICO_OPTS}
                onChange={setTempServico} colors={colors} />
              <Field label="Potencial de guarda" value={potGuarda} onChange={setPotGuarda}
                placeholder="Ex: 5–10 anos" colors={colors} />
              <Field label="Harmonização" value={harmonizacao} onChange={setHarmonizacao}
                placeholder="Ex: Cordeiro, queijos curados…" colors={colors} />
            </>
          )}

          {/* ── STEP 3: Análise Sensorial ── */}
          {step === 3 && (
            <>
              <Text style={[s.stepNote, { color: colors.mutedForeground }]}>
                Todos os campos são opcionais. Preencha o que quiser.
              </Text>

              {/* Nota */}
              <View>
                <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>NOTA (0–100)</Text>
                <TextInput
                  value={nota}
                  onChangeText={setNota}
                  keyboardType="number-pad"
                  maxLength={3}
                  placeholder="92"
                  placeholderTextColor={colors.mutedForeground}
                  style={[s.notaInput, { borderColor: colors.border, color: colors.foreground }]}
                />
              </View>

              <ChipPicker label="CORPO" value={corpo} options={CORPO_OPTIONS} onChange={setCorpo} colors={colors} />
              <ChipPicker label="ACIDEZ" value={acidez} options={ACIDEZ_OPTIONS} onChange={setAcidez} colors={colors} />
              {showTaninos && (
                <ChipPicker label="TANINOS" value={taninos} options={TANINOS_OPTIONS} onChange={setTaninos} colors={colors} />
              )}
              <ChipPicker label="POTENCIAL DE EVOLUÇÃO" value={potEvol} options={POT_EVOL_OPTIONS} onChange={setPotEvol} colors={colors} />

              <Field label="Notas de degustação" value={resenha} onChange={setResenha}
                placeholder="Aromas, paladar, impressão geral…" multiline colors={colors} />

              {session && (
                <EvalIdentity
                  mode={evalMode} onMode={setEvalMode}
                  companies={companies} sourceName={sourceName} onSourceName={setSourceName}
                  profile={profile} colors={colors}
                />
              )}
            </>
          )}
        </ScrollView>

        {/* Sticky nav buttons */}
        <View style={[s.navBar, {
          paddingBottom: insets.bottom + 12,
          backgroundColor: "#fff",
          borderTopColor: colors.border,
        }]}>
          {step > 1 && (
            <TouchableOpacity onPress={handleBack} style={[s.navBtnBack, { borderColor: colors.border }]}>
              <Feather name="arrow-left" size={16} color={colors.mutedForeground} />
              <Text style={[s.navBtnBackText, { color: colors.mutedForeground }]}>Anterior</Text>
            </TouchableOpacity>
          )}
          {step < 3 ? (
            <TouchableOpacity
              onPress={handleNext}
              disabled={step === 1 && !canAdvanceStep1}
              style={[s.navBtnNext, {
                backgroundColor: (step === 1 && !canAdvanceStep1) ? "#ccc" : colors.navy,
                opacity: (step === 1 && !canAdvanceStep1) ? 0.6 : 1,
              }]}
            >
              <Text style={s.navBtnNextText}>Próximo</Text>
              <Feather name="arrow-right" size={16} color="#fff" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleSubmit}
              disabled={saving}
              style={[s.navBtnNext, { backgroundColor: saving ? "#ccc" : colors.gold }]}
            >
              <Text style={s.navBtnNextText}>{saving ? "Cadastrando…" : "✓ Cadastrar"}</Text>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  screen:       { flex: 1 },
  header:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  backBtn:      { padding: 4 },
  headerTitle:  { flex: 1, fontSize: 16, fontWeight: "800", textAlign: "center", marginHorizontal: 8 },
  dotsRow:      { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 0, marginBottom: 8 },
  connector:    { flex: 1, height: 2, maxWidth: 48, marginHorizontal: 4 },
  dot:          { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotText:      { fontSize: 12, fontWeight: "800" },
  dotLabel:     { fontSize: 10, letterSpacing: 0.2 },
  fieldLabel:   { fontSize: 11, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 6 },
  input:        { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14, backgroundColor: "#fff" },
  chipRow:      { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  chip:         { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1.5 },
  chipText:     { fontSize: 13, fontWeight: "600" },
  barrierBox:   { borderRadius: 12, padding: 12, gap: 8 },
  stepNote:     { fontSize: 13, marginBottom: 4 },
  notaInput:    { borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 22, fontWeight: "900", width: 90, textAlign: "center", backgroundColor: "#fff" },
  hint:         { fontSize: 11, marginTop: 4 },
  // Evaluator identity
  evalTabs:     { flexDirection: "row", borderRadius: 10, padding: 4, marginBottom: 8 },
  evalTab:      { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 8 },
  evalTabText:  { fontSize: 12 },
  evalCard:     { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 10, padding: 12, marginBottom: 4 },
  evalAvatar:   { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  evalCardName: { fontSize: 13, fontWeight: "700" },
  evalCardSub:  { fontSize: 11, marginTop: 2 },
  // Nav bar
  navBar:       { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
  navBtnBack:   { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16 },
  navBtnBackText: { fontSize: 14, fontWeight: "600" },
  navBtnNext:   { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 14 },
  navBtnNextText: { fontSize: 15, fontWeight: "800", color: "#fff" },
});
