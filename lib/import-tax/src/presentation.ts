import { parseLocalizedNumber } from "./numbers.ts";
import type { CalculatorForm } from "./form.ts";
import type { Comparison } from "./types.ts";

export const TAX_TONE = {
  navy: "#0d1b2a", gold: "#c9a84c", goldSoft: "#f6efdc", muted: "#667085",
  line: "#e8eaed", paper: "#fbfaf6", amber: "#9a5b00", amberBg: "#fff6e0",
  amberLine: "#f0c36a", red: "#b42318", redBg: "#fdecea", redLine: "#f3b4ad", better: "#1f6f4a",
} as const;
export const SETTINGS: {
  key: "category" | "icmsMode" | "regime" | "reformIcmsBasis" | "pricingMode";
  label: string; options: { value: string; label: string }[];
}[] = [
  { key: "category", label: "Categoria do vinho", options: [
    { value: "standard", label: "Vinho padrão" }, { value: "porto", label: "Vinho do Porto" },
  ] },
  { key: "icmsMode", label: "Modalidade do ICMS de entrada", options: [
    { value: "unknown", label: "Não definido" }, { value: "effective", label: "Carga efetiva no desembaraço" },
    { value: "nominal", label: "Alíquota nominal (por dentro)" },
  ] },
  { key: "regime", label: "Regime de ICMS", options: [
    { value: "unknown", label: "Não definido" }, { value: "regular", label: "Regular, sem benefício" },
    { value: "ttd", label: "Benefício declarado (TTD)" },
  ] },
  { key: "reformIcmsBasis", label: "Hipótese da base ICMS em 2027", options: [
    { value: "unknown", label: "Não definida" }, { value: "excludeVat", label: "Sem CBS/IBS na base" },
    { value: "includeVat", label: "Com CBS/IBS na base" },
  ] },
  { key: "pricingMode", label: "Critério comercial", options: [
    { value: "markup", label: "Markup sobre custo" }, { value: "margin", label: "Margem sobre faturamento sem tributos por fora" },
  ] },
];
type SettingKey = typeof SETTINGS[number]["key"];
export function settingLabel(form: CalculatorForm, key: SettingKey): string {
  return SETTINGS.find(s => s.key === key)!.options.find(o => o.value === form[key])?.label ?? String(form[key]);
}
export function isSettingPending(form: CalculatorForm, key: SettingKey): boolean { return form[key] === "unknown"; }
export function applySetting(form: CalculatorForm, key: SettingKey, value: string): CalculatorForm {
  if (!SETTINGS.find(s => s.key === key)?.options.some(o => o.value === value)) return form;
  const next = { ...form, [key]: value, reviewed: key === "pricingMode" ? form.reviewed : false } as CalculatorForm;
  if (key === "category") next.fields = { ...form.fields, is: value === "porto" ? "23,2" : "11,6" };
  return next;
}
const CREDIT_KEYS = [
  ["creditIpi", "IPI"], ["creditPis", "PIS"], ["creditCofins", "Cofins"],
  ["creditIcms", "ICMS"], ["creditCbs", "CBS"], ["creditIbs", "IBS"],
] as const;
export function creditSummary(form: CalculatorForm): string {
  const used = CREDIT_KEYS.flatMap(([k, label]) => {
    const parsed = parseLocalizedNumber(form.fields[k], "rate");
    if (parsed.status !== "valid") return [`${label} pendente`];
    return parsed.value > 0 ? [`${label} ${fmtRate(parsed.value)}`] : [];
  });
  return used.length ? `Créditos declarados: ${used.join(", ")}` : "Nenhum crédito presumido (0% recuperável em todos os tributos)";
}
export function assumptionSummary(form: CalculatorForm): string[] {
  const pct = (key: keyof CalculatorForm["fields"]) => {
    const parsed = parseLocalizedNumber(form.fields[key], "rate");
    return parsed.status === "valid" ? fmtRate(parsed.value) : "pendente";
  };
  return [
    `Importação hoje: IPI ${pct("ipi")}, PIS ${pct("pis")}, Cofins ${pct("cofins")} — exemplos editáveis, não universais.`,
    `Reforma: IS ${pct("is")} (hipótese), CBS ${pct("cbs")} (referência), IBS ${pct("ibs")} e IPI residual ${pct("futureIpi")}.`,
    "Seguro e despesas começam em zero explícito nos ajustes. Revise os valores da sua carga e a elegibilidade dos créditos antes de confirmar.",
  ];
}
export function safeCompare(fn: () => Comparison): { result: Comparison | null; error: string | null } {
  try { return { result: fn(), error: null }; }
  catch (e) { return { result: null, error: e instanceof Error ? e.message : "Falha no cálculo" }; }
}
export function fmtPct(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: 2, minimumFractionDigits: 1 })}%`;
}
export function fmtRate(n: number): string {
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 8 })}%`;
}
