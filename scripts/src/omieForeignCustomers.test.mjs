import test from "node:test";
import assert from "node:assert/strict";
import { planForeignCustomer, verifyForeignCustomer, readOmieCountries } from "./omieForeignCustomers.mjs";
import { createCustomerGateway, executeCustomerAction } from "./omieCustomerLinks.mjs";
const countries = [{ iso: "IT", code: "1234" }, { iso: "CL", code: "5678" }];
const person = { id: "cus_foreignfixture", profileId: "fixture", profileCount: 1,
  name: "Empresa de teste", email: "fixture@example.test", countries: ["IT", "IT"],
  documents: ["IT12345678901"], taxDocuments: [{ type: "eu_vat", value: "IT12345678901" }] };
const plan = (t = person, clients = [], peers = [t], catalog = countries) => planForeignCustomer(t, clients, peers, catalog);
const row = a => ({ ...a.payload, codigo_cliente_omie: 123, inativo: "N" });
test("Italy VAT and Chile identifier are preserved in NIF, never converted into CPF", () => {
  for (const t of [person, { ...person, countries: ["CL"], taxDocuments: [{ type: "cl_tin", value: "12.345.678-5" }] }]) {
    const a = plan(t); assert.equal(a.action, "create");
    assert.equal(a.payload.nif, t.taxDocuments[0].value);
    assert.equal(a.payload.cnpj_cpf, undefined);
    assert.equal(a.payload.estado, "EX"); assert.equal(a.payload.exterior, "S");
    assert.equal(a.payload.bloquear_faturamento, "S");
    assert.equal(a.payload.recomendacoes.gerar_boletos, "N");
    assert.equal(verifyForeignCustomer(a, row(a)), true);
  }
});
test("unknown/conflicting countries, documents, profiles and unsupported types stop inclusion", () => {
  for (const change of [{ countries: [] }, { countries: ["IT", "BR"] }, { countries: ["US"] },
    { profileCount: 2 }, { sourceIncomplete: true }, { refundedOrDisputed: true },
    { taxDocuments: [] }, { taxDocuments: [{ type: "br_cnpj", value: "123" }] },
    { taxDocuments: [...person.taxDocuments, { type: "eu_vat", value: "IT98765432109" }] }])
    assert.equal(plan({ ...person, ...change }).action, "review");
  assert.equal(plan(person, [], [person], []).action, "review");
  assert.equal(plan(person, [], [person], [...countries, countries[0]]).action, "review");
});
test("repeat inclusion resolves exact reference; name/email/NIF candidates are never merged", () => {
  const a = plan(); const existing = row(a);
  assert.equal(plan(person, [existing]).action, "already_linked");
  const summary = { ...existing };
  delete summary.bloquear_faturamento; delete summary.recomendacoes;
  assert.equal(plan(person, [summary]).action, "already_linked");
  assert.equal(verifyForeignCustomer(a, summary), false, "reference resolution never replaces detailed verification");
  for (const r of [
    { email: person.email }, { razao_social: person.name },
    { nif: person.taxDocuments[0].value }, { documento_exterior: person.taxDocuments[0].value },
  ]) assert.equal(plan(person, [r]).action, "review");
  assert.equal(plan(person, [{ ...existing, nif: "IT98765432109" }]).action, "review");
  assert.equal(plan(person, [], [person, { ...person, id: "cus_other" }]).action, "review");
});
test("readback must prove country, exterior state, full NIF and billing safeguards", () => {
  const a = plan(), existing = row(a);
  for (const change of [{ nif: "12345678901" }, { estado: "SP" }, { exterior: "N" },
    { codigo_pais: "0000" }, { bloquear_faturamento: "N" }, { cnpj_cpf: "123" },
    { recomendacoes: { gerar_boletos: "S" } }])
    assert.equal(verifyForeignCustomer(a, { ...existing, ...change }), false);
});
test("customer gateway keeps the exterior response and rejects inconsistent foreign payloads", async () => {
  const a = plan(); const requests = [];
  const gateway = createCustomerGateway({ key: "fixture", secret: "fixture", fetchImpl: async (url, init) => {
    const r = JSON.parse(init.body); requests.push(r.call);
    assert.ok(url.endsWith("/geral/clientes/"));
    return { ok: true, json: async () => ({ ...row(a), codigo_status: "0", extra: "drop" }) };
  } });
  const outcome = await executeCustomerAction(a, gateway);
  assert.equal(outcome.status, "verified");
  assert.deepEqual(requests, ["IncluirCliente", "ConsultarCliente"]);
  assert.equal(outcome.record.extra, undefined);
  await assert.rejects(() => gateway.create({ ...a, payload: { ...a.payload, estado: "SP" } }));
});
test("uncertain write is reconciled, not retried; rejection cannot count as success", async () => {
  const a = plan(); let writes = 0;
  const gateway = { create: async () => { writes++; throw Error("private fault"); }, get: async () => row(a) };
  assert.equal((await executeCustomerAction(a, gateway)).status, "verified"); assert.equal(writes, 1);
  gateway.get = async () => { throw Error("not available"); };
  assert.equal((await executeCustomerAction(a, gateway)).status, "outcome_unknown");
  assert.equal(writes, 2);
});
test("country lookup uses only the documented list method and projects the response", async () => {
  const rows = await readOmieCountries({ fetchImpl: async (url, init) => {
    assert.ok(url.endsWith("/geral/paises/")); assert.equal(JSON.parse(init.body).call, "ListarPaises");
    assert.deepEqual(JSON.parse(init.body).param, [{ filtrar_por_codigo: "", filtrar_por_descricao: "" }]);
    return { ok: true, json: async () => ({ lista_paises: [{ cCodigoISO: "IT", cCodigo: "1234", cDescricao: "ITÁLIA", other: "drop" }] }) };
  } });
  assert.deepEqual(rows, [{ iso: "IT", code: "1234", description: "ITÁLIA" }]);
});
