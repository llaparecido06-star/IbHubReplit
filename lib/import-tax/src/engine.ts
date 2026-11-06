import { FIELDS, type CalculatorForm, type FieldKey, TAX_MODEL_VERSION } from "./form.ts";
import { formatMoney, parseLocalizedNumber } from "./numbers.ts";
import { Decimal, one, sum, zero } from "./decimal.ts";
import type { Comparison, ComparisonRow, Issue, Scenario, TaxLine } from "./types.ts";
import { resolveCosts } from "./costs.ts";
import { comparisonWarnings } from "./insights.ts";

function blank(year: number, label: string): Scenario {
  return { year, label, customsValue: null, importDuty: null, cash: null, credits: null,
    netCost: null, unitNetCost: null, salePrice: null, unitSalePrice: null,
    taxes: [], salesTaxes: [], trace: [] };
}
export function calculateComparison(form: CalculatorForm): Comparison {
  const originalForm = form;
  const costResolution = resolveCosts(form);
  form = costResolution.form;
  const today = blank(2026, "Hoje");
  const reform = blank(2027, "Cenário hipotético da reforma");
  const issues: Issue[] = [...costResolution.issues];
  const values = new Map<FieldKey, Decimal>();
  const get = (key: FieldKey, scope: Issue["scope"] = "input", optional = false): Decimal | null => {
    const cached = values.get(key);
    if (cached) return cached;
    const definition = FIELDS.find(f => f.key === key)!;
    const parsed = parseLocalizedNumber(form.fields[key], definition.kind, key === "markup" ? 10_000 : 100);
    if (parsed.status !== "valid") {
      const pendingLinkedCost = costResolution.lines.some(line => line.key === key && line.mode === "linked" && line.value === null);
      if (!pendingLinkedCost && !(optional && parsed.status === "empty") && !issues.some(i => i.field === key)) {
        issues.push({ field: key, scope, message: `${definition.label}: ${parsed.message}` });
      }
      return null;
    }
    const currency = ["fob", "insurance", "origin"].includes(key) ? "USD" : key === "freight" ? form.freightCurrency : "BRL";
    if (parsed.currency && parsed.currency !== currency) {
      if (!issues.some(i => i.field === key)) issues.push({ field: key, scope, message: `${definition.label}: a moeda colada diverge de ${currency}. Confira a moeda sem converter silenciosamente.` });
      return null;
    }
    const result = Decimal.from(parsed.canonical);
    values.set(key, result);
    return result;
  };
  const issue = (message: string, scope: Issue["scope"]) => {
    if (!issues.some(i => i.message === message)) issues.push({ message, scope });
  };
  let actualPrice: Decimal | null = null;
  try {
    actualPrice = get("currentPrice", "sale", true);
    const fob = get("fob"), qty = get("quantity"), fx = get("fx"), freightInput = get("freight"), iiRate = get("ii");
    if (fx && !fx.positive()) issue("A cotação do dólar precisa ser maior que zero.", "input");
    const costs = ["insurance", "origin", "siscomex", "afrmm", "customsCharges", "clearance", "storage", "broker", "logistics", "documents"] as const;
    costs.forEach(k => get(k));
    const costsReady = values.has("insurance") && values.has("origin");
    if (fob && qty && fx?.positive() && freightInput && costsReady) {
      const v = (k: FieldKey) => values.get(k)!;
      const freight = (form.freightCurrency === "USD" ? freightInput.mul(fx) : freightInput).cents();
      const fobTotal = fob.mul(qty).mul(fx).cents();
      const insurance = v("insurance").mul(fx).cents();
      const origin = v("origin").mul(fx).cents();
      const customsValue = sum([fobTotal, freight, insurance, origin]).cents();
      const afrmm = values.has("afrmm") ? freight.pct(v("afrmm")).cents() : null;
      const fees = afrmm && values.has("siscomex") && values.has("customsCharges")
        ? sum([v("siscomex"), afrmm, v("customsCharges")]).cents() : null;
      const operationKeys = ["clearance", "storage", "broker", "logistics", "documents"] as const;
      const operations = operationKeys.every(k => values.has(k)) ? sum(operationKeys.map(k => v(k))).cents() : null;
      const duty = iiRate ? customsValue.pct(iiRate).cents() : null;
      const baseIS = duty ? customsValue.add(duty) : null;
      for (const scenario of [today, reform]) {
        scenario.customsValue = customsValue.number();
        scenario.importDuty = duty?.number() ?? null;
        scenario.trace.push(
          { label: "FOB total convertido", amount: fobTotal.number() },
          { label: "Frete internacional", amount: freight.number() },
          { label: "Seguro", amount: insurance.number() },
          { label: "Despesas de origem", amount: origin.number() },
          { label: "Valor aduaneiro", amount: customsValue.number() },
        );
        if (fees) scenario.trace.push({ label: "Siscomex, AFRMM e encargos tributáveis", amount: fees.number() });
        if (operations) scenario.trace.push({ label: "Despesas operacionais, sem duplicar o aduaneiro", amount: operations.number() });
      }
      if (!form.reviewed) issue("Revise e confirme as premissas fiscais em Ajustar detalhes para concluir os totais.", "review");
      const icmsRate = get("icms");
      if (!icmsRate || form.icmsMode === "unknown") issue("Informe o ICMS da sua operação e sua modalidade de entrada para concluir a projeção.", "input");
      if (form.regime === "unknown") issue("Declare nos ajustes o regime regular ou o benefício estadual efetivamente aplicável.", "input");
      const deferRate = form.regime === "ttd" ? get("defer") : zero;
      const benefitReady = form.regime !== "unknown" && deferRate !== null;
      const assessed = (scenario: Scenario, label: string, base: Decimal, rate: Decimal) => {
        const amount = base.pct(rate).cents();
        scenario.taxes.push({ label, base: base.number(), rate: rate.number(), amount: amount.number() });
        return amount;
      };
      for (const [scenario, future] of [[today, false], [reform, true]] as const) {
        if (duty === null || baseIS === null) continue;
        scenario.taxes.push({ label: "II", base: customsValue.number(), rate: iiRate!.number(), amount: duty.number() });
        const scope = future ? "reform" : "today";
        let ipi: Decimal, pis = zero, cofins = zero, selective = zero, cbs = zero, ibs = zero;
        if (future) {
          const selectiveRate = get("is", scope), cbsRate = get("cbs", scope), ibsRate = get("ibs", scope), futureIpiRate = get("futureIpi", scope);
          if (!selectiveRate) continue;
          selective = assessed(scenario, "IS (hipótese)", baseIS, selectiveRate);
          if (!cbsRate || !ibsRate || !futureIpiRate || !fees) continue;
          // LC 214 art.69: includes II, IS and eligible customs fees, excludes IPI/ICMS.
          const vatBase = sum([customsValue, duty, selective, fees]);
          cbs = assessed(scenario, "CBS (referência)", vatBase, cbsRate);
          ibs = assessed(scenario, "IBS (informado)", vatBase, ibsRate);
          ipi = assessed(scenario, "IPI residual (informado)", baseIS, futureIpiRate);
          if (form.reformIcmsBasis === "unknown") issue("Defina a hipótese de convivência CBS/IBS na base do ICMS em 2027.", scope);
        } else {
          const ipiRate = get("ipi", scope), pisRate = get("pis", scope), cofinsRate = get("cofins", scope);
          if (!ipiRate || !pisRate || !cofinsRate) continue;
          ipi = assessed(scenario, "IPI", baseIS, ipiRate);
          pis = assessed(scenario, "PIS", customsValue, pisRate);
          cofins = assessed(scenario, "Cofins", customsValue, cofinsRate);
        }
        if (!fees) continue;
        const icmsBase = sum([customsValue, duty, ipi, pis, cofins, selective, fees,
          ...(future && form.reformIcmsBasis === "includeVat" ? [cbs, ibs] : [])]);
        if (!icmsRate || form.icmsMode === "unknown" || !benefitReady ||
          (future && form.reformIcmsBasis === "unknown")) continue;
        const icmsFactor = icmsRate.div(Decimal.from("100"));
        if (form.icmsMode === "nominal" && !one.sub(icmsFactor).positive()) {
          issue("ICMS nominal precisa ser menor que 100% para o cálculo por dentro.", scope); continue;
        }
        const assessedIcmsBase = form.icmsMode === "nominal" ? icmsBase.div(one.sub(icmsFactor)) : icmsBase;
        const fullIcms = assessedIcmsBase.pct(icmsRate).cents();
        const deferred = fullIcms.pct(deferRate!).cents();
        const paidIcms = fullIcms.sub(deferred);
        scenario.taxes.push({ label: "ICMS antes do diferimento", base: assessedIcmsBase.number(), rate: icmsRate.number(), amount: fullIcms.number() });
        scenario.trace.push({ label: "ICMS diferido — não é isenção ou crédito", amount: deferred.number() });
        scenario.trace.push({ label: "ICMS efetivamente recolhido", amount: paidIcms.number() });
        if (!operations) continue;
        // Do not include deferred ICMS in cash or grant credits on unpaid tax.
        const cash = sum([customsValue, duty, ipi, pis, cofins, selective, cbs, ibs, paidIcms, fees, operations]).cents();
        const creditPairs: [FieldKey, Decimal][] = [
          ["creditIpi", ipi], ["creditIcms", paidIcms],
          ...(future ? [["creditCbs", cbs], ["creditIbs", ibs]] as [FieldKey, Decimal][] :
            [["creditPis", pis], ["creditCofins", cofins]] as [FieldKey, Decimal][]),
        ];
        const recoverable: Decimal[] = [];
        let creditsReady = true;
        for (const [key, amount] of creditPairs) {
          const rate = get(key, scope);
          if (!rate) { creditsReady = false; continue; }
          const credit = amount.pct(rate).cents();
          recoverable.push(credit);
          scenario.trace.push({ label: `${FIELDS.find(f => f.key === key)!.label}`, amount: credit.number() });
        }
        if (!form.reviewed) continue;
        scenario.cash = cash.number();
        if (!creditsReady) continue;
        const credits = sum(recoverable).cents(), net = cash.sub(credits).cents();
        scenario.credits = credits.number(); scenario.netCost = net.number();
        scenario.unitNetCost = net.div(qty).cents().number();
        scenario.trace.push({ label: "Desembolso total", amount: cash.number() },
          { label: "Créditos elegíveis informados (sem prazo de recuperação)", amount: credits.number() },
          { label: "Custo líquido", amount: net.number() });
        calculateSale(scenario, future, net, qty, form, get, issue);
      }
    }
  } catch {
    issue("Valor fora do limite ou base inválida. Revise as entradas; nenhum total foi presumido.", "input");
    // An invalid monetary range must never leave a partially completed result looking valid.
    for (const scenario of [today, reform]) {
      scenario.cash = null; scenario.credits = null; scenario.netCost = null;
      scenario.unitNetCost = null; scenario.salePrice = null; scenario.unitSalePrice = null;
    }
  }
  const row = (key: string, label: string, a: number | null, b: number | null): ComparisonRow => {
    const difference = a !== null && b !== null ? Decimal.from(b.toFixed(2)).sub(Decimal.from(a.toFixed(2))).cents().number() : null;
    return { key, label, today: a, reform: b, difference, percent: difference !== null && a !== null && a > 0 ? difference / a * 100 : null };
  };
  const rows = [
    row("cash", "Desembolso para importar a carga", today.cash, reform.cash),
    row("unitCost", "Custo líquido por garrafa", today.unitNetCost, reform.unitNetCost),
    row("unitPrice", "Preço B2B calculado por garrafa", today.unitSalePrice, reform.unitSalePrice),
    row("totalPrice", "Preço B2B calculado da carga", today.salePrice, reform.salePrice),
  ];
  const currentPrice = actualPrice?.cents().number() ?? null;
  const commercialRows = currentPrice === null ? [] : [
    row("referenceToday", "Preço calculado hoje × informado", currentPrice, today.unitSalePrice),
    row("referenceReform", "Preço calculado na reforma × informado", currentPrice, reform.unitSalePrice),
  ].map(r => ({ label: r.label, calculated: r.reform, difference: r.difference, percent: r.percent }));
  const projectedCost = reform.unitNetCost;
  const overPrice = currentPrice !== null && projectedCost !== null && projectedCost > currentPrice
    ? { difference: Math.round((projectedCost - currentPrice) * 100) / 100, projectedCost, currentPrice } : null;
  const drivers: string[] = [];
  let creditEffect: Comparison["creditEffect"] = null;
  if (today.cash !== null && reform.cash !== null && today.netCost !== null && reform.netCost !== null) {
    const diff = (a: number, b: number) => Decimal.from(b.toFixed(2)).sub(Decimal.from(a.toFixed(2))).cents().number();
    creditEffect = {
      cashDifference: diff(today.cash, reform.cash),
      creditDifference: diff(today.credits!, reform.credits!),
      netDifference: diff(today.netCost, reform.netCost),
    };
    const taxTotal = (s: Scenario, prefixes: string[]) => sum(s.taxes.filter(t => prefixes.some(p => t.label.startsWith(p)))
      .map(t => Decimal.from(t.amount.toFixed(2)))).number();
    drivers.push(`IS acrescenta ${formatMoney(taxTotal(reform, ["IS"]))} na importação e integra a base da CBS/IBS; não foi cobrado novamente na venda.`);
    drivers.push(`CBS/IBS da projeção: ${formatMoney(taxTotal(reform, ["CBS", "IBS"]))}. PIS/Cofins atuais: ${formatMoney(taxTotal(today, ["PIS", "Cofins"]))}. Os dois regimes não são somados.`);
    drivers.push(`Créditos elegíveis: ${formatMoney(today.credits)} hoje e ${formatMoney(reform.credits)} na projeção. Reduzem o custo econômico, não o desembolso imediato.`);
    const paidIcms = (s: Scenario) => s.trace.find(t => t.label === "ICMS efetivamente recolhido")?.amount ?? null;
    drivers.push(`ICMS recolhido: ${formatMoney(paidIcms(today))} hoje e ${formatMoney(paidIcms(reform))} na projeção, sob a hipótese estadual declarada.`);
  }
  return {
    today, reform, rows, issues, commercialRows, currentPrice, overPrice, drivers, creditEffect,
    costs: costResolution.lines, warnings: comparisonWarnings(originalForm, today, reform),
    assumptions: [
      `Modelo ${TAX_MODEL_VERSION} · revisão das fontes em 06/11/2026. Hoje: 2026; projeção: 2027.`,
      "IPI 6,5%, PIS 2,1%, Cofins 9,65% e suas incidências na venda são exemplos da planilha, não alíquotas universais. Revise para seu NCM e regime.",
      "IS 11,6%/23,2% é hipótese; CBS 11,3% é referência estimada. IBS e IPI residual devem ser informados. A simulação não é apuração fiscal.",
      "Seguro e despesas têm modos vinculado e total contratado, mutuamente exclusivos. Seguro percentual acompanha FOB + frete; custos em dólar acompanham o câmbio e honorários por DI acompanham as declarações informadas. Taxas fixas por carga não escalam por garrafa. Revise os exemplos e o enquadramento.",
      "Mesma carga, câmbio e critério comercial nos dois cenários. Sem juros, prazo de crédito, cotação automática ou previsão de preço de mercado.",
      "A composição da base de ICMS na convivência com CBS/IBS é uma hipótese declarada nos ajustes, não uma regra nacional validada automaticamente.",
      "Na projeção 2027, a manutenção do ICMS e do benefício estadual informado é hipótese de comparação, não garantia de vigência. Não projetamos outros anos da transição.",
      `Enquadramento declarado, não validado automaticamente: origem ${form.context.country.trim() || "não informada"}; NCM ${form.context.ncm.trim() || "não informado"}; fundamento do II ${form.context.iiJustification.trim() || "não informado"}.`,
    ],
  };
}

