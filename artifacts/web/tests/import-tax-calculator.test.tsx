import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import React, { act } from "react";
import ImportTaxCalculator from "../src/components/market/ImportTaxCalculator";

// jsdom remains a runtime dev dependency, rather than bundling its native/node internals.
const localRequire = createRequire(resolve(process.cwd(), "package.json"));
const { JSDOM } = localRequire("jsdom");
const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost/" });
const scrolled: Element[] = [];
dom.window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this); };
const animationFrame = (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0) as unknown as number;
Object.defineProperty(dom.window, "matchMedia", { value: () => ({ matches: false }), configurable: true });
dom.window.requestAnimationFrame = animationFrame;
dom.window.cancelAnimationFrame = (handle: number) => clearTimeout(handle);
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement, Event: dom.window.Event,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: animationFrame,
  cancelAnimationFrame: dom.window.cancelAnimationFrame,
});
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
let root: import("react-dom/client").Root;
test.before(() => {
  const { createRoot } = localRequire("react-dom/client");
  root = createRoot(document.getElementById("root")!);
});
test.after(() => dom.window.close());
const byId = (id: string): HTMLElement => {
  const el = document.querySelector(`[data-testid="${id}"]`);
  assert.ok(el, `${id} precisa estar visível`); return el as HTMLElement;
};
async function fill(key: string, value: string) {
  const input = byId(`input-${key}`) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  assert.equal((byId(`input-${key}`) as HTMLInputElement).value, value, "texto cru preservado");
}
async function choose(key: string, value: string) {
  await act(async () => {
    const select = byId(`select-${key}`) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
}
async function confirmResults() {
  await act(async () => { byId("button-confirm-results").click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
}
async function openCalculator() {
  await act(async () => { byId("button-toggle-calculator").click(); });
  assert.equal(byId("button-toggle-calculator").getAttribute("aria-expanded"), "true");
  assert.equal(byId("section-calculator-content").hidden, false);
}

test("card recolhido inicialmente, formulário acessível ao abrir e pendências persistentes", async () => {
  await act(async () => root.render(<ImportTaxCalculator />));
  assert.equal(byId("button-toggle-calculator").getAttribute("aria-expanded"), "false");
  assert.ok(byId("button-toggle-calculator").textContent?.includes("Simular minha importação"));
  assert.equal(byId("section-calculator-content").hidden, true, "campos e resultados ocultos inicialmente");
  await openCalculator();
  assert.equal(document.querySelectorAll('[data-testid^="input-"]').length, 6);
  assert.equal(document.querySelector('[data-testid="section-tax-education"]'), null, "sem bloco educativo no topo");
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.ok(byId("row-compare-cash").textContent?.includes("Pendente"));
  assert.equal(document.querySelector("#itc-advanced"), null);
  assert.ok(byId("button-toggle-advanced").compareDocumentPosition(byId("summary-assumptions")) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    "ajustar detalhes vem antes do bloco de avisos");
  assert.equal(byId("summary-assumptions").querySelectorAll('[data-testid^="chip-"]').length, 3, "somente categorias pendentes");
  assert.equal(document.querySelector('[data-testid="chip-category"]'), null, "categoria preenchida não aparece no aviso");
  assert.equal(document.querySelector('[data-testid="text-credit-summary"]'), null, "sem explicação duplicada");
  assert.ok(document.querySelector("#itc-icms-help")?.textContent?.includes("desembaraço"));
  const ids = [...document.querySelectorAll("[id]")].map(el => el.id);
  assert.equal(ids.length, new Set(ids).size, "não repetir IDs dos textos de ajuda");
});

test("edição real do componente: cálculos, moeda, ajustes e alerta sem contas reais", async () => {
  for (const [k, v] of Object.entries({ fob: "1", quantity: "1000", freight: "0", fx: "1", ii: "0", icms: "0" })) await fill(k, v);
  assert.ok(byId("row-compare-cash").textContent?.includes("Pendente"), "falta revisão e regimes");
  await act(async () => byId("button-toggle-advanced").click());
  for (const key of ["insurance", "clearance", "storage", "broker", "documents"]) await choose(`cost-${key}`, "manual");
  for (const [key, expected] of Object.entries({ insurance: "140,79", origin: "250", siscomex: "156,71",
    clearance: "702,98", storage: "515", broker: "7725,00", documents: "2610,96" })) {
    assert.equal((byId(`input-${key}`) as HTMLInputElement).value, expected);
  }
  assert.ok(document.body.textContent?.includes("Valores fixos por carga não crescem"));
  // Preserve independent zero-cost tax fixtures while proving every prefill remains editable.
  for (const key of ["insurance", "origin", "siscomex", "clearance", "storage", "broker", "documents"]) await fill(key, "0");
  await choose("icmsMode", "effective"); await choose("regime", "regular"); await choose("reformIcmsBasis", "excludeVat");
  assert.equal(document.querySelector('[data-testid="summary-assumptions"]'), null, "aviso some quando não há premissas pendentes");
  for (const [k, v] of Object.entries({ ipi: "0", pis: "0", cofins: "0", ibs: "0", futureIpi: "0", futureSaleIpi: "0", saleIcms: "0", saleIpi: "0", salePis: "0", saleCofins: "0", markup: "0" })) await fill(k, v);
  await confirmResults();
  assert.equal(document.querySelector("#itc-advanced"), null, "confirmação recolhe ajustes");
  assert.ok(scrolled.some(el => el === byId("section-results")), "leva ao resultado");
  assert.ok(byId("row-compare-cash").textContent?.includes("1.242,11"), "cascata da CBS refletida no resultado renderizado");
  assert.ok(byId("row-compare-cash").textContent?.includes("1.000,00"));
  await act(async () => byId("button-edit-details").click());
  await fill("currentPrice", "1,00");
  assert.ok(byId("alert-over-price").textContent?.includes("Custo projetado acima"));
  assert.ok(byId("commercial-comparison").textContent?.includes("Preço calculado hoje"));
  await fill("currentPrice", "1,24");
  assert.equal(document.querySelector('[data-testid="alert-over-price"]'), null, "igualdade não é prejuízo");
  await fill("fx", "5,");
  assert.ok(byId("row-compare-cash").textContent?.includes("Pendente"), "decimal incompleto não vira número parcial");
  assert.equal(document.querySelector('[data-testid="alert-over-price"]'), null);
  await fill("fx", "5,50");
  const commaResult = byId("row-compare-cash").textContent;
  await fill("fx", "5.50");
  assert.equal(byId("row-compare-cash").textContent, commaResult);
  await act(async () => byId("button-freight-BRL").click());
  assert.equal(byId("button-freight-BRL").getAttribute("aria-checked"), "true");
  assert.ok(document.querySelector("#itc-freight-help")?.textContent?.includes("BRL"));
  await fill("icms", "1oops");
  assert.ok(document.querySelector("#itc-icms-error"));
  assert.ok(document.querySelector("#itc-icms-help"), "microtexto não some durante correção");
});

test("vinculação, substituição manual, avisos e resumo executivo reagem às edições", async () => {
  await act(async () => root.render(<ImportTaxCalculator key="linked-costs" />));
  await openCalculator();
  assert.ok(byId("executive-cash").textContent?.includes("Pendente"));
  assert.ok(document.body.textContent?.includes("Cenário hipotético de 2027"));
  for (const [k, v] of Object.entries({ fob: "2", quantity: "20640", freight: "5650", fx: "5,15", ii: "21", icms: "0" })) await fill(k, v);
  await act(async () => byId("button-toggle-advanced").click());
  assert.equal(document.querySelector('[data-testid="input-insurance"]'), null, "total vinculado não é editável");
  assert.ok(byId("text-cost-insurance").textContent?.includes("140,79"));
  assert.ok(byId("text-cost-broker").textContent?.includes("7.725,00"));
  await fill("fx", "6");
  assert.ok(byId("text-cost-broker").textContent?.includes("9.000,00"));
  await fill("declarations", "1");
  assert.ok(byId("text-cost-broker").textContent?.includes("1.500,00"));
  await choose("cost-broker", "manual");
  assert.equal(document.querySelector('[data-testid="input-declarations"]'), null);
  await fill("broker", "999,99");
  const manualBrokerInput = byId("input-broker");
  await act(async () => { byId("button-collapse-calculator").click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  await openCalculator();
  assert.equal(byId("input-broker"), manualBrokerInput, "reabrir mantém os campos montados");
  assert.equal((byId("input-broker") as HTMLInputElement).value, "999,99", "preserva total contratado");
  assert.equal((byId("select-cost-broker") as HTMLSelectElement).value, "manual", "preserva modo manual");
  await choose("cost-broker", "linked");
  assert.ok(byId("text-cost-broker").textContent?.includes("1.500,00"));
  await choose("cost-broker", "manual");
  assert.equal((byId("input-broker") as HTMLInputElement).value, "999,99");
  await choose("cost-broker", "linked");
  await fill("declarations", "6");
  await fill("fx", "5,15");
  await fill("quantity", "1000");
  assert.ok(byId("warning-reference-cargo-size").textContent?.includes("taxas fixas"));
  await fill("quantity", "20640");
  assert.equal(document.querySelector('[data-testid="warning-reference-cargo-size"]'), null);
  await choose("icmsMode", "nominal");
  await choose("regime", "ttd");
  assert.ok(byId("warning-incomplete-benefit").textContent?.includes("pendentes"));
  await choose("reformIcmsBasis", "includeVat");
  for (const [k, v] of Object.entries({ ibs: "0", futureIpi: "0", futureSaleIpi: "0", markup: "50",
    saleIcms: "4", saleEffectiveIcms: "4", defer: "4", creditCbs: "100" })) await fill(k, v);
  assert.ok(byId("warning-zero-icms-deferment").textContent?.includes("não reduz"));
  await confirmResults();
  assert.equal(document.querySelector("#itc-advanced"), null);
  assert.ok(byId("warning-credit-treatment").textContent?.includes("não apenas"));
  assert.ok(byId("executive-cash").textContent?.includes("Aumenta"));
  assert.ok(byId("executive-unitCost").textContent?.includes("Diminui"));
  assert.ok(byId("executive-unitPrice").textContent?.includes("mesmo markup"));
  for (const amount of ["23.608,23", "37.204,37", "13.596,14"]) assert.ok(byId("credit-effect").textContent?.includes(amount));
  const resultNode = byId("credit-effect");
  const resultText = resultNode.textContent;
  await act(async () => { byId("button-collapse-calculator").click(); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  assert.equal(byId("section-calculator-content").hidden, true);
  assert.equal(byId("button-toggle-calculator").getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement, byId("button-toggle-calculator"), "recolher devolve foco ao card");
  await openCalculator();
  assert.equal(byId("credit-effect"), resultNode, "não desmonta o cálculo");
  assert.equal(byId("credit-effect").textContent, resultText, "preserva resultados e aceite");
  const ids = [...document.querySelectorAll("[id]")].map(el => el.id);
  assert.equal(ids.length, new Set(ids).size);
  await act(async () => byId("button-edit-details").click());
  assert.equal((byId("input-declarations") as HTMLInputElement).value, "6", "reabrir preserva edição");
  await fill("creditCbs", "0");
  assert.equal(document.querySelector('[data-testid="warning-credit-treatment"]'), null);
  await fill("fx", "");
  assert.ok(byId("executive-cash").textContent?.includes("Pendente"));
  assert.equal(document.querySelector('[data-testid="credit-effect"]'), null);
});

test("confirmar no final mantém ajustes abertos quando faltam dados e informa pendências", async () => {
  await act(async () => root.render(<ImportTaxCalculator key="invalid-confirmation" />));
  await openCalculator();
  assert.equal(document.querySelector('[data-testid="checkbox-reviewed"]'), null, "não exige voltar ao checkbox no topo");
  await act(async () => byId("button-toggle-advanced").click());
  await confirmResults();
  assert.ok(document.querySelector("#itc-advanced"));
  assert.ok(byId("confirmation-pending").textContent);
  assert.ok(byId("row-compare-cash").textContent?.includes("Pendente"), "não aprova entradas incompletas");
  const details = document.querySelector("#itc-advanced")!;
  assert.ok(details.compareDocumentPosition(byId("summary-assumptions")) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    "detalhes abertos ficam acima dos avisos");
  assert.ok(details.compareDocumentPosition(byId("button-confirm-results")) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    "confirmação fica depois dos detalhes");
  for (const [k, v] of Object.entries({ fob: "2", quantity: "20640", freight: "5650", fx: "5,15", ii: "21", icms: "0",
    ibs: "0", futureIpi: "0", futureSaleIpi: "0", markup: "50", saleIcms: "4" })) await fill(k, v);
  await choose("icmsMode", "nominal"); await choose("regime", "regular"); await choose("reformIcmsBasis", "includeVat");
  await confirmResults();
  assert.equal(document.querySelector("#itc-advanced"), null);
  assert.equal(document.querySelector('[data-testid="confirmation-pending"]'), null);
  assert.ok(!byId("row-compare-cash").textContent?.includes("Pendente"));
});

test("link de divulgação expande diretamente e novos cliques reabrem sem apagar valores", async () => {
  await act(async () => root.render(<ImportTaxCalculator key="deep-link" openRequest="first" />));
  assert.equal(byId("section-calculator-content").hidden, false);
  await fill("fob", "7,35");
  await act(async () => byId("button-toggle-calculator").click());
  assert.equal(byId("section-calculator-content").hidden, true);
  await act(async () => root.render(<ImportTaxCalculator key="deep-link" openRequest="second" />));
  assert.equal(byId("section-calculator-content").hidden, false);
  assert.equal((byId("input-fob") as HTMLInputElement).value, "7,35");
  await act(async () => root.unmount());
});
