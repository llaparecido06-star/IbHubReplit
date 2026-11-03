// Operator-only, reviewed exterior customers. Never a financial import.
import { omieCustomerIntegrationCode } from "./omieReadOnly.mjs";
const integrationCode = id => omieCustomerIntegrationCode("new", id);
const text = v => String(v ?? "").trim();
const norm = v => text(v).normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ");
const fiscal = v => text(v).toUpperCase(); // Preserve letters and meaningful punctuation.
const mail = v => text(v).toLowerCase();
export const foreignFields = ["estado", "exterior", "codigo_pais", "nif", "documento_exterior"];
export function countryOf(target) {
  const values = [...new Set((target.countries ?? []).filter(Boolean).map(v => String(v).toUpperCase()))];
  return values.length === 1 ? values[0] : null;
}
export async function readOmieCountries({ fetchImpl = globalThis.fetch } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
  const response = await fetchImpl("https://app.omie.com.br/api/v1/geral/paises/", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ call: "ListarPaises", app_key: process.env.OMIE_APP_KEY,
      app_secret: process.env.OMIE_APP_SECRET,
      param: [{ filtrar_por_codigo: "", filtrar_por_descricao: "" }] }),
  });
  const body = await response.json();
  if (body.faultcode === "SOAP-ENV:Client-6" && attempt === 0) {
    await new Promise(resolve => setTimeout(resolve, 65000));
    continue;
  }
  if (!response.ok || body.faultcode || !Array.isArray(body.lista_paises))
    throw Error("country_catalog_unavailable");
  return body.lista_paises.map(r => ({ iso: r.cCodigoISO, code: r.cCodigo, description: r.cDescricao }));
  }
}
export function foreignPayloadValid(p) {
  return p?.exterior === "S" && p.estado === "EX" && /^\d{1,4}$/.test(p.codigo_pais ?? "") &&
    typeof p.nif === "string" && p.nif.length > 0 && p.nif.length <= 100 &&
    !/[\u0000-\u001f]/.test(p.nif) && !p.cnpj_cpf &&
    p.bloquear_faturamento === "S" && p.recomendacoes?.gerar_boletos === "N";
}
export function planForeignCustomer(target, clients, peers, countries) {
  const review = reason => ({ customerId: target.id, action: "review", reason });
  if (!/^cus_[a-zA-Z0-9]+$/.test(target.id ?? "") || target.profileCount !== 1 || !target.profileId)
    return review("profile_link_not_unique");
  if (target.sourceIncomplete || target.deleted || target.refundedOrDisputed)
    return review("customer_source_requires_review");
  const country = countryOf(target);
  const requiredType = { IT: "eu_vat", CL: "cl_tin" }[country];
  if (!requiredType) return review("foreign_country_not_reviewed");
  const catalog = countries.filter(c => c.iso === country);
  if (catalog.length !== 1 || !/^\d{1,4}$/.test(catalog[0].code))
    return review("country_catalog_requires_review");
  const docs = (target.taxDocuments ?? []).filter(d => d.value);
  if (!docs.length || docs.some(d => d.type !== requiredType) ||
    new Set(docs.map(d => fiscal(d.value))).size !== 1)
    return review("foreign_fiscal_identity_requires_review");
  const nif = text(docs[0].value);
  // Format checks are NOT independent tax-authority validation.
  if ((country === "IT" && !/^IT\d{11}$/.test(nif)) ||
    (country === "CL" && !/^[\d.]+-[\dKk]$/.test(nif)))
    return review("foreign_document_format_requires_review");
  const name = text(target.name), email = mail(target.email);
  if (!name || name.length > 60 || /[\u0000-\u001f]/.test(name) ||
    !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) || email.length > 200)
    return review("foreign_name_or_email_requires_review");
  if (peers.some(p => p.id !== target.id && (mail(p.email) === email || norm(p.name) === norm(name) ||
    (countryOf(p) === country && (p.taxDocuments ?? []).some(d => fiscal(d.value) === fiscal(nif))))))
    return review("multiple_stripe_customers_same_identity");
  const payload = {
    codigo_cliente_integracao: integrationCode(target.id), razao_social: name, nome_fantasia: name, email,
    estado: "EX", exterior: "S", codigo_pais: catalog[0].code, nif,
    bloquear_faturamento: "S", recomendacoes: { gerar_boletos: "N" },
    observacao: `Origem ibhub / Stripe (conta nova). Cliente Stripe: ${target.id}. Perfil ibhub: ${target.profileId}. `
      + "Cadastro estrangeiro revisado. Documento fiscal conforme origem, sem validação fiscal independente. "
      + "Somente cadastro e vínculo autorizados; sem lançamentos, notas ou cobranças.",
    tags: [{ tag: "Cliente" }, { tag: "ibhub" }, { tag: "Exterior" }],
  };
  if (!foreignPayloadValid(payload)) return review("foreign_payload_requires_review");
  const linked = clients.filter(c => c.codigo_cliente_integracao === payload.codigo_cliente_integracao);
  if (linked.length > 1) return review("multiple_integration_references");
  const candidates = clients.filter(c => !linked.includes(c) && (
    mail(c.email) === email || norm(c.razao_social) === norm(name) || norm(c.nome_fantasia) === norm(name) ||
    [c.nif, c.documento_exterior, c.cnpj_cpf].some(d => d && fiscal(d) === fiscal(nif))));
  if (candidates.length) return review("existing_foreign_candidate_requires_review");
  if (linked.length) {
    // ListarClientes may omit detailed billing fields. This is only reference
    // resolution; the executor MUST ConsultarCliente and verify the full row.
    const provisional = { ...payload, ...linked[0] };
    if (!verifyForeignCustomer({ customerId: target.id, payload }, provisional))
      return review("foreign_existing_link_requires_review");
    return { customerId: target.id, action: "already_linked", omieId: linked[0].codigo_cliente_omie };
  }
  return { customerId: target.id, action: "create", payload };
}
export function verifyForeignCustomer(action, r) {
  const p = action.payload;
  return foreignPayloadValid(p) && Number.isSafeInteger(r?.codigo_cliente_omie) && r.codigo_cliente_omie > 0 &&
    r.codigo_cliente_integracao === integrationCode(action.customerId) && r.inativo !== "S" &&
    norm(r.razao_social) === norm(p.razao_social) && mail(r.email) === mail(p.email) &&
    r.estado === "EX" && r.exterior === "S" && r.codigo_pais === p.codigo_pais &&
    fiscal(r.nif) === fiscal(p.nif) && !r.cnpj_cpf &&
    r.bloquear_faturamento === "S" && r.recomendacoes?.gerar_boletos === "N";
}
