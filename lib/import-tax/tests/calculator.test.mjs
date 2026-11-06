import test from "node:test";
import assert from "node:assert/strict";
import { calculateComparison, createCalculatorForm, parseLocalizedNumber, formatMoney, applySetting, assumptionSummary, creditSummary } from "../src/index.ts";

function ready(overrides = {}, options = {}) {
  const f = createCalculatorForm();
  Object.assign(f, { reviewed: true, icmsMode: "nominal", regime: "regular", reformIcmsBasis: "excludeVat",
    costModes: { insurance: "manual", clearance: "manual", storage: "manual", broker: "manual", documents: "manual" } }, options);
  Object.assign(f.fields, {
    fob: "1", quantity: "1000", freight: "0", ii: "0", fx: "1", icms: "0",
    insurance: "0", origin: "0", siscomex: "0", clearance: "0", storage: "0",
    broker: "0", logistics: "0", documents: "0", afrmm: "0", customsCharges: "0",
    ipi: "0", pis: "0", cofins: "0", ibs: "0", futureIpi: "0", futureSaleIpi: "0",
    saleIcms: "0", saleIpi: "0", salePis: "0", saleCofins: "0", markup: "0",
  }, overrides);
  return f;
}
const tax = (scenario, prefix) => scenario.taxes.find(t => t.label.startsWith(prefix));

test("pré-preenchimento reproduz despesas da planilha sem duplicidade nem presumir ICMS", () => {
  const form = createCalculatorForm();
  const number = key => parseLocalizedNumber(form.fields[key]).value;
  assert.equal(number("insurance"), 140.79);
  assert.equal(number("origin"), 250);
  assert.equal(number("siscomex"), 156.71);
  const operational = ["clearance", "storage", "broker", "logistics", "documents"]
    .reduce((total, key) => total + number(key), 0);
  assert.equal(Math.round(operational * 100), 1155394);
  assert.equal(number("afrmm"), 0);
  assert.equal(form.fields.freight, "");
  assert.equal(form.fields.icms, "");
  assert.equal(form.regime, "unknown");
  assert.equal(form.reviewed, false);
  assert.match(assumptionSummary(form).join(" "), /acompanham seu câmbio/);
  assert.match(assumptionSummary(form).join(" "), /Valores fixos por carga não crescem/);
});

test("despesas pré-preenchidas entram no motor e podem ser substituídas inclusive por zero", () => {
  const sample = createCalculatorForm();
  const sampleCosts = Object.fromEntries(
    ["insurance", "origin", "siscomex", "clearance", "storage", "broker", "logistics", "documents"]
      .map(key => [key, sample.fields[key]]));
  const result = calculateComparison(ready({ ...sampleCosts, fob: "2", quantity: "20640", fx: "5,15", freight: "5650" }));
  assert.equal(result.today.customsValue, 243702.07);
  assert.equal(result.today.cash, 255412.72);
  const edited = calculateComparison(ready({ ...sampleCosts, insurance: "0", origin: "0",
    siscomex: "0", clearance: "0", storage: "0", broker: "0", documents: "0" }));
  assert.equal(edited.today.cash, 1000);
  assert.equal(createCalculatorForm().fields.broker, "7725,00");
});

