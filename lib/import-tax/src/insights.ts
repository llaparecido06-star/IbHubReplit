import type { CalculatorForm, FieldKey } from "./form.ts";
import { parseLocalizedNumber } from "./numbers.ts";
import type { CalculationWarning, Scenario } from "./types.ts";

/** Advisory only: never grants credits, changes tax rates or treats a warning as a valid benefit. */
export function comparisonWarnings(form: CalculatorForm, today: Scenario, reform: Scenario): CalculationWarning[] {
  const warnings: CalculationWarning[] = [];
  const n = (key: FieldKey) => {
    const parsed = parseLocalizedNumber(form.fields[key], "money");
    return parsed.status === "valid" && !parsed.currency ? parsed.value : null;
  };
  if (form.regime === "ttd") {
    if (n("icms") === 0 && (n("defer") ?? 0) > 0) warnings.push({
      code: "zero-icms-deferment", title: "Diferimento sem efeito com ICMS zerado",
      message: "O ICMS de entrada está em 0%. Diferir uma parcela de um imposto calculado como zero não reduz o desembolso. Confira a alíquota/modalidade de entrada e o percentual do imposto diferido; não use a alíquota da venda neste campo.",
    });
    if (n("defer") === null || n("saleEffectiveIcms") === null) warnings.push({
      code: "incomplete-benefit", title: "Benefício estadual incompleto",
      message: "Informe a parcela de ICMS de entrada diferida e a carga efetiva na saída, inclusive zero quando aplicável. Selecionar TTD não aplica automaticamente um benefício. Resultados dependentes permanecem pendentes.",
    });
  }
  const qty = n("quantity");
  const fixedReferenceRemains = n("origin") === 250 || n("siscomex") === 156.71
    || (form.costModes.broker === "linked" && n("declarations") === 6)
    || ["clearance", "storage", "broker", "documents"].some(key => {
      const k = key as keyof CalculatorForm["costModes"];
      return form.costModes[k] === "manual" && n(k) === ({ clearance: 702.98, storage: 515, broker: 7725, documents: 2610.96 } as Record<string, number>)[k];
    });
  if (qty !== null && qty > 0 && (qty < 15480 || qty > 25800) && fixedReferenceRemains) warnings.push({
    code: "reference-cargo-size", title: "Revise as despesas fixas desta carga",
    message: "A quantidade difere em mais de 25% das 20.640 garrafas da referência. Ainda há valores iguais ao exemplo, como taxas por carga ou 6 DIs. Seguro percentual acompanha FOB + frete; taxas fixas e número de DIs não aumentam ou diminuem automaticamente com as garrafas. Revise os contratos e as declarações nos ajustes.",
  });
  const oldRecoveries = ["creditIpi", "creditPis", "creditCofins", "creditIcms"] as const;
  const futureRecoveries = ["creditIpi", "creditIcms", "creditCbs", "creditIbs"] as const;
  const zeroRecovery = (keys: readonly FieldKey[]) => keys.every(key => n(key) === 0);
  const positiveRecovery = (keys: readonly FieldKey[]) => keys.some(key => (n(key) ?? 0) > 0);
  // A granted percentage on a zero tax does not imply an actual credit.
  const actualCreditDifference = today.credits !== null && reform.credits !== null
    && today.credits !== reform.credits;
  if (actualCreditDifference && ((zeroRecovery(oldRecoveries) && positiveRecovery(futureRecoveries))
    || (zeroRecovery(futureRecoveries) && positiveRecovery(oldRecoveries)))) warnings.push({
    code: "credit-treatment", title: "A comparação também muda a recuperação de créditos",
    message: "Um cenário considera créditos recuperáveis e o outro não. Parte da diferença decorre dos créditos informados, não apenas da mudança dos impostos. Confirme o enquadramento com a contabilidade. Não alteramos percentuais nem presumimos que todos os tributos sejam recuperáveis.",
  });
  return warnings;
}
