import React, { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Feather } from "@/components/ui/Icon";
import {
  FIELDS, SECTIONS, CONTEXT_FIELDS, COST_REFERENCE_NOTE,
  createCalculatorForm, icmsHelp, calculateComparison, formatMoney, COST_RULES, applyCostMode, executiveSummary,
  type CalculatorForm, type FieldKey, type Scenario,
} from "@workspace/import-tax";
import {
  TAX_TONE as T, SETTINGS, isSettingPending, applySetting, safeCompare, fmtPct, fmtRate,
} from "@workspace/import-tax";

type FieldDef = (typeof FIELDS)[number];
const CORE = FIELDS.filter(f => f.section === "core");
const LINKED_KEYS = new Set<string>(COST_RULES.map(r => r.key));
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatMoney(Math.abs(n))}`;
const ADV_SECTIONS = ["costs", "today", "reform", "credits", "sale", "ttd"] as const;
const decimalKeyboard = Platform.OS === "ios" ? "numbers-and-punctuation" : "decimal-pad";

function NumField({ def, value, onChange, help, issue, accessory }: {
  def: FieldDef; value: string; onChange: (v: string) => void; help?: string; issue?: string; accessory?: React.ReactNode;
}) {
  const hint = help ?? ("hint" in def ? def.hint : undefined);
  return (
    <View style={{ gap: 5 }}>
      <Text style={s.label}>{def.label}</Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <TextInput value={value} onChangeText={onChange} accessibilityLabel={def.label} accessibilityHint={issue ?? hint}
          keyboardType={def.kind === "quantity" ? "number-pad" : decimalKeyboard} autoCorrect={false}
          style={[s.input, issue ? s.inputIssue : null]} placeholderTextColor={T.muted} testID={`input-${def.key}`} />
        {accessory}
      </View>
      {hint && <Text style={[s.small, { color: T.muted }]}>{hint}</Text>}
      {issue && (
        <View style={{ flexDirection: "row", gap: 5 }} accessibilityLiveRegion="polite">
          <Feather name="alert-triangle" size={12} color={T.amber} style={{ marginTop: 2 }} />
          <Text style={[s.small, { color: T.amber, flex: 1 }]}>{issue}</Text>
        </View>
      )}
    </View>
  );
}

function Toggle({ label, open, onPress, icon }: { label: string; open: boolean; onPress: () => void; icon: "sliders" | "info" }) {
  return (
    <Pressable onPress={onPress} style={s.toggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
      <Feather name={icon} size={14} color={T.navy} />
      <Text style={[s.rowTitle, { flex: 1 }]}>{label}</Text>
      <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color={T.muted} />
    </Pressable>
  );
}

function ScenarioDetail({ sc }: { sc: Scenario }) {
  const rows = (lines: Scenario["taxes"]) => lines.length ? lines.map((l, i) => (
    <View key={i} style={s.detailRow}>
      <Text style={[s.small, { flex: 1, color: T.navy }]}>{l.label} · {fmtRate(l.rate)} s/ {formatMoney(l.base)}</Text>
      <Text style={[s.small, s.num]}>{formatMoney(l.amount)}</Text>
    </View>
  )) : <Text style={[s.small, { color: T.amber }]}>Pendente</Text>;
  return (
    <View style={{ gap: 4, marginTop: 10 }}>
      <Text style={s.rowTitle}>{sc.label} · {sc.year}</Text>
      <Text style={s.legend}>Importação</Text>{rows(sc.taxes)}
      <Text style={s.legend}>Venda</Text>{rows(sc.salesTaxes)}
      <Text style={s.legend}>Memória</Text>
      {[...sc.trace, { label: "Desembolso", amount: sc.cash }, { label: "Créditos elegíveis", amount: sc.credits }, { label: "Custo líquido", amount: sc.netCost }].map((t, i) => (
        <View key={i} style={s.detailRow}>
          <Text style={[s.small, { flex: 1, color: T.navy }]}>{t.label}</Text>
          <Text style={[s.small, s.num, t.amount === null && { color: T.amber }]}>{t.amount === null ? "Pendente" : formatMoney(t.amount)}</Text>
        </View>
      ))}
    </View>
  );
}

export type CalculatorSection = "results" | "details";
/** onNavigate receives an offset in px relative to the top of this calculator's root View, measured after layout commits. */
export default function ImportTaxCalculator({ onNavigate, openRequest }: { onNavigate?: (section: CalculatorSection, offset: number) => void; openRequest?: string } = {}) {
  const [form, setForm] = useState<CalculatorForm>(() => createCalculatorForm());
  const [advanced, setAdvanced] = useState(false);
  const [details, setDetails] = useState(false);
  const { result, error } = useMemo(() => safeCompare(() => calculateComparison(form)), [form]);
  const setField = (k: FieldKey, v: string) => setForm(f => ({ ...f, fields: { ...f.fields, [k]: v } }));
  const issueFor = (k: FieldKey) => result?.issues.find(i => i.field === k)?.message;
  const pending = SETTINGS.filter(st => isSettingPending(form, st.key));
  const [confirmPending, setConfirmPending] = useState<number | null>(null);
  const rootRef = useRef<View>(null);
  const formRef = useRef<View>(null);
  const advancedRef = useRef<View>(null);
  const resultsRef = useRef<View>(null);
  const navTarget = useRef<null | { section: CalculatorSection; anchor: "results" | "advanced" | "form" | "root" }>(null);
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const [navTick, setNavTick] = useState(0);
  // Fires only after an explicit user action; waits a frame so collapse/expand layout has committed.
  useEffect(() => {
    const target = navTarget.current;
    if (!target) return;
    navTarget.current = null;
    const raf = requestAnimationFrame(() => {
      const root = rootRef.current;
      if (target.anchor === "root") { onNavigateRef.current?.(target.section, 0); return; }
      const node = target.anchor === "results" ? resultsRef.current : target.anchor === "advanced" ? advancedRef.current : formRef.current;
      if (!node || !root || !onNavigateRef.current) return;
      node.measureLayout(root, (_x, y) => onNavigateRef.current?.(target.section, Math.max(0, y)), () => {});
    });
    return () => cancelAnimationFrame(raf);
  }, [navTick]);
  const [calcOpen, setCalcOpen] = useState(false);
  useEffect(() => {
    if (openRequest) { setCalcOpen(true); navigate("details", "root"); }
  }, [openRequest]);
  const toggleCalc = () => { Keyboard.dismiss(); setCalcOpen(o => !o); };
  // Bottom action: the user is far below the header, so bring the header back into view (offset 0).
  const collapseFromBottom = () => { Keyboard.dismiss(); setCalcOpen(false); navigate("details", "root"); };
  const navigate = (section: CalculatorSection, anchor: "results" | "advanced" | "form" | "root") => {
    navTarget.current = { section, anchor }; setNavTick(n => n + 1);
  };
  const openDetails = () => { setAdvanced(true); navigate("details", "advanced"); };
  const confirm = () => {
    Keyboard.dismiss();
    const check = safeCompare(() => calculateComparison({ ...form, reviewed: true }));
    const blocking = check.result?.issues.filter(i => i.scope !== "review") ?? [];
    const count = check.error ? 1 : blocking.length || pending.length;
    if (count > 0) {
      setConfirmPending(count);
      const coreIssue = blocking.some(i => i.field && CORE.some(c => c.key === i.field));
      if (!coreIssue) setAdvanced(true);
      navigate("details", coreIssue ? "form" : "advanced");
      return;
    }
    setConfirmPending(null);
    setForm(f => ({ ...f, reviewed: true }));
    setAdvanced(false);
    navigate("results", "results");
  };

  const currency = (
    <View style={s.seg} accessibilityRole="radiogroup">
      {(["USD", "BRL"] as const).map(c => {
        const on = form.freightCurrency === c;
        return (
          <Pressable key={c} onPress={() => setForm(f => ({ ...f, freightCurrency: c }))} style={[s.segBtn, on && { backgroundColor: T.navy }]}
            accessibilityRole="radio" accessibilityState={{ checked: on }} testID={`button-freight-${c}`}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: on ? "#fff" : T.muted }}>{c}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View ref={rootRef} collapsable={false} style={{ gap: 12, marginHorizontal: 16, marginTop: 12 }}>
      <View style={s.head}>
        <View style={s.headRing} pointerEvents="none" />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={s.headIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Feather name="bar-chart-2" size={22} color={T.navy} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.headEyebrow}>HOJE 2026 VS CENÁRIO 2027</Text>
            <Text style={s.headTitle} accessibilityRole="header">Calculadora de importação</Text>
          </View>
        </View>
        <Text style={s.headText}>Compare o custo atual com o cenário da reforma e veja o impacto no preço final.</Text>
        <View style={s.headSteps} accessibilityLabel="Etapas: custos da carga, tributos, preço final">
          {["Custos da carga", "Tributos", "Preço final"].map((l, i) => (
            <View key={l} style={s.headStep}>
              <View style={s.headStepNum}><Text style={s.headStepNumText}>{i + 1}</Text></View>
              <Text style={s.headStepText}>{l}</Text>
            </View>
          ))}
        </View>
        <Pressable onPress={toggleCalc} style={({ pressed }) => [s.headBtn, pressed && { opacity: 0.85 }]} accessibilityRole="button"
          accessibilityState={{ expanded: calcOpen }} testID="button-toggle-calculator">
          <Text style={s.headBtnText}>{calcOpen ? "Recolher calculadora" : "Simular minha importação"}</Text>
          <Feather name={calcOpen ? "chevron-up" : "chevron-down"} size={16} color={T.navy} />
        </Pressable>
      </View>
      <View style={[{ gap: 12 }, !calcOpen && { display: "none" }]} testID="section-calculator-content"
        accessibilityElementsHidden={!calcOpen} importantForAccessibility={calcOpen ? "auto" : "no-hide-descendants"}>
      <View ref={formRef} collapsable={false} style={s.card}>
        <Text style={s.h3}>Calculadora de importação</Text>
        <Text style={[s.small, { color: T.muted, marginBottom: 12 }]}>Valores vazios ficam pendentes, nunca zero.</Text>
        <View style={{ gap: 14 }}>
          {CORE.map(def => (
            <NumField key={def.key} def={def} value={form.fields[def.key]} onChange={v => setField(def.key, v)} issue={issueFor(def.key)}
              help={def.key === "icms" ? icmsHelp(form.icmsMode) : def.key === "freight" ? `Total da carga em ${form.freightCurrency}. Zero precisa ser informado.` : undefined}
              accessory={def.key === "freight" ? currency : undefined} />
          ))}
        </View>

        <Toggle label="Ajustar detalhes" open={advanced} onPress={() => setAdvanced(a => !a)} icon="sliders" />
        {advanced && (
          <View ref={advancedRef} collapsable={false} style={{ gap: 18, paddingTop: 14 }}>
            {SETTINGS.map(st => (
              <View key={st.key} style={{ gap: 6 }}>
                <Text style={s.label}>{st.label}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {st.options.map(o => {
                    const on = form[st.key] === o.value;
                    return (
                      <Pressable key={o.value} onPress={() => setForm(f => applySetting(f, st.key, o.value))}
                        style={[s.opt, on && { backgroundColor: T.navy, borderColor: T.navy }, on && o.value === "unknown" && { backgroundColor: T.amberBg, borderColor: T.amberLine }]}
                        accessibilityRole="radio" accessibilityState={{ checked: on }} testID={`option-${st.key}-${o.value}`}>
                        <Text style={{ fontSize: 12, fontWeight: "600", color: on ? (o.value === "unknown" ? T.amber : "#fff") : T.navy }}>{o.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            {ADV_SECTIONS.filter(sec => sec !== "ttd" || form.regime === "ttd").map(sec => (
              <View key={sec} style={{ gap: 12 }}>
                <Text style={s.legend}>{SECTIONS[sec]}</Text>
                {sec === "costs" && <Text style={[s.small, { color: T.muted }]}>{COST_REFERENCE_NOTE}</Text>}
                {sec === "costs" && COST_RULES.map(rule => {
                  const mode = form.costModes[rule.key];
                  const line = result?.costs.find(c => c.key === rule.key);
                  const def = FIELDS.find(f => f.key === rule.key)!;
                  return (
                    <View key={rule.key} style={s.cost} testID={`cost-${rule.key}`}>
                      <Text style={s.rowTitle}>{rule.label}</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityRole="radiogroup">
                        {(["linked", "manual"] as const).map(m => {
                          const on = mode === m;
                          return (
                            <Pressable key={m} onPress={() => setForm(f => applyCostMode(f, rule.key, m))}
                              style={[s.opt, on && { backgroundColor: T.navy, borderColor: T.navy }]}
                              accessibilityRole="radio" accessibilityState={{ checked: on }} testID={`option-cost-${rule.key}-${m}`}>
                              <Text style={{ fontSize: 12, fontWeight: "600", color: on ? "#fff" : T.navy }}>{m === "linked" ? "Vinculado" : "Total contratado"}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      {mode === "linked" ? (
                        <>
                          <Text style={[s.small, { color: T.muted }]}>{line?.formula ?? rule.formula}</Text>
                          <Text style={[s.val, line?.value == null && s.pend]} testID={`text-cost-${rule.key}`}>
                            {line?.value == null ? "Pendente" : `${line.currency === "USD" ? "US$ " + line.value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : formatMoney(line.value)} estimado`}
                          </Text>
                          {rule.inputs.map(k => {
                            const d = FIELDS.find(f => f.key === k)!;
                            return <NumField key={k} def={d} value={form.fields[k]} onChange={v => setField(k, v)} issue={issueFor(k)} />;
                          })}
                        </>
                      ) : (
                        <NumField def={def} value={form.fields[rule.key]} onChange={v => setField(rule.key, v)} issue={issueFor(rule.key)} />
                      )}
                    </View>
                  );
                })}
                {FIELDS.filter(f => f.section === sec && !LINKED_KEYS.has(f.key)).map(def => (
                  <NumField key={def.key} def={def} value={form.fields[def.key]} onChange={v => setField(def.key, v)} issue={issueFor(def.key)}
                    help={def.key === "markup" ? (form.pricingMode === "markup" ? "Acréscimo sobre o custo: custo × (1 + %)." : "Margem sobre faturamento sem tributos por fora. Divisor: 1 − margem − tributos por dentro − comissão.") : undefined} />
                ))}
              </View>
            ))}
            <View style={{ gap: 12 }}>
              <Text style={s.legend}>Origem e enquadramento do II</Text>
              <Text style={[s.small, { color: T.muted }]}>Contexto da sua decisão, sem consulta automática de NCM, acordo comercial ou elegibilidade.</Text>
              {CONTEXT_FIELDS.map(field => <View key={field.key} style={{ gap: 5 }}>
                <Text style={s.label}>{field.label}</Text>
                <TextInput style={[s.input, { flex: 0 }]} accessibilityLabel={field.label} maxLength={160} value={form.context[field.key]} autoCorrect={false}
                  onChangeText={value => setForm(f => ({ ...f, context: { ...f.context, [field.key]: value } }))} />
              </View>)}
            </View>
          </View>
        )}

        {pending.length > 0 && <View style={s.summary} testID="summary-assumptions" accessibilityLiveRegion="polite">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {pending.map(st => (
                <View key={st.key} style={[s.chip, s.chipPend]}>
                  <Text style={[s.chipText, { color: T.amber }]}>{st.label}: pendente</Text>
                </View>
            ))}
          </View>
        </View>}

        <View style={s.confirm}>
          <Text style={[s.small, { color: T.navy }]}>Ao confirmar, declaro que revisei as premissas fiscais (alíquotas de exemplo, créditos e ICMS) e entendo que esta é uma projeção gerencial.</Text>
          {confirmPending !== null && (
            <View style={s.amber} testID="confirmation-pending" accessibilityLiveRegion="polite" accessibilityRole="alert">
              <Feather name="alert-triangle" size={14} color={T.amber} />
              <Text style={[s.small, { color: T.amber, fontWeight: "600", flex: 1 }]}>
                {confirmPending === 1 ? "1 pendência" : `${confirmPending} pendências`} antes de ver o resultado. Preencha os campos e premissas destacados em âmbar acima.
              </Text>
            </View>
          )}
          <Pressable onPress={confirm} style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }]} accessibilityRole="button"
            accessibilityLabel="Confirmar e ver resultado" testID="button-confirm-results">
            <Text style={s.primaryText}>Confirmar e ver resultado</Text>
            <Feather name="arrow-right" size={15} color="#f5f0e8" />
          </Pressable>
        </View>
      </View>

      <View ref={resultsRef} collapsable={false} style={s.card} testID="section-results">
        <Text style={s.h3}>Cenário hipotético de 2027 vs Hoje 2026</Text>
        {error && <View style={[s.amber, { marginTop: 10 }]}><Text style={[s.small, { color: T.amber }]}>Cálculo indisponível: {error}</Text></View>}
        {result && (
          <>
            {result.overPrice && (
              <View style={s.red} accessibilityRole="alert">
                <Feather name="alert-triangle" size={16} color={T.red} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: T.red, fontWeight: "800", fontSize: 13 }}>Custo projetado acima do seu preço atual</Text>
                  <Text style={[s.small, { color: T.red }]}>Diferença de {formatMoney(result.overPrice.difference)}/garrafa ({formatMoney(result.overPrice.projectedCost)} vs. {formatMoney(result.overPrice.currentPrice)}). Teste isolado, não é apuração de lucro.</Text>
                </View>
              </View>
            )}
            {result.warnings.map(w => (
              <View key={w.code} style={[s.amber, { marginTop: 10, alignItems: "flex-start" }]} testID={`warning-${w.code}`} accessibilityLiveRegion="polite">
                <Feather name="alert-triangle" size={14} color={T.amber} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.small, { color: T.amber, fontWeight: "800" }]}>{w.title}</Text>
                  <Text style={[s.small, { color: T.amber }]}>{w.message}</Text>
                </View>
              </View>
            ))}
            <View style={{ gap: 8, marginTop: 12 }}>
              {executiveSummary(result, form).map(it => (
                <View key={it.key} style={[s.exec, it.pending && s.execPend]} testID={`executive-${it.key}`}>
                  <Text style={s.legend}>{it.title}</Text>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: it.pending ? T.amber : T.navy, marginTop: 2 }}>{it.text}</Text>
                  <Text style={[s.small, { color: T.muted, marginTop: 2 }]}>{it.detail}</Text>
                </View>
              ))}
            </View>
            <Pressable onPress={openDetails} style={s.editBtn} accessibilityRole="button" testID="button-edit-details">
              <Feather name="sliders" size={13} color={T.navy} />
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: T.navy }}>Editar detalhes</Text>
            </Pressable>
            <Text style={[s.small, { color: T.muted, marginTop: 8 }]}>Diferenças do cenário hipotético de 2027 em relação a hoje, sob as premissas informadas. Não é economia garantida.</Text>
            {result.rows.map(r => (
              <View key={r.key} style={s.cmpRow} testID={`row-compare-${r.key}`}>
                <Text style={[s.small, { color: "#3d4a5c", fontWeight: "600" }]}>{r.label}</Text>
                <View style={{ flexDirection: "row", marginTop: 4 }}>
                  {[["Hoje", r.today], ["Reforma", r.reform]].map(([l, v]) => (
                    <View key={l as string} style={{ flex: 1 }}>
                      <Text style={s.tiny}>{l as string}</Text>
                      <Text style={[s.val, v === null && s.pend]}>{v === null ? "Pendente" : formatMoney(v as number)}</Text>
                    </View>
                  ))}
                  <View style={{ flex: 1, alignItems: "flex-end" }}>
                    <Text style={s.tiny}>Diferença</Text>
                    <Text style={[s.val, r.difference === null && s.pend]}>{r.difference === null ? "Pendente" : `${r.difference > 0 ? "+" : ""}${formatMoney(r.difference)}`}</Text>
                    {r.difference !== null && <Text style={s.tiny}>{fmtPct(r.percent)}</Text>}
                  </View>
                </View>
              </View>
            ))}
            {result.creditEffect && (
              <View style={s.credit} testID="credit-effect">
                <Text style={s.legend}>Efeito da recuperação de créditos na carga</Text>
                {([["Variação do caixa (desembolso)", result.creditEffect.cashDifference], ["menos variação dos créditos", result.creditEffect.creditDifference], ["= Variação do custo líquido", result.creditEffect.netDifference]] as const).map(([l, v], i) => (
                  <View key={l} style={[s.detailRow, i === 2 && { borderTopWidth: 1, borderTopColor: T.line, paddingTop: 6, marginTop: 2 }]}>
                    <Text style={[s.small, { flex: 1, color: i === 2 ? T.navy : "#3d4a5c", fontWeight: i === 2 ? "700" : "400" }]}>{l}</Text>
                    <Text style={[s.small, s.num, { fontWeight: "700" }]}>{signed(v)}</Text>
                  </View>
                ))}
                <Text style={[s.small, { color: T.muted, marginTop: 4 }]}>Custo líquido = caixa − créditos. Crédito maior reduz custo, mas não o caixa pago no desembaraço; depende da recuperação declarada e do prazo real.</Text>
              </View>
            )}
            {result.currentPrice !== null && (
              <View style={{ marginTop: 12, gap: 6, padding: 12, backgroundColor: T.paper, borderRadius: 10 }} testID="commercial-comparison">
                <Text style={[s.small, { color: T.navy, fontWeight: "700" }]}>Referência comercial separada: {formatMoney(result.currentPrice)}/garrafa informado</Text>
                {result.commercialRows.map(row => <Text key={row.label} style={[s.small, { color: row.calculated === null ? T.amber : T.navy }]}>
                  {row.label}: {formatMoney(row.calculated)}/garrafa; diferença {formatMoney(row.difference)} ({fmtPct(row.percent)}).
                </Text>)}
                <Text style={[s.small, { color: T.muted }]}>Não atribua toda a diferença à reforma: seu preço informado pode usar outro critério comercial.</Text>
              </View>
            )}
            {result.issues.map((i, n) => (
              <View key={n} style={{ flexDirection: "row", gap: 5, marginTop: 6 }}>
                <Feather name="alert-triangle" size={12} color={T.amber} style={{ marginTop: 2 }} />
                <Text style={[s.small, { color: T.amber, flex: 1 }]}>{i.message}</Text>
              </View>
            ))}
            {result.drivers.length > 0 && (
              <View style={{ marginTop: 12, gap: 3 }}>
                <Text style={s.legend}>Principais fatores da diferença</Text>
                {result.drivers.map((d, n) => <Text key={n} style={[s.small, { color: "#3d4a5c" }]}>• {d}</Text>)}
              </View>
            )}
            <Toggle label="Ver detalhes do cálculo" open={details} onPress={() => setDetails(d => !d)} icon="info" />
            {details && (
              <View>
                <ScenarioDetail sc={result.today} />
                <ScenarioDetail sc={result.reform} />
                {result.assumptions.length > 0 && <Text style={[s.legend, { marginTop: 12 }]}>Premissas adotadas</Text>}
                {result.assumptions.map((a, n) => <Text key={n} style={[s.small, { color: "#3d4a5c" }]}>• {a}</Text>)}
              </View>
            )}
          </>
        )}
      </View>
      <Pressable onPress={collapseFromBottom} style={[s.toggle, { marginTop: 0, justifyContent: "center" }]} accessibilityRole="button"
        accessibilityState={{ expanded: true }} testID="button-collapse-calculator">
        <Text style={s.rowTitle}>Recolher calculadora</Text>
        <Feather name="chevron-up" size={16} color={T.muted} />
      </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: T.line, borderRadius: 16, padding: 16 },
  hero: { backgroundColor: T.navy, padding: 16, gap: 6 },
  eyebrow: { color: T.gold, fontSize: 10, fontWeight: "800", letterSpacing: 1.4 },
  heroTitle: { color: "#f5f0e8", fontSize: 17, fontWeight: "800", lineHeight: 22 },
  heroText: { color: "#c8cfd9", fontSize: 12.5, lineHeight: 18 },
  divider: { borderTopWidth: 1, borderTopColor: T.line },
  rowBtn: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 13, minHeight: 44 },
  rowTitle: { fontSize: 13.5, fontWeight: "700", color: T.navy },
  eduText: { paddingHorizontal: 16, paddingBottom: 14, fontSize: 13, lineHeight: 19, color: "#3d4a5c" },
  link: { fontSize: 11.5, color: T.navy, textDecorationLine: "underline" },
  muted: { fontSize: 11, color: T.muted },
  h3: { fontSize: 15, fontWeight: "800", color: T.navy },
  label: { fontSize: 12, fontWeight: "700", color: T.navy },
  small: { fontSize: 12, lineHeight: 17 },
  tiny: { fontSize: 10.5, color: T.muted, fontWeight: "600" },
  input: { flex: 1, height: 44, borderWidth: 1, borderColor: "#d8dce2", borderRadius: 10, paddingHorizontal: 12, fontSize: 15, color: T.navy, backgroundColor: "#fff" },
  inputIssue: { borderColor: T.amberLine, backgroundColor: "#fffcf3" },
  seg: { flexDirection: "row", borderWidth: 1, borderColor: "#d8dce2", borderRadius: 10, overflow: "hidden" },
  segBtn: { paddingHorizontal: 12, justifyContent: "center", minWidth: 44, alignItems: "center" },
  summary: { marginTop: 16, padding: 12, backgroundColor: T.paper, borderWidth: 1, borderColor: T.line, borderRadius: 12, gap: 10 },
  chip: { backgroundColor: T.goldSoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 1, borderColor: "transparent" },
  chipPend: { backgroundColor: T.amberBg, borderColor: T.amberLine },
  chipText: { fontSize: 11, fontWeight: "600", color: T.navy },
  amber: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", padding: 10, borderRadius: 10, backgroundColor: T.amberBg, borderWidth: 1, borderColor: T.amberLine },
  amberBtn: { backgroundColor: T.amber, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  red: { flexDirection: "row", gap: 10, padding: 12, borderRadius: 12, backgroundColor: T.redBg, borderWidth: 1, borderColor: T.redLine, marginTop: 12 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, padding: 12, borderWidth: 1, borderStyle: "dashed", borderColor: "#d3d8df", borderRadius: 10, minHeight: 44 },
  legend: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8, color: T.muted, textTransform: "uppercase", marginTop: 4 },
  opt: { borderWidth: 1, borderColor: "#d8dce2", borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8, maxWidth: "100%" },
  cmpRow: { borderTopWidth: 1, borderTopColor: T.line, paddingVertical: 10, marginTop: 6 },
  val: { fontSize: 14, fontWeight: "800", color: T.navy, fontVariant: ["tabular-nums"] },
  pend: { color: T.amber, fontWeight: "600", fontStyle: "italic" },
  num: { color: T.navy, fontVariant: ["tabular-nums"] },
  head: { backgroundColor: T.navy, borderRadius: 18, borderTopWidth: 3, borderTopColor: T.gold, padding: 18, gap: 10, overflow: "hidden" },
  headRing: { position: "absolute", right: -50, top: -60, width: 170, height: 170, borderRadius: 85, borderWidth: 22, borderColor: "rgba(201,168,76,0.08)" },
  headIcon: { width: 48, height: 48, borderRadius: 13, backgroundColor: T.gold, alignItems: "center", justifyContent: "center" },
  headEyebrow: { color: T.gold, fontSize: 10.5, fontWeight: "800", letterSpacing: 1.3 },
  headTitle: { color: "#f5f0e8", fontSize: 20, fontWeight: "800", lineHeight: 25, marginTop: 2 },
  headText: { color: "#c8cfd9", fontSize: 13.5, lineHeight: 19 },
  headSteps: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  headStep: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, borderRadius: 999, borderWidth: 1, borderColor: "rgba(201,168,76,0.35)", backgroundColor: "rgba(201,168,76,0.08)" },
  headStepNum: { width: 18, height: 18, borderRadius: 9, backgroundColor: T.gold, alignItems: "center", justifyContent: "center" },
  headStepNumText: { color: T.navy, fontSize: 10.5, fontWeight: "800" },
  headStepText: { color: "#f5f0e8", fontSize: 12, fontWeight: "700" },
  headBtn: { marginTop: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 50, borderRadius: 12, backgroundColor: T.gold, paddingHorizontal: 18 },
  headBtnText: { color: T.navy, fontSize: 15.5, fontWeight: "800" },
  confirm: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: T.line, gap: 10 },
  primary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, borderRadius: 10, backgroundColor: T.navy, paddingHorizontal: 18 },
  primaryText: { color: "#f5f0e8", fontSize: 14.5, fontWeight: "800" },
  editBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, minHeight: 40, paddingHorizontal: 12, borderWidth: 1, borderColor: T.line, borderRadius: 8 },
  cost: { borderWidth: 1, borderColor: T.line, borderRadius: 12, padding: 12, gap: 10, backgroundColor: T.paper },
  exec: { padding: 12, borderRadius: 12, backgroundColor: T.goldSoft, borderLeftWidth: 3, borderLeftColor: T.gold },
  execPend: { backgroundColor: T.amberBg, borderLeftColor: T.amberLine },
  credit: { marginTop: 12, padding: 12, borderWidth: 1, borderColor: T.line, borderRadius: 12, gap: 4 },
  detailRow: { flexDirection: "row", gap: 8, paddingVertical: 2 },
});
