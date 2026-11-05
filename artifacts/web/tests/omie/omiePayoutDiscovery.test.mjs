import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const webRequire = createRequire(new URL("../../package.json", import.meta.url));
const apiRequire = createRequire(new URL("../../../api-server/package.json", import.meta.url));
const { build } = apiRequire("esbuild");
const { JSDOM } = webRequire("jsdom");
const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://fixture.invalid" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = webRequire("react");
const { createRoot } = webRequire("react-dom/client");
const { act } = React;
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../../src/components/admin/OmiePayoutReconciliation.tsx", import.meta.url))],
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
  external: ["react", "react/jsx-runtime"],
  plugins: [{
    name: "fixture-only-dependencies",
    setup(b) {
      b.onResolve({ filter: /^@\// }, args => ({ path: args.path, namespace: "fixture" }));
      b.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({
        contents: args.path.includes("omiePayoutApi")
          ? `export const listPayouts = (...a) => globalThis.fixture.list(...a);
             export const discoverPayouts = (...a) => globalThis.fixture.discover(...a);
             export const previewPayout = (...a) => globalThis.fixture.preview(...a);
             export const reconcilePayout = (...a) => globalThis.fixture.reconcile(...a);`
          : args.path.includes("AdminAccessContext")
            ? `export const useAdminAccess = () => ({ hasPermission: p => globalThis.fixture.permissions.has(p) });`
            : `export const useAuth = () => ({ user: {id: globalThis.fixture.user} });`,
      }));
    },
  }],
});
const mod = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(webRequire, mod, mod.exports);
const Component = mod.exports.OmiePayoutReconciliation;
const payout = (id = "po_fixture", status = "paid") => ({
  id, status, amountCents: 19400, currency: "brl", createdDate: "2026-11-05", arrivalDate: "2026-11-07",
});
let root, calls, writes;
const flush = () => act(async () => { await Promise.resolve(); });
const button = text => [...document.querySelectorAll("button")].find(b => b.textContent.includes(text));
async function click(el) {
  assert.ok(el, "expected control exists");
  await act(async () => { el.click(); });
}
async function input(label, value) {
  const el = document.querySelector(`[aria-label="${label}"]`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, value);
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
    el.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
}
beforeEach(async () => {
  calls = []; writes = [];
  globalThis.fixture = {
    user: "fixture-user", permissions: new Set(["finance.read", "finance.manage"]),
    list: async () => ({ cases: [] }),
    discover: async (query, signal) => {
      calls.push({ query, signal });
      return { payouts: [payout()], hasMore: false, nextCursor: null };
    },
    preview: (...args) => { writes.push(args); throw Error("fixture prevents writes"); },
    reconcile: (...args) => { writes.push(args); throw Error("fixture prevents writes"); },
  };
  root = createRoot(document.getElementById("root"));
  await act(async () => root.render(React.createElement(Component)));
});
afterEach(async () => { await act(async () => root.unmount()); });

test("search and selection fill the protected form without preview, approval or financial writes", async () => {
  assert.equal(calls.length, 0, "discovery is explicit, not automatic");
  await click(button("Buscar repasses"));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].query.limit, 25);
  assert.match(document.body.textContent, /Pago no Stripe/);
  assert.match(document.body.textContent, /não comprova crédito bancário/);
  await click(button("Usar no formulário"));
  assert.equal(document.querySelector('[aria-label="Repasse Stripe"]').value, "po_fixture");
  assert.equal(document.querySelector('[aria-label="Conta bancária Omie"]').value, "");
  assert.deepEqual(writes, []);
});
test("read-only delegates can discover but cannot select or approve; revoking read hides discovery", async () => {
  fixture.permissions.delete("finance.manage");
  await act(async () => root.render(React.createElement(Component)));
  await click(button("Buscar repasses"));
  assert.equal(button("Usar no formulário"), undefined);
  assert.equal(button("Conferir repasse"), undefined);
  assert.deepEqual(writes, []);
  fixture.permissions.delete("finance.read");
  await act(async () => root.render(React.createElement(Component)));
  assert.equal(document.body.textContent, "");
});
test("pagination uses the same period and replaces results, never accumulates history", async () => {
  fixture.discover = async (query, signal) => {
    calls.push({ query, signal });
    return query.starting_after
      ? { payouts: [payout("po_next", "failed")], hasMore: false, nextCursor: null }
      : { payouts: [payout()], hasMore: true, nextCursor: "po_fixture" };
  };
  await click(button("Buscar repasses"));
  await click(button("Próxima página"));
  assert.deepEqual(calls[1].query, { ...calls[0].query, starting_after: "po_fixture" });
  assert.equal(document.querySelector('button[aria-label="Selecionar po_fixture"]'), null);
  assert.match(document.body.textContent, /Falhou/);
  await click(button("Buscar repasses"));
  assert.equal(calls[2].query.starting_after, undefined);
  assert.deepEqual(writes, []);
});
test("changing dates cancels stale discovery and clears its cursor", async () => {
  let finish;
  fixture.discover = (query, signal) => {
    calls.push({ query, signal });
    return new Promise(resolve => { finish = resolve; });
  };
  await click(button("Buscar repasses"));
  await input("Criação de", "2026-11-01");
  assert.equal(calls[0].signal.aborted, true);
  finish({ payouts: [payout()], hasMore: true, nextCursor: "po_fixture" });
  await flush();
  assert.equal(button("Usar no formulário"), undefined);
  assert.equal(button("Próxima página"), undefined);
});
test("empty, loading, error and user-switch states expose no previous user's result", async () => {
  fixture.discover = async () => ({ payouts: [], hasMore: false, nextCursor: null });
  await click(button("Buscar repasses"));
  assert.match(document.body.textContent, /Nenhum repasse encontrado/);
  fixture.discover = async () => { throw Error("Busca fictícia indisponível"); };
  await click(button("Buscar repasses"));
  assert.match(document.querySelector('[role="alert"]').textContent, /Busca fictícia indisponível/);
  let finish;
  fixture.discover = () => new Promise(resolve => { finish = resolve; });
  await click(button("Buscar repasses"));
  assert.equal(button("Buscando").disabled, true);
  fixture.user = "other-fixture-user";
  await act(async () => root.render(React.createElement(Component)));
  finish({ payouts: [payout()], hasMore: false, nextCursor: null });
  await flush();
  assert.equal(button("Usar no formulário"), undefined);
  assert.deepEqual(writes, []);
});
