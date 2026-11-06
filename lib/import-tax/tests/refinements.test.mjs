import test from "node:test";
import assert from "node:assert/strict";
import {
  createCalculatorForm, calculateComparison, resolveCosts, applyCostMode,
  executiveSummary, COST_RULES,
} from "../src/index.ts";

function complete(fields = {}, settings = {}) {
  const form = createCalculatorForm();
  Object.assign(form.fields, {
    fob: "2", quantity: "20640", freight: "5650", ii: "21", fx: "5,15", icms: "0",
    ibs: "0", futureIpi: "0", futureSaleIpi: "0", markup: "50", saleIcms: "4",
    defer: "4", saleEffectiveIcms: "4", creditCbs: "100",
  }, fields);
  Object.assign(form, { reviewed: true, icmsMode: "nominal", regime: "ttd", reformIcmsBasis: "includeVat" }, settings);
  return form;
}
const line = (form, key) => resolveCosts(form).lines.find(l => l.key === key);
const warning = (r, code) => r.warnings.find(w => w.code === code);

test("vinculados reconciliam planilha no câmbio de referência sem alterar estado cru", () => {
  const form = complete();
  const raw = JSON.stringify(form);
  const resolved = resolveCosts(form);
  assert.deepEqual(Object.fromEntries(resolved.lines.map(l => [l.key, l.value])), {
    insurance: 140.79, clearance: 702.98, storage: 515, broker: 7725, documents: 2610.96,
  });
  assert.equal(resolved.issues.length, 0);
  assert.equal(JSON.stringify(form), raw);
});

test("seguro percentual acompanha garrafas/FOB e frete, sem escalar taxas fixas", () => {
  assert.equal(line(complete({ quantity: "41280" }), "insurance").value, 264.63);
  assert.equal(line(complete({ fob: "4" }), "insurance").value, 264.63);
  assert.equal(line(complete({ freight: "10000" }), "insurance").value, 153.84);
  for (const key of ["clearance", "storage", "broker", "documents"]) {
    assert.equal(line(complete({ quantity: "41280" }), key).value, line(complete(), key).value);
  }
});

test("custos em dólar acompanham câmbio; documentos em reais não são reconvertidos", () => {
  const resolved = resolveCosts(complete({ fx: "6" }));
  const costs = Object.fromEntries(resolved.lines.map(l => [l.key, l.value]));
  assert.equal(costs.insurance, 140.79);
  assert.equal(costs.clearance, 819);
  assert.equal(costs.storage, 600);
  assert.equal(costs.broker, 9000);
  assert.equal(costs.documents, 2786.91);
  assert.equal(resolved.form.fields.siscomex, "156,71");
});

test("seguro aceita frete em reais com conversão explícita equivalente", () => {
  assert.equal(line(complete({ freight: "29097,50" }, { freightCurrency: "BRL" }), "insurance").value, 140.79);
  const comma = calculateComparison(complete({ fx: "5,15" }));
  const dot = calculateComparison(complete({ fx: "5.15" }));
  assert.deepEqual(comma.rows, dot.rows);
});

test("despachante por DI não por garrafa; zero e fração de DI são pendências", () => {
  assert.equal(line(complete({ declarations: "1" }), "broker").value, 1287.5);
  assert.equal(line(complete({ brokerUsd: "0" }), "broker").value, 0);
  for (const text of ["", "0", "1,5", "6oops", "R$ 6"]) {
    const result = calculateComparison(complete({ declarations: text }));
    assert.equal(result.today.cash, null);
    assert.ok(result.issues.some(i => i.field === "declarations"));
  }
});

for (const key of ["insurance", "clearance", "storage", "broker", "documents"]) {
  test(`${key}: total contratado substitui, não soma, e alternância preserva entradas`, () => {
    let form = complete({ [key]: "10" });
    assert.notEqual(line(form, key).value, 10);
    form = applyCostMode(form, key, "manual");
    assert.equal(form.reviewed, false);
    assert.equal(line(form, key).value, 10);
    form.fields.fx = "6";
    assert.equal(line(form, key).value, 10);
    form = applyCostMode(form, key, "linked");
    assert.notEqual(line(form, key).value, 10);
    form = applyCostMode(form, key, "manual");
    assert.equal(line(form, key).value, 10);
    form.fields[key] = "0";
    assert.equal(line(form, key).value, 0);
  });
}

test("campos de modos inativos não bloqueiam nem entram no custeio", () => {
  const manualForm = complete({ insuranceRate: "", brokerUsd: "oops", declarations: "0",
    clearanceUsd: "", storageUsd: "R$ 20", documentsUsd: "", documentsBrl: "" },
  { costModes: Object.fromEntries(COST_RULES.map(r => [r.key, "manual"])) });
  const result = calculateComparison(manualForm);
  assert.equal(result.issues.length, 0);
  assert.equal(result.today.cash, 354392.31);
  const linkedForm = complete({ insurance: "", clearance: "oops", storage: "", broker: "R$ 0", documents: "" });
  assert.equal(calculateComparison(linkedForm).today.cash, 354392.31);
});