for (const [text, value] of [
  ["5,50", 5.5], ["5.50", 5.5], ["1.234,56", 1234.56], ["1234.56", 1234.56],
  ["1,234.56", 1234.56], ["R$ 1.234,56", 1234.56], ["US$ 5,50", 5.5],
  ["1 234,56", 1234.56], ["1\u00a0234,56", 1234.56], ["1.234.567", 1234567],
  ["0", 0], ["0,123", .123], ["1,4%", 1.4],
]) test(`normaliza ${JSON.stringify(text)} sem perder escala`, () => {
  const n = parseLocalizedNumber(text, text.endsWith("%") ? "rate" : "money");
  assert.equal(n.status, "valid"); assert.equal(n.value, value);
});
for (const text of ["1.234", "1,234"]) test(`pede esclarecimento para ${text}`, () => {
  assert.equal(parseLocalizedNumber(text).status, "ambiguous");
});
for (const text of ["1..2", "1,2,3", "1.23.456", "12foo", "-1", "Infinity", "NaN", "1e3", "1 2", "1,234,56", "1,123456789"]) {
  test(`rejeita por inteiro ${text}`, () => assert.equal(parseLocalizedNumber(text).status, "invalid"));
}
test("vazio e digitação incompleta nunca viram zero", () => {
  assert.equal(parseLocalizedNumber("").status, "empty");
  for (const s of [",", ".", "1,", "1."]) assert.equal(parseLocalizedNumber(s).status, "incomplete");
  assert.equal(parseLocalizedNumber("1,5", "quantity").status, "invalid");
  assert.equal(parseLocalizedNumber("0", "quantity").status, "invalid");
  assert.equal(parseLocalizedNumber("100,01", "rate").status, "invalid");
  assert.equal(formatMoney(null), "Pendente");
  assert.match(formatMoney(1234.56), /1\.234,56/);
});
test("estado inicial não apresenta totais nem dispara operações externas", () => {
  const form = createCalculatorForm();
  const original = JSON.stringify(form);
  const result = calculateComparison(form);
  assert.equal(result.today.cash, null); assert.equal(result.reform.cash, null);
  assert.equal(result.overPrice, null);
  assert.equal(JSON.stringify(form), original);
  assert.ok(result.issues.length);
  assert.doesNotThrow(() => JSON.stringify(result));
});
test("cascata independente: IS 116, CBS sobre 1116 = 126,11", () => {
  const r = calculateComparison(ready());
  assert.equal(tax(r.reform, "IS").base, 1000);
  assert.equal(tax(r.reform, "IS").amount, 116);
  assert.equal(tax(r.reform, "CBS").base, 1116);
  assert.equal(tax(r.reform, "CBS").amount, 126.11);
  assert.equal(r.today.cash, 1000);
  assert.equal(r.reform.cash, 1242.11);
  assert.equal(r.reform.taxes.some(t => t.label === "PIS" || t.label === "Cofins"), false);
  assert.equal(r.issues.length, 0);
});
test("II positivo integra IS e CBS; taxas aduaneiras integram CBS, não IS", () => {
  const r = calculateComparison(ready({ ii: "10" }));
  assert.equal(tax(r.reform, "IS").base, 1100);
  assert.equal(tax(r.reform, "IS").amount, 127.6);
  assert.equal(tax(r.reform, "CBS").base, 1227.6);
  assert.equal(tax(r.reform, "CBS").amount, 138.72);
  const fees = calculateComparison(ready({ ii: "10", siscomex: "100" }));
  assert.equal(tax(fees.reform, "IS").amount, 127.6);
  assert.equal(tax(fees.reform, "CBS").base, 1327.6);
  assert.equal(tax(fees.reform, "CBS").amount, 150.02);
});
test("frete obrigatório e moedas explícitas produzem a mesma base", () => {
  const usd = calculateComparison(ready({ fob: "2", fx: "5,50", freight: "100", insurance: "20", origin: "10" }));
  const brl = calculateComparison(ready({ fob: "2", fx: "5.50", freight: "550", insurance: "20", origin: "10" }, { freightCurrency: "BRL" }));
  assert.equal(usd.today.customsValue, 11715);
  assert.equal(usd.today.cash, brl.today.cash);
  const pending = calculateComparison(ready({ freight: "" }));
  assert.equal(pending.today.cash, null);
  assert.equal(pending.reform.cash, null);
});
test("percentual 1,4 vira 1,4%, não 14% ou 140%; símbolo não troca moeda silenciosamente", () => {
  const rate = calculateComparison(ready({ icms: "1,4%" }, { icmsMode: "effective" }));
  assert.equal(tax(rate.today, "ICMS").amount, 14);
  for (const f of [ready({ fob: "R$ 100" }), ready({ freight: "R$ 100" })]) {
    const result = calculateComparison(f);
    assert.equal(result.today.cash, null);
    assert.ok(result.issues.some(i => i.message.includes("moeda colada")));
  }
  assert.equal(calculateComparison(ready({ freight: "R$ 100" }, { freightCurrency: "BRL" })).today.customsValue, 1100);
  assert.equal(parseLocalizedNumber("R$ 10", "quantity").status, "invalid");
  assert.equal(parseLocalizedNumber("10%", "money").status, "invalid");
});
test("AFRMM só sobre frete; operação não é contada duas vezes", () => {
  const r = calculateComparison(ready({ freight: "100", afrmm: "8", logistics: "100" }));
  assert.equal(r.today.customsValue, 1100);
  assert.equal(r.today.cash, 1208);
  assert.equal(tax(r.reform, "CBS").base, 1235.6);
});
test("ICMS manual nacional: nominal por dentro e carga efetiva são modos distintos", () => {
  for (const rate of ["4", "12", "18", "20"]) {
    const r = calculateComparison(ready({ icms: rate }));
    const icms = tax(r.today, "ICMS");
    assert.equal(icms.amount, Math.round(1000 / (1 - Number(rate) / 100) * Number(rate)) / 100);
  }
  const nominal = calculateComparison(ready({ icms: "18" }));
  const effective = calculateComparison(ready({ icms: "18" }, { icmsMode: "effective" }));
  assert.equal(nominal.today.cash, 1219.51);
  assert.equal(effective.today.cash, 1180);
  assert.equal(calculateComparison(ready({ icms: "" })).today.cash, null);
  assert.equal(calculateComparison(ready({}, { icmsMode: "unknown" })).today.cash, null);
  assert.equal(calculateComparison(ready({ icms: "0" })).today.cash, 1000);
  assert.equal(calculateComparison(ready({ icms: "100" })).today.cash, null);
});
test("benefício não presumido; diferimento não vira crédito", () => {
  const ttd = calculateComparison(ready({ icms: "20", defer: "100", creditIcms: "100", saleEffectiveIcms: "0" }, { regime: "ttd" }));
  assert.equal(tax(ttd.today, "ICMS").amount, 250);
  assert.equal(ttd.today.cash, 1000); assert.equal(ttd.today.credits, 0);
  const pending = calculateComparison(ready({ icms: "20" }, { regime: "ttd" }));
  assert.equal(pending.today.cash, null);
  assert.equal(calculateComparison(ready({}, { regime: "unknown" })).today.cash, null);
});
test("hipótese de base ICMS futura é explícita e não contamina o cenário atual", () => {
  const pending = calculateComparison(ready({ icms: "18" }, { reformIcmsBasis: "unknown" }));
  assert.equal(pending.reform.cash, null); assert.notEqual(pending.today.cash, null);
  const exclude = calculateComparison(ready({ icms: "18" }));
  const include = calculateComparison(ready({ icms: "18" }, { reformIcmsBasis: "includeVat" }));
  assert.ok(include.reform.cash > exclude.reform.cash);
});
test("sem revisão dos exemplos não há totais completos", () => {
  const r = calculateComparison(ready({}, { reviewed: false }));
  assert.equal(r.today.customsValue, 1000);
  assert.equal(r.today.cash, null); assert.equal(r.reform.cash, null);
  assert.ok(r.issues.some(i => i.scope === "review"));
});
test("falta de despesas operacionais não bloqueia VA/II/IS independentes", () => {
  const r = calculateComparison(ready({ storage: "", ii: "10" }));
  assert.equal(r.today.customsValue, 1000);
  assert.equal(r.today.importDuty, 100);
  assert.equal(tax(r.reform, "IS").amount, 127.6);
  assert.equal(r.today.cash, null);
});
test("créditos reduzem custo, não desembolso; indisponível não significa zero", () => {
  const f = ready({ creditCbs: "100" });
  const r = calculateComparison(f);
  assert.equal(r.reform.cash, 1242.11); assert.equal(r.reform.credits, 126.11);
  assert.equal(r.reform.netCost, 1116);
  const missing = calculateComparison(ready({ creditCbs: "" }));
  assert.equal(missing.reform.cash, 1242.11); assert.equal(missing.reform.netCost, null);
  assert.equal(missing.today.netCost, 1000);
});
test("vazios da projeção não zeram IBS/IPI ou bloqueiam indevidamente o atual", () => {
  for (const key of ["ibs", "futureIpi"]) {
    const r = calculateComparison(ready({ [key]: "" }));
    assert.equal(r.reform.cash, null);
    assert.equal(r.today.cash, 1000);
  }
});
test("markup e margem não são sinônimos e mantêm o mesmo critério nos cenários", () => {
  const markup = calculateComparison(ready({ markup: "50" }));
  const margin = calculateComparison(ready({ markup: "50" }, { pricingMode: "margin" }));
  assert.equal(markup.today.salePrice, 1500);
  assert.equal(margin.today.salePrice, 2000);
  assert.equal(calculateComparison(ready({ markup: "200" })).today.salePrice, 3000);
  const invalid = calculateComparison(ready({ markup: "95", saleIcms: "5" }, { pricingMode: "margin" }));
  assert.equal(invalid.today.salePrice, null); assert.equal(invalid.today.cash, 1000);
});
test("CBS de saída por fora exclui ICMS nominal da base; IS não é cobrado novamente", () => {
  const r = calculateComparison(ready({ saleIcms: "10", is: "0", cbs: "10", creditCbs: "100" }));
  assert.equal(r.reform.netCost, 1000);
  const cbs = r.reform.salesTaxes.find(t => t.label.startsWith("CBS"));
  assert.equal(cbs.base, 1000); assert.equal(cbs.amount, 100);
  assert.equal(r.reform.salePrice, 1211.11);
  assert.equal(r.reform.salesTaxes.some(t => t.label.startsWith("IS")), false);
});
test("preço informado não substitui preço calculado nem infere margem", () => {
  const a = calculateComparison(ready({ currentPrice: "10", markup: "" }));
  assert.equal(a.currentPrice, 10); assert.equal(a.today.unitSalePrice, null);
  assert.equal(a.reform.unitNetCost, 1.24); assert.equal(a.overPrice, null);
  assert.equal(a.commercialRows[0].calculated, null);
  const b = calculateComparison(ready({ currentPrice: "10", markup: "50" }));
  assert.equal(b.commercialRows[0].difference, -8.5);
  assert.equal(b.commercialRows[0].percent, -85);
  assert.equal(b.commercialRows[0].calculated, 1.5);
});
test("opções e resumo são idênticos nas plataformas e invalidam revisão fiscal antiga", () => {
  const f = ready({ creditCbs: "0.00" });
  const porto = applySetting(f, "category", "porto");
  assert.equal(porto.fields.is, "23,2");
  assert.equal(porto.reviewed, false);
  assert.equal(f.fields.is, "11,6");
  assert.equal(applySetting(f, "regime", "not-a-regime"), f);
  assert.match(creditSummary(f), /Nenhum crédito presumido/);
  assert.match(assumptionSummary(porto).join(" "), /23,2%/);
});
test("alerta crítico somente com custo compatível completo e maior que preço real", () => {
  assert.notEqual(calculateComparison(ready({ currentPrice: "1,00" })).overPrice, null);
  assert.equal(calculateComparison(ready({ currentPrice: "1,24" })).overPrice, null);
  assert.equal(calculateComparison(ready({ currentPrice: "" })).overPrice, null);
  assert.equal(calculateComparison(ready({ currentPrice: "0" })).overPrice.currentPrice, 0);
  assert.equal(calculateComparison(ready({ currentPrice: "1", creditCbs: "" })).overPrice, null);
});
test("diferenças positivas/negativas/nulas e base zero não geram infinito", () => {
  const equal = calculateComparison(ready({ is: "0", cbs: "0" }));
  assert.equal(equal.rows[0].difference, 0); assert.equal(equal.rows[0].percent, 0);
  const decrease = calculateComparison(ready({ ipi: "30", is: "0", cbs: "0" }));
  assert.equal(decrease.rows[0].difference, -300);
  assert.ok(decrease.rows[0].percent < 0);
  const free = calculateComparison(ready({ fob: "0" }));
  assert.equal(free.rows[0].percent, null);
  assert.equal(free.today.cash, 0);
  assert.ok(!JSON.stringify(free).includes("Infinity"));
});
test("limites, zero câmbio e entradas não numéricas não causam crash ou NaN", () => {
  for (const fields of [{ fx: "0" }, { fob: "999999999999", fx: "999999999999" }, { icms: "1oops" }, { quantity: "1,5" }]) {
    const r = calculateComparison(ready(fields));
    assert.equal(r.today.cash, null);
    assert.ok(!JSON.stringify(r).includes("NaN"));
    assert.ok(r.issues.length > 0);
  }
});
test("reconcilia o custeio SC original com arredondamento por tributo e moeda explícita", () => {
  const f = ready({
    fob: "2", quantity: "20640", fx: "5,15", freight: "5650", insurance: "140,79", origin: "250",
    ipi: "6,5", pis: "2,1", cofins: "9,65", siscomex: "156,71", documents: "11553,94",
    creditIpi: "100", creditPis: "100", creditCofins: "100", markup: "50",
    salePis: "2,1", saleCofins: "9,65", saleIpi: "6,5", saleIcms: "4",
  }, { pricingMode: "margin" });
  const r = calculateComparison(f);
  assert.equal(r.today.customsValue, 243702.07);
  assert.equal(r.today.cash, 299888.34);
  assert.equal(r.today.netCost, 255412.72);
  assert.equal(r.today.salePrice, 794203.06);
  assert.equal(r.today.unitSalePrice, 38.48);
});