type Getter = (key: FieldKey, scope?: Issue["scope"], optional?: boolean) => Decimal | null;
function calculateSale(scenario: Scenario, future: boolean, net: Decimal, qty: Decimal,
  form: CalculatorForm, get: Getter, issue: (message: string, scope: Issue["scope"]) => void): void {
  const markup = get("markup", "sale"), nominalIcms = get("saleIcms", "sale"), commission = get("commission", "sale");
  const effectiveIcms = form.regime === "ttd" ? get("saleEffectiveIcms", "sale") : nominalIcms;
  const ipiRate = get(future ? "futureSaleIpi" : "saleIpi", "sale");
  const pisRate = future ? zero : get("salePis", "sale");
  const cofinsRate = future ? zero : get("saleCofins", "sale");
  const cbsRate = future ? get("cbs", "sale") : zero;
  const ibsRate = future ? get("ibs", "sale") : zero;
  if (!markup || !nominalIcms || !effectiveIcms || !commission || !ipiRate || !pisRate || !cofinsRate || !cbsRate || !ibsRate) return;
  if (effectiveIcms.units > nominalIcms.units) {
    issue("A carga efetiva de ICMS da saída não pode superar a alíquota nominal declarada.", "sale"); return;
  }
  const rateSum = sum([effectiveIcms, commission, pisRate, cofinsRate,
    ...(form.pricingMode === "margin" ? [markup] : [])]).div(Decimal.from("100"));
  const denominator = one.sub(rateSum);
  if (!denominator.positive()) {
    issue("Margem e tributos por dentro esgotam a base de venda. Reduza os percentuais para obter denominador positivo.", "sale"); return;
  }
  const target = form.pricingMode === "markup" ? net.add(net.pct(markup)) : net;
  const saleBase = target.div(denominator).cents();
  const addLine = (label: string, base: Decimal, rate: Decimal): Decimal => {
    const amount = base.pct(rate).cents();
    scenario.salesTaxes.push({ label, base: base.number(), rate: rate.number(), amount: amount.number() });
    return amount;
  };
  addLine("ICMS efetivo da venda (por dentro)", saleBase, effectiveIcms);
  addLine("PIS da venda (por dentro)", saleBase, pisRate);
  addLine("Cofins da venda (por dentro)", saleBase, cofinsRate);
  const ipi = addLine("IPI da venda (por fora)", saleBase, ipiRate);
  // Projection excludes nominal ICMS from the sale VAT base (LC214 art.12).
  const nominalIcmsAmount = saleBase.pct(nominalIcms).cents();
  const vatBase = saleBase.sub(nominalIcmsAmount);
  const cbs = addLine("CBS da venda (por fora)", vatBase, cbsRate);
  const ibs = addLine("IBS da venda (por fora)", vatBase, ibsRate);
  const price = sum([saleBase, ipi, cbs, ibs]).cents();
  scenario.salePrice = price.number();
  scenario.unitSalePrice = price.div(qty).cents().number();
  scenario.trace.push({ label: "Base de faturamento, tributos por dentro incluídos", amount: saleBase.number() },
    { label: "Preço final da carga, tributos por fora incluídos", amount: price.number() });
}
