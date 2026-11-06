import { FIELDS, type CalculatorForm, type FieldKey, type LinkedCostKey } from "./form.ts";
import { Decimal, sum } from "./decimal.ts";
import { parseLocalizedNumber } from "./numbers.ts";
import type { CostLine, Issue } from "./types.ts";

export const COST_RULES: {
  key: LinkedCostKey; label: string; inputs: FieldKey[]; formula: string;
}[] = [
  { key: "insurance", label: "Seguro internacional", inputs: ["insuranceRate"], formula: "(FOB unitário × garrafas + frete em US$) × seguro (%)" },
  { key: "clearance", label: "Desembaraço e movimentação", inputs: ["clearanceUsd"], formula: "SDA + ISPS e movimentação em US$ × câmbio" },
  { key: "storage", label: "Armazenagem", inputs: ["storageUsd"], formula: "Serviços por carga em US$ × câmbio" },
  { key: "broker", label: "Despachante", inputs: ["brokerUsd", "declarations"], formula: "Honorários em US$/DI × quantidade de DIs × câmbio" },
  { key: "documents", label: "Documentos e outras despesas", inputs: ["documentsUsd", "documentsBrl"], formula: "LPCO + BL em US$ × câmbio + documentos/IOF em R$" },
];

/** Derived at calculation time. Never overwrites raw/manual entries or sums both modes. */
export function resolveCosts(form: CalculatorForm): { form: CalculatorForm; lines: CostLine[]; issues: Issue[] } {
  const fields = { ...form.fields };
  const issues: Issue[] = [];
  function read(key: FieldKey, currency?: "USD" | "BRL"): Decimal | null {
    const def = FIELDS.find(f => f.key === key)!;
    const parsed = parseLocalizedNumber(form.fields[key], def.kind);
    const message = parsed.status !== "valid" ? (key === "declarations" && parsed.status === "invalid"
      ? "Informe de 1 a 10.000.000 de DIs, em quantidade inteira, sem unidade monetária." : parsed.message)
      : parsed.currency && parsed.currency !== currency ? `A moeda colada diverge de ${currency}.` : null;
    if (message) {
      if (!issues.some(i => i.field === key)) issues.push({ field: key, scope: "input", message: `${def.label}: ${message}` });
      return null;
    }
    return parsed.status === "valid" ? Decimal.from(parsed.canonical) : null;
  }
  const lines = COST_RULES.map(rule => {
    const mode = form.costModes[rule.key];
    const currency = rule.key === "insurance" ? "USD" : "BRL";
    let amount: Decimal | null = null;
    if (mode === "manual") amount = read(rule.key, currency);
    else {
      // FX is needed only for currency conversion, never used as an implicit zero.
      const fx = read("fx", "BRL");
      const validFx = fx?.positive() ? fx : null;
      if (fx && !validFx && !issues.some(i => i.field === "fx")) {
        issues.push({ field: "fx", scope: "input", message: "A cotação do dólar precisa ser maior que zero." });
      }
      if (rule.key === "insurance") {
        const fob = read("fob", "USD"), qty = read("quantity"), freight = read("freight", form.freightCurrency);
        const rate = read("insuranceRate");
        const freightUsd = form.freightCurrency === "USD" ? freight : freight && validFx ? freight.div(validFx) : null;
        if (fob && qty && freightUsd && rate) amount = fob.mul(qty).add(freightUsd).pct(rate);
      } else if (rule.key === "clearance" || rule.key === "storage") {
        const usd = read(rule.key === "clearance" ? "clearanceUsd" : "storageUsd", "USD");
        if (usd && validFx) amount = usd.mul(validFx);
      } else if (rule.key === "broker") {
        const usd = read("brokerUsd", "USD"), declarations = read("declarations");
        if (usd && declarations && validFx) amount = usd.mul(declarations).mul(validFx);
      } else {
        const usd = read("documentsUsd", "USD"), brl = read("documentsBrl", "BRL");
        if (usd && brl && validFx) amount = sum([usd.mul(validFx), brl]);
      }
    }
    let value: number | null = null;
    try {
      value = amount?.cents().number() ?? null;
      if (mode === "linked") fields[rule.key] = value === null ? "" : value.toFixed(2);
    } catch {
      fields[rule.key] = "";
      issues.push({ field: rule.key, scope: "input", message: `${rule.label}: estimativa fora do limite monetário.` });
    }
    return { key: rule.key, label: rule.label, mode, currency, value,
      formula: mode === "manual" ? `Total contratado em ${currency}; substitui a estimativa vinculada.` : rule.formula } satisfies CostLine;
  });
  return { form: { ...form, fields }, lines, issues };
}

export function applyCostMode(form: CalculatorForm, key: LinkedCostKey, mode: "linked" | "manual"): CalculatorForm {
  // Keep both raw inputs. Switching modes never destroys a negotiated price.
  return { ...form, costModes: { ...form.costModes, [key]: mode }, reviewed: false };
}
