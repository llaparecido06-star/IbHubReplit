import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import React, { act } from "react";
import { setAnnouncementFixture } from "./fixtures/calculator-announcement-hook";

const localRequire = createRequire(resolve(process.cwd(), "package.json"));
const { JSDOM } = localRequire("jsdom");
const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost/" });
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document,
  location: dom.window.location, history: dom.window.history,
  addEventListener: dom.window.addEventListener.bind(dom.window),
  removeEventListener: dom.window.removeEventListener.bind(dom.window),
  HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
  Node: dom.window.Node, Element: dom.window.Element, DocumentFragment: dom.window.DocumentFragment,
  MutationObserver: dom.window.MutationObserver, CustomEvent: dom.window.CustomEvent,
  NodeFilter: dom.window.NodeFilter, Event: dom.window.Event,
  getComputedStyle: dom.window.getComputedStyle,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
let root: import("react-dom/client").Root;
let Component: React.ComponentType;
let opened = 0;
let dismissed = 0;
let retried = 0;
let closed = 0;
let flags = { showPopup: false, showBanner: false, error: null as string | null };
function update() {
  setAnnouncementFixture({
    ...flags,
    onClosePopup: () => { closed++; flags.showPopup = false; },
    onDismissBanner: () => { dismissed++; flags.showBanner = false; },
    onOpenCalculator: () => { opened++; },
    retry: () => { retried++; },
  });
}
const get = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
async function render() {
  update();
  await act(async () => root.render(<Component />));
}
test.before(() => {
  const { createRoot } = localRequire("react-dom/client");
  root = createRoot(document.getElementById("root")!);
  // Load DOM-aware dialog libraries only after jsdom is installed.
  Component = require("../src/components/market/CalculatorAnnouncement").default;
});
test.after(async () => { await act(async () => root.unmount()); dom.window.close(); });

test("sem elegibilidade ou conteúdo, não exibe nenhuma divulgação", async () => {
  await render();
  assert.equal(document.getElementById("root")!.innerHTML, "");
});
test("banner tem ações separadas para abrir a calculadora e dispensar", async () => {
  flags = { showPopup: false, showBanner: true, error: null };
  await render();
  assert.ok(get("calculator-announcement-banner"));
  assert.equal(get("calculator-announcement-popup"), null);
  await act(async () => get("button-calculator-announcement-open-banner")!.click());
  assert.equal(opened, 1);
  assert.equal(dismissed, 0);
  await act(async () => get("button-calculator-banner-dismiss")!.click());
  await render();
  assert.equal(dismissed, 1);
  assert.equal(get("calculator-announcement-banner"), null);
});
test("pop-up acessível pode ser fechado sem remover o banner", async () => {
  flags = { showPopup: true, showBanner: true, error: null };
  await render();
  const dialog = get("calculator-announcement-popup")!;
  assert.ok(dialog);
  assert.equal(dialog.getAttribute("role"), "dialog");
  assert.ok(dialog.getAttribute("aria-labelledby"));
  assert.ok(dialog.textContent?.includes("impactar o custo da sua importação"));
  await act(async () => get("button-calculator-announcement-later")!.click());
  await render();
  assert.equal(closed, 1);
  assert.equal(get("calculator-announcement-popup"), null);
  assert.ok(get("calculator-announcement-banner"));
});
test("CTA do pop-up abre o mesmo destino e erros permitem nova tentativa", async () => {
  flags = { showPopup: true, showBanner: false, error: null };
  await render();
  await act(async () => get("button-calculator-announcement-open-popup")!.click());
  assert.equal(opened, 2);
  flags = { showPopup: false, showBanner: false, error: "Falha de teste sanitizada" };
  await render();
  assert.ok(get("calculator-announcement-error")?.textContent?.includes("Falha de teste"));
  await act(async () => get("button-calculator-notice-retry")!.click());
  assert.equal(retried, 1);
});

test("prévia bloqueada não monta formulário real e oferece planos somente na web", async () => {
  const LockedPreview = require("../src/components/market/CalculatorAccessPreview").default;
  await act(async () => root.render(<LockedPreview />));
  const preview = get("calculator-locked-preview")!;
  assert.ok(preview.textContent?.includes("Disponível a partir do Starter"));
  assert.equal(preview.querySelectorAll("input,select,textarea").length, 0);
  assert.equal(get("button-toggle-calculator"), null);
  assert.ok(preview.querySelector('[aria-hidden="true"][inert]'), "prévia decorativa não recebe foco");
  assert.equal(get("link-calculator-plans")?.getAttribute("href"), "/assinar");
});
