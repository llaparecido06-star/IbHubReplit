import test from "node:test";
import assert from "node:assert/strict";
import { createOmieReader, matchOmieClient, matchOmiePayment } from "./omieReadOnly.mjs";
const client = { codigo_cliente_omie: 1, codigo_cliente_integracao: "", cnpj_cpf: "11.222.333/0001-81", email: "fixture@example.invalid" };
const customer = { account: "new", customerId: "cus_fixture", documents: ["11222333000181"], email: "fixture@example.invalid" };
const payment = { account: "new", id: "ch_fixture", paymentIntent: "pi_fixture", invoiceIds: ["in_fixture"], amountCents: 10000, currency: "brl" };
const linked = { status: "matched", ids: [1] };
const receivable = { codigo_cliente_fornecedor: 1, valor_documento: 100, status_titulo: "RECEBIDO", codigo_lancamento_integracao: "ibhub:stripe:new:ch_fixture" };
test("classifies the API add-on block without exposing the provider body or retrying", async () => {
  let calls = 0;
  const read = createOmieReader({ key: "fixture-key", secret: "fixture-secret", fetchImpl: async () => {
    calls++;
    return { ok: false, status: 403, json: async () => ({
      faultcode: "SOAP-ENV:Server-API_ADDON_REQUIRED", faultstring: "private fixture details",
    }) };
  } });
  await assert.rejects(() => read("companies"), error => {
    assert.equal(error.code, "api_addon_required");
    assert.equal(error.message, "api_addon_required");
    return true;
  });
  assert.equal(calls, 1);
});
test("only allowlisted methods, fixed origin, no redirects", async () => {
  let request;
  const read = createOmieReader({ key: "fake-key", secret: "fake-secret", fetchImpl: async (url, init) => {
    request = { url, ...init };
    return { ok: true, json: async () => ({ pagina: 1, total_de_registros: 0, total_de_paginas: 0, clientes_cadastro: [] }) };
  } });
  await assert.rejects(read("IncluirCliente"), /read_method_not_allowed/);
  await assert.rejects(read("__proto__"), /read_method_not_allowed/);
  assert.equal(request, undefined);
  assert.deepEqual(await read("clients"), []);
  assert.equal(request.url, "https://app.omie.com.br/api/v1/geral/clientes/");
  assert.equal(JSON.parse(request.body).call, "ListarClientes");
  assert.equal(request.redirect, "error");
});
test("pagination reads the entire source", async () => {
  let calls = 0;
  const read = createOmieReader({ key: "fake", secret: "fake", fetchImpl: async () => {
    calls++; return { ok: true, json: async () => ({ pagina: calls, total_de_registros: 2, total_de_paginas: 2, clientes_cadastro: [{ codigo_cliente_omie: calls }] }) };
  } });
  assert.equal((await read("clients")).length, 2);
});
test("source changes and partial pages fail explicitly", async () => {
  let calls = 0;
  const read = createOmieReader({ key: "fake", secret: "fake", fetchImpl: async () => {
    calls++; return { ok: true, json: async () => ({ pagina: calls, total_de_registros: calls === 1 ? 2 : 3,
      total_de_paginas: 2, clientes_cadastro: [{ codigo_cliente_omie: calls }] }) };
  } });
  await assert.rejects(read("clients"), /source_changed_during_read/);
});
test("provider faults never expose raw bodies", async () => {
  const read = createOmieReader({ key: "fake", secret: "fake", fetchImpl: async () => ({
    ok: true, json: async () => ({ faultstring: "secret=do-not-echo", faultcode: "private-data" }),
  }) });
  await assert.rejects(read("clients"), e => e.message === "provider_fault" && !String(e).includes("do-not-echo"));
});
test("unavailable provider is not interpreted as an empty source", async () => {
  const read = createOmieReader({ key: "fake", secret: "fake", fetchImpl: async () => { throw Error("private-url"); } });
  await assert.rejects(read("clients"), /transport_unavailable/);
});
test("unique fiscal identity links, names and email alone do not", () => {
  assert.equal(matchOmieClient(customer, [client]).status, "matched");
  assert.equal(matchOmieClient({ ...customer, documents: [] }, [client]).reason, "email_only_not_proof");
  assert.equal(matchOmieClient({ ...customer, documents: [], email: "" }, [client]).status, "unmatched");
});
test("duplicated fiscal identity and multiple documents require review", () => {
  assert.equal(matchOmieClient(customer, [client, { ...client, codigo_cliente_omie: 2 }]).status, "review");
  assert.equal(matchOmieClient({ ...customer, documents: ["11222333000181", "11144477735"] }, [client]).reason, "multiple_fiscal_identities");
});
test("email never merges conflicting fiscal documents", () => {
  assert.equal(matchOmieClient({ ...customer, documents: ["11144477735"] }, [client]).reason, "email_fiscal_conflict");
});
test("integration conflicts with another fiscal client are blocked", () => {
  const external = { ...client, codigo_cliente_omie: 2, codigo_cliente_integracao: "ibhub:stripe:new:cus_fixture", cnpj_cpf: "11144477735" };
  assert.equal(matchOmieClient(customer, [client, external]).status, "review");
});
test("a financial reference does not prove baixa or bank receipt", () => {
  assert.deepEqual(matchOmiePayment(payment, linked, [receivable]), {
    status: "existing", reason: "financial_reference_matches", receiptVerified: false,
  });
});
test("same customer and amount are only a candidate, never a confirmed duplicate", () => {
  const result = matchOmiePayment(payment, linked, [{ ...receivable, codigo_lancamento_integracao: "" }]);
  assert.equal(result.reason, "possible_manual_entry");
  assert.equal(result.status, "review");
});
test("legacy company is excluded even with an apparent matching reference", () => {
  assert.equal(matchOmiePayment({ ...payment, account: "legacy" }, linked, [receivable]).status, "excluded");
});
test("cancelled, refunded, disputed, mismatching amount/currency/customer remain review-only", () => {
  assert.equal(matchOmiePayment(payment, linked, [{ ...receivable, status_titulo: "CANCELADO" }]).status, "review");
  for (const override of [{ refunded: true }, { disputed: true }, { currency: "usd" }, { amountCents: 9999 }])
    assert.equal(matchOmiePayment({ ...payment, ...override }, linked, [receivable]).status, "review");
  assert.equal(matchOmiePayment(payment, { status: "unmatched", ids: [] }, [receivable]).status, "review");
});
test("duplicate financial references cannot be silently consolidated", () => {
  assert.equal(matchOmiePayment(payment, linked, [receivable, receivable]).reason, "multiple_financial_references");
});
