import test from "node:test";
import assert from "node:assert/strict";
import {
  CALCULATOR_FEATURE, CALCULATOR_NOTICE_KEYS, calculatorNoticePeriod, createCalculatorNoticeApi, createCalculatorNoticeController,
} from "../src/announcement.ts";

test("eligibilidade respeita permissão e escolhe um período realmente liberado", () => {
  assert.equal(calculatorNoticePeriod(() => false), null);
  assert.equal(calculatorNoticePeriod(k => k === "mercado:mes"), null, "acesso gratuito ao Mercado não libera a calculadora");
  assert.equal(calculatorNoticePeriod(k => k === CALCULATOR_FEATURE || k === "mercado:mes"), "mes");
  assert.equal(calculatorNoticePeriod(k => k === CALCULATOR_FEATURE || k === "mercado:trimestre"), "trimestre");
  assert.equal(calculatorNoticePeriod(k => k === CALCULATOR_FEATURE || k === "mercado:idealbi"), "ano");
  assert.equal(calculatorNoticePeriod(k => k === CALCULATOR_FEATURE), "ano", "Starter pode usar calculadora independentemente dos relatórios");
  assert.equal(calculatorNoticePeriod(() => false, true), "ano");
});

test("pop-up é registrado na apresentação; fechar não dispensa o banner", async () => {
  const writes = [];
  const api = { read: async () => ({ popup: false, banner: false }), write: async f => { writes.push(f); } };
  const notice = createCalculatorNoticeController("fixture-once", api);
  await notice.load();
  assert.deepEqual(notice.getSnapshot(), { showPopup: true, showBanner: true, error: null });
  assert.deepEqual(writes, [{ popup: true }]);
  notice.closePopup();
  assert.equal(notice.getSnapshot().showPopup, false);
  assert.equal(notice.getSnapshot().showBanner, true);
  const reopened = createCalculatorNoticeController("fixture-once", api);
  await reopened.load();
  assert.equal(reopened.getSnapshot().showPopup, false);
});

test("preferências persistidas suprimem os avisos, separadas por conta", async () => {
  const writes = [];
  const api = { read: async () => ({ popup: true, banner: true }), write: async f => { writes.push(f); } };
  const old = createCalculatorNoticeController("fixture-acknowledged", api);
  await old.load();
  assert.deepEqual(old.getSnapshot(), { showPopup: false, showBanner: false, error: null });
  assert.equal(writes.length, 0);
  const other = createCalculatorNoticeController("fixture-another-account", {
    read: async () => ({ popup: false, banner: false }), write: async () => {},
  });
  await other.load();
  assert.equal(other.getSnapshot().showPopup, true);
});

test("dispensar banner não repete pop-up; falha de gravação é visível e recuperável", async () => {
  let fail = true;
  const saved = { popup: true, banner: false };
  const notice = createCalculatorNoticeController("fixture-retry", {
    read: async () => ({ ...saved }),
    write: async f => { if (fail) throw Error("provider"); Object.assign(saved, f); },
  });
  await notice.load();
  notice.dismissBanner();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(notice.getSnapshot().showBanner, false);
  assert.ok(notice.getSnapshot().error);
  fail = false;
  await notice.load();
  assert.equal(notice.getSnapshot().error, null);
  assert.equal(saved.banner, true);
  assert.equal(notice.getSnapshot().showPopup, false);
});

test("falha na leitura não presume primeiro acesso; requisições simultâneas são unificadas", async () => {
  let reads = 0;
  const notice = createCalculatorNoticeController("fixture-read-fail", {
    read: async () => { reads++; throw Error("unavailable"); }, write: async () => assert.fail("não gravar sem leitura"),
  });
  await Promise.all([notice.load(), notice.load()]);
  assert.equal(reads, 1);
  assert.equal(notice.getSnapshot().showPopup, false);
  assert.equal(notice.getSnapshot().showBanner, false);
  assert.ok(notice.getSnapshot().error);
});

test("gravação incerta é reconciliada antes de repetir", async () => {
  let writes = 0;
  const saved = { popup: false, banner: false };
  const notice = createCalculatorNoticeController("fixture-uncertain", {
    read: async () => ({ ...saved }),
    write: async f => { writes++; Object.assign(saved, f); throw Error("response lost"); },
  });
  await notice.load();
  assert.ok(notice.getSnapshot().error);
  assert.equal(writes, 1);
  await notice.load();
  assert.equal(writes, 1, "leitura confirma gravação já aplicada");
  assert.equal(notice.getSnapshot().error, null);
});

test("transporte vincula JWT à conta, altera só marcadores e rejeita identidade divergente", async () => {
  const calls = [];
  const api = createCalculatorNoticeApi({
    url: "https://fixture.invalid", publicKey: "fixture-public", token: "fixture-session", userId: "fixture-id",
    fetcher: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, json: async () => ({ id: "fixture-id", user_metadata: {
        [CALCULATOR_NOTICE_KEYS.popup]: true, [CALCULATOR_NOTICE_KEYS.banner]: options.method === "PUT",
      } }) };
    },
  });
  assert.deepEqual(await api.read(), { popup: true, banner: false });
  await api.write({ banner: true });
  assert.equal(calls[1].options.headers.Authorization, "Bearer fixture-session");
  assert.deepEqual(JSON.parse(calls[1].options.body), { data: { [CALCULATOR_NOTICE_KEYS.banner]: true } });
  const wrong = createCalculatorNoticeApi({
    url: "https://fixture.invalid", publicKey: "fixture", token: "fixture", userId: "expected",
    fetcher: async () => ({ ok: true, json: async () => ({ id: "different" }) }),
  });
  await assert.rejects(wrong.read(), /mismatch/);
});