test("dependências ausentes/ambíguas/moeda divergente não geram totais automáticos falsos", () => {
  for (const [key, value] of [
    ["fx", ""], ["fx", "0"], ["fx", "5,"], ["fx", "USD 5"], ["quantity", ""],
    ["insuranceRate", "101"], ["clearanceUsd", "R$ 100"], ["storageUsd", "1.234"],
    ["documentsBrl", "US$ 100"], ["freight", ""],
  ]) {
    const result = calculateComparison(complete({ [key]: value }));
    assert.equal(result.today.cash, null, `${key}: ${value}`);
    assert.ok(result.issues.some(i => i.field === key || i.message.includes("cotação")), key);
    assert.doesNotThrow(() => JSON.stringify(result));
  }
});

test("carga diferente avisa custos fixos de exemplo sem multiplicá-los pela quantidade", () => {
  assert.ok(warning(calculateComparison(complete({ quantity: "1000" })), "reference-cargo-size"));
  assert.ok(warning(calculateComparison(complete({ quantity: "41280" })), "reference-cargo-size"));
  assert.equal(warning(calculateComparison(complete()), "reference-cargo-size"), undefined);
  assert.equal(warning(calculateComparison(complete({ quantity: "" })), "reference-cargo-size"), undefined);
});

test("ICMS zero com diferimento gera aviso não bloqueante e não muda impostos", () => {
  const form = complete();
  const result = calculateComparison(form);
  assert.ok(warning(result, "zero-icms-deferment"));
  assert.equal(result.today.cash, 354392.31);
  assert.equal(form.fields.icms, "0");
  assert.equal(form.fields.defer, "4");
  assert.equal(warning(calculateComparison(complete({ defer: "0" })), "zero-icms-deferment"), undefined);
  assert.equal(warning(calculateComparison(complete({ icms: "18" })), "zero-icms-deferment"), undefined);
});

test("benefício incompleto avisa e mantém resultados dependentes pendentes", () => {
  const missingDefer = calculateComparison(complete({ defer: "" }));
  assert.ok(warning(missingDefer, "incomplete-benefit"));
  assert.equal(missingDefer.today.cash, null);
  const missingSale = calculateComparison(complete({ saleEffectiveIcms: "" }));
  assert.ok(warning(missingSale, "incomplete-benefit"));
  assert.notEqual(missingSale.today.cash, null);
  assert.equal(missingSale.today.salePrice, null);
});

test("efeito dos créditos reconcilia diferença de caixa menos diferença de créditos", () => {
  const form = complete();
  const result = calculateComparison(form);
  assert.equal(result.today.cash, 354392.31);
  assert.equal(result.reform.cash, 378000.54);
  assert.equal(result.reform.netCost, 340796.17);
  assert.deepEqual(result.creditEffect, { cashDifference: 23608.23, creditDifference: 37204.37, netDifference: -13596.14 });
  assert.ok(warning(result, "credit-treatment"));
  assert.equal(form.fields.creditIpi, "0");
  assert.equal(form.fields.creditCbs, "100");
  const noCredits = calculateComparison(complete({ creditCbs: "0" }));
  assert.equal(warning(noCredits, "credit-treatment"), undefined);
  assert.equal(noCredits.creditEffect.creditDifference, 0);
  assert.equal(noCredits.creditEffect.cashDifference, noCredits.creditEffect.netDifference);
});

test("créditos em ambos os cenários explicam efeito sem alertar assimetria de tudo-ou-nada", () => {
  const result = calculateComparison(complete({ creditIpi: "100", creditPis: "100", creditCofins: "100" }));
  assert.equal(warning(result, "credit-treatment"), undefined);
  assert.notEqual(result.creditEffect, null);
  assert.equal(result.creditEffect.netDifference, 34206.02);
});

test("resumo executivo mostra aumento de caixa, queda de custo e preço hipotético", () => {
  const form = complete();
  const items = executiveSummary(calculateComparison(form), form);
  assert.equal(items.length, 3);
  assert.match(items[0].text, /Aumenta.*23\.608,23/);
  assert.match(items[1].text, /Diminui.*0,66.*por garrafa/);
  assert.match(items[2].title, /mesmo markup/);
  assert.match(items[2].text, /Diminui.*3,96/);
  const margin = complete({ markup: "20" }, { pricingMode: "margin" });
  assert.match(executiveSummary(calculateComparison(margin), margin)[2].title, /mesma margem/);
});

test("resumo não promete economia com dados pendentes, sem revisão ou diferença zero", () => {
  const initial = createCalculatorForm();
  assert.ok(executiveSummary(calculateComparison(initial), initial).every(i => i.pending && !i.text.includes("Diminui")));
  const unreviewed = complete({}, { reviewed: false });
  const r = calculateComparison(unreviewed);
  assert.equal(r.creditEffect, null);
  assert.ok(executiveSummary(r, unreviewed).every(i => i.pending));
  const zero = complete({ ipi: "0", pis: "0", cofins: "0", is: "0", cbs: "0", creditCbs: "0", salePis: "0", saleCofins: "0", saleIpi: "0" });
  assert.ok(executiveSummary(calculateComparison(zero), zero).every(i => i.text.includes("Sem diferença")));
});
