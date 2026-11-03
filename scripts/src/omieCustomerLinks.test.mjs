import test from "node:test";
import assert from "node:assert/strict";
import { planCustomer, createCustomerGateway, executeCustomerAction, validBrazilDocument, integrationCode, fingerprint,
  createListSnapshotCache } from "./omieCustomerLinks.mjs";
import { matchOmieClient, omieCustomerIntegrationCode } from "./omieReadOnly.mjs";
const person = { id: "cus_fixture", profileId: "fixture-profile", profileCount: 1,
  name: "Pessoa de Teste", email: "fixture@example.test", countries: ["BR"], documents: [] };
const existing = { codigo_cliente_omie: 123, codigo_cliente_integracao: integrationCode(person.id),
  razao_social: person.name, email: person.email, bloquear_faturamento: "S", recomendacoes: { gerar_boletos: "N" } };
test("missing fiscal document is explicit and cannot create invoices or slips", () => {
  const a = planCustomer(person, []);
  assert.equal(a.action, "create"); assert.equal(a.payload.cnpj_cpf, undefined);
  assert.match(a.payload.observacao, /PENDÊNCIA FISCAL/);
  assert.equal(a.payload.bloquear_faturamento, "S"); assert.equal(a.payload.recomendacoes.gerar_boletos, "N");
});
test("country unknown/foreign/conflicting, missing profile and failed sources require review", () => {
  for (const change of [{ countries: [] }, { countries: ["US"] }, { countries: ["BR", "US"] },
    { profileCount: 0 }, { profileCount: 2 }, { sourceIncomplete: true }, { deleted: true }, { refundedOrDisputed: true }])
    assert.equal(planCustomer({ ...person, ...change }, []).action, "review");
});
test("no invented/truncated name, email, country or fiscal document", () => {
  for (const change of [{ name: "" }, { name: "x".repeat(61) }, { email: "" },
    { documents: ["00000000000"] }, { documents: ["AB123456789012"] }])
    assert.equal(planCustomer({ ...person, ...change }, []).action, "review");
  assert.equal(validBrazilDocument("529.982.247-25"), true);
  assert.equal(validBrazilDocument("11.222.333/0001-81"), true);
  assert.equal(validBrazilDocument("529.982.247-24"), false);
});
test("exact external link is idempotent, not a duplicate create", () => {
  assert.equal(planCustomer(person, [existing]).action, "already_linked");
  assert.match(integrationCode(person.id), /^[A-Z0-9]{1,60}$/);
});
test("read reconciliation accepts old references and the provider-safe code without mixing accounts", () => {
  for (const reference of [integrationCode(person.id), `ibhub:stripe:new:${person.id}`]) {
    assert.equal(matchOmieClient({ account: "new", customerId: person.id }, [
      { codigo_cliente_omie: 123, codigo_cliente_integracao: reference },
    ]).reason, "integration_reference");
  }
  assert.notEqual(omieCustomerIntegrationCode("legacy", person.id), integrationCode(person.id));
  assert.notEqual(matchOmieClient({ account: "new", customerId: person.id }, [
    { codigo_cliente_omie: 123, codigo_cliente_integracao: omieCustomerIntegrationCode("legacy", person.id) },
  ]).status, "matched");
});
test("matching e-mail or name alone never merges or duplicates an existing candidate", () => {
  assert.equal(planCustomer(person, [{ ...existing, codigo_cliente_integracao: "" }]).action, "review");
  assert.equal(planCustomer(person, [{ ...existing, codigo_cliente_integracao: "", email: "other@example.test" }]).action, "review");
});
test("exact CPF permits association but another system integration code is preserved", () => {
  const p = { ...person, documents: ["52998224725"] };
  const c = { ...existing, email: "billing@example.test", cnpj_cpf: "529.982.247-25", codigo_cliente_integracao: "" };
  assert.equal(planCustomer(p, [c]).action, "associate");
  assert.equal(planCustomer(p, [{ ...c, codigo_cliente_integracao: "other-system" }]).reason, "existing_integration_code_preserved");
});
test("company document needs explicit business-name source; conflicting documents are held", () => {
  assert.equal(planCustomer({ ...person, documents: ["11222333000181"] }, []).reason, "company_name_requires_review");
  assert.equal(planCustomer({ ...person, documents: ["11222333000181"], businessNameVerifiedSource: true }, []).action, "create");
  assert.equal(planCustomer({ ...person, documents: ["52998224725", "11222333000181"] }, []).reason, "conflicting_fiscal_identity");
});
test("multiple Stripe customers sharing an identity never silently collapse", () => {
  assert.equal(planCustomer(person, [], [person, { ...person, id: "cus_other" }]).reason, "multiple_stripe_customers_same_identity");
});
test("gateway only writes customers and projects provider responses", async () => {
  const calls = [];
  const gateway = createCustomerGateway({ key: "fixture", secret: "fixture", fetchImpl: async (url, init) => {
    const r = JSON.parse(init.body); calls.push({ url, call: r.call, param: r.param[0] });
    return { ok: true, json: async () => ({ ...existing, codigo_status: "0", secret_extra: "never-return" }) };
  } });
  await gateway.create(planCustomer(person, []));
  const row = await gateway.get(integrationCode(person.id));
  assert.deepEqual(calls.map(c => c.call), ["IncluirCliente", "ConsultarCliente"]);
  assert.equal(calls.every(c => c.url.endsWith("/geral/clientes/")), true);
  assert.equal(row.secret_extra, undefined);
  await assert.rejects(() => gateway.create({ ...planCustomer(person, []), payload: { forbidden: true } }));
});
test("association request changes only the integration code, not existing customer fields", async () => {
  let sent;
  const gateway = createCustomerGateway({ key: "fixture", secret: "fixture", fetchImpl: async (_, init) => {
    sent = JSON.parse(init.body); return { ok: true, json: async () => ({ codigo_status: "0" }) };
  } });
  await gateway.associate({ action: "associate", customerId: person.id, omieId: 123 });
  assert.equal(sent.call, "AssociarCodIntCliente");
  assert.deepEqual(Object.keys(sent.param[0]).sort(), ["codigo_cliente_integracao", "codigo_cliente_omie"]);
});
test("ambiguous write is recovered by consultation, never by repeating the write", async () => {
  let writes = 0;
  const result = await executeCustomerAction(planCustomer(person, []), {
    create: async () => { writes++; throw Error("sensitive-provider-body"); }, get: async () => existing,
  });
  assert.equal(writes, 1); assert.equal(result.status, "verified"); assert.equal(result.recoveredAfterUncertainResponse, true);
});
test("failed consultation or mismatched identity never counts as a confirmed registration", async () => {
  const a = planCustomer(person, []);
  assert.equal((await executeCustomerAction(a, { create: async () => {}, get: async () => { throw Error("private"); } })).status, "outcome_unknown");
  assert.equal((await executeCustomerAction(a, { create: async () => {}, get: async () => ({ ...existing, email: "wrong@example.test" }) })).status, "verification_failed");
});
test("faults inside HTTP 200 remain sanitized failures", async () => {
  const gateway = createCustomerGateway({ key: "fixture", secret: "fixture", fetchImpl: async () =>
    ({ ok: true, json: async () => ({ faultcode: "private", faultstring: "private customer data" }) }) });
  await assert.rejects(() => gateway.get(integrationCode(person.id)), e => e.message === "provider_operation_not_confirmed");
});
test("material changes invalidate the reviewed plan fingerprint", () => {
  assert.notEqual(fingerprint(planCustomer(person, [])), fingerprint(planCustomer({ ...person, name: "Outro Nome" }, [])));
});
test("cached listings respect the Omie redundancy window and a forced read waits", async () => {
  let time = 100, calls = 0;
  const waits = [];
  const cache = createListSnapshotCache(async () => { calls++; return []; }, {
    now: () => time, sleep: async ms => { waits.push(ms); time += ms; },
  });
  await cache.read("clients"); await cache.read("clients");
  assert.equal(calls, 1);
  await cache.read("clients", true);
  assert.deepEqual(waits, [65000]); assert.equal(calls, 2);
});
test("confirmed writes are merged so later customers cannot duplicate them inside the cache window", async () => {
  const cache = createListSnapshotCache(async () => []);
  await cache.read("clients");
  cache.mergeClient(existing); cache.mergeClient(existing);
  const rows = await cache.read("clients");
  assert.equal(rows.length, 1); assert.equal(planCustomer(person, rows).action, "already_linked");
});
