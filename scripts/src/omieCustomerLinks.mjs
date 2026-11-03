// Explicit, one-off customer registration only. Never imported by the API worker.
import { createHash } from "node:crypto";
import { matchOmieClient, normalizeDocument, omieCustomerIntegrationCode } from "./omieReadOnly.mjs";
import { foreignFields, foreignPayloadValid, verifyForeignCustomer } from "./omieForeignCustomers.mjs";

export const integrationCode = id => omieCustomerIntegrationCode("new", id);
const norm = s => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").trim().toUpperCase().replace(/\s+/g, " ");
const emailOf = s => String(s ?? "").trim().toLowerCase();
const safeId = n => Number.isSafeInteger(n) && n > 0;
export class CustomerLinkError extends Error {
  constructor(code, hints = []) { super(code); this.code = code; this.hints = hints; }
}
export function validBrazilDocument(raw) {
  if (typeof raw !== "string" || !/^[\d./\s-]+$/.test(raw)) return false;
  const doc = raw.replace(/[./\s-]/g, "");
  if (![11, 14].includes(doc.length) || /^(\d)\1+$/.test(doc)) return false;
  const initial = doc.length - 2;
  for (let size = initial; size < doc.length; size++) {
    const sum = [...doc.slice(0, size)].reduce((n, digit, i) =>
      n + Number(digit) * (doc.length === 11 ? size + 1 - i : (size - 1 - i) % 8 + 2), 0);
    const expected = sum % 11 < 2 ? 0 : 11 - sum % 11;
    if (Number(doc[size]) !== expected) return false;
  }
  return true;
}

export function planCustomer(target, clients, peers = [target]) {
  const review = reason => ({ customerId: target.id, action: "review", reason });
  if (!/^cus_[a-zA-Z0-9]+$/.test(target.id ?? "") || target.profileCount !== 1 || !target.profileId)
    return review("profile_link_not_unique");
  if (target.sourceIncomplete || target.deleted) return review("customer_source_incomplete");
  if (target.refundedOrDisputed) return review("refund_or_dispute");
  const countries = [...new Set((target.countries ?? []).filter(Boolean).map(c => c.toUpperCase()))];
  if (countries.length !== 1 || countries[0] !== "BR") return review("country_requires_review");
  const rawDocs = (target.documents ?? []).filter(v => v != null && v !== "");
  if (rawDocs.some(d => !validBrazilDocument(d))) return review("document_invalid_or_unsupported");
  const docs = [...new Set(rawDocs.map(normalizeDocument))];
  if (docs.length > 1) return review("conflicting_fiscal_identity");
  const name = (target.name ?? "").trim(), email = emailOf(target.email);
  if (!name || name.length > 60 || /[\u0000-\u001f]/.test(name)) return review("name_requires_review");
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) || email.length > 200)
    return review("email_requires_review");
  if (docs[0]?.length === 14 && !target.businessNameVerifiedSource)
    return review("company_name_requires_review");
  const overlaps = peers.some(p => p.id !== target.id && (
    emailOf(p.email) === email || norm(p.name) === norm(name) ||
    (docs.length && (p.documents ?? []).some(d => normalizeDocument(d) === docs[0]))));
  if (overlaps) return review("multiple_stripe_customers_same_identity");
  const match = matchOmieClient({ account: "new", customerId: target.id, documents: docs, email }, clients);
  if (match.status === "review") return review(match.reason);
  const payload = {
    codigo_cliente_integracao: integrationCode(target.id),
    razao_social: name, nome_fantasia: name, email,
    ...(docs.length ? { cnpj_cpf: docs[0] } : {}),
    bloquear_faturamento: "S",
    recomendacoes: { gerar_boletos: "N" },
    observacao: `Origem ibhub / Stripe (conta nova). Cliente Stripe: ${target.id}. Perfil ibhub: ${target.profileId}. `
      + (docs.length ? "Documento fornecido no cadastro de origem; sem emissão fiscal. " : "PENDÊNCIA FISCAL: CPF/CNPJ não informado. ")
      + "Somente cadastro e vínculo autorizados; sem lançamentos, notas ou cobranças.",
    tags: [{ tag: "Cliente" }, { tag: "ibhub" }, ...(!docs.length ? [{ tag: "Pendência fiscal" }] : [])],
  };
  if (match.status === "matched") {
    const existing = clients.find(c => c.codigo_cliente_omie === match.ids[0]);
    if (!existing || !safeId(existing.codigo_cliente_omie) || existing.inativo === "S")
      return review("existing_customer_requires_review");
    if (match.reason === "integration_reference")
      return { customerId: target.id, action: "already_linked", omieId: existing.codigo_cliente_omie };
    if (existing.codigo_cliente_integracao?.trim()) return review("existing_integration_code_preserved");
    return { customerId: target.id, action: "associate", omieId: existing.codigo_cliente_omie, payload };
  }
  if (clients.some(c => norm(c.razao_social) === norm(name) || norm(c.nome_fantasia) === norm(name)))
    return review("existing_name_candidate_requires_review");
  return { customerId: target.id, action: "create", payload };
}
export const fingerprint = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Omie blocks identical list calls inside 60s (including HTTP 500/Client-6).
// Keep a short-lived snapshot and merge confirmed writes; force a final fresh
// read only AFTER the provider's window, not by changing pagination to evade it.
export function createListSnapshotCache(reader, { now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), windowMs = 65000 } = {}) {
  const snapshots = new Map();
  return {
    async read(resource, force = false) {
      const existing = snapshots.get(resource);
      if (existing && now() - existing.at < windowMs) {
        if (!force) return existing.rows;
        await sleep(windowMs - (now() - existing.at));
      }
      const rows = await reader(resource);
      snapshots.set(resource, { rows, at: now() });
      return rows;
    },
    mergeClient(record) {
      const cached = snapshots.get("clients");
      if (!cached || !safeId(record.codigo_cliente_omie)) return;
      const i = cached.rows.findIndex(r => r.codigo_cliente_omie === record.codigo_cliente_omie);
      if (i < 0) cached.rows.push(record); else cached.rows[i] = record;
    },
  };
}

// The only permitted write methods are customer creation and integration-code association.
// No upsert, deletion, financial endpoints, message dispatch, or generic method passthrough.
export function createCustomerGateway({
  key = process.env.OMIE_APP_KEY, secret = process.env.OMIE_APP_SECRET,
  fetchImpl = globalThis.fetch,
} = {}) {
  async function call(method, param) {
    if (!key || !secret) throw new CustomerLinkError("credentials_missing");
    let response, body;
    try {
      response = await fetchImpl("https://app.omie.com.br/api/v1/geral/clientes/", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call: method, app_key: key, app_secret: secret, param: [param] }),
      });
      body = await response.json();
    } catch { throw new CustomerLinkError("provider_outcome_unknown"); }
    if (!response.ok || !body || body.faultcode || body.faultstring ||
      (body.codigo_status != null && body.codigo_status !== "0")) {
      const message = String(body?.faultstring ?? body?.descricao_status ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
      // Only finite diagnostic categories, never provider text or personal values.
      const hints = Object.entries({ document: /cnpj|cpf|documento/, email: /email|e-mail/,
        name: /nome|razao/, integration: /integra/, invalid: /inval|caracter/, required: /obrig|informad/,
        duplicate: /duplic|ja existe|ja cadastr/, redundant: /redundan|consumo/, inactive: /inativ/,
        billing: /fatur|boleto/, missing: /nao encontr|nao exist/, tag: /tag/ })
        .filter(([, expression]) => expression.test(message)).map(([key]) => key);
      throw new CustomerLinkError("provider_operation_not_confirmed", hints);
    }
    return body;
  }
  return {
    async get(code) {
      if (!/^IBHUBNEW[A-F0-9]{40}$/.test(code)) throw new CustomerLinkError("integration_code_invalid");
      const r = await call("ConsultarCliente", { codigo_cliente_integracao: code });
      // Drop all unrelated response fields before returning to callers.
      return Object.fromEntries(["codigo_cliente_omie", "codigo_cliente_integracao", "razao_social",
        "nome_fantasia", "email", "cnpj_cpf", "bloquear_faturamento", "inativo", "recomendacoes", ...foreignFields]
        .filter(k => Object.hasOwn(r, k)).map(k => [k, r[k]]));
    },
    async create(action) {
      if (action.action !== "create" || !action.payload ||
        action.payload.codigo_cliente_integracao !== integrationCode(action.customerId) ||
        action.payload.bloquear_faturamento !== "S" || action.payload.recomendacoes?.gerar_boletos !== "N")
        throw new CustomerLinkError("customer_action_invalid");
      const keys = ["codigo_cliente_integracao", "razao_social", "nome_fantasia", "email",
        "cnpj_cpf", "bloquear_faturamento", "recomendacoes", "observacao", "tags"];
      if (foreignFields.some(k => Object.hasOwn(action.payload, k))) {
        if (!foreignPayloadValid(action.payload)) throw new CustomerLinkError("foreign_customer_action_invalid");
        keys.push(...foreignFields);
      }
      if (Object.keys(action.payload).some(k => !keys.includes(k))) throw new CustomerLinkError("customer_action_invalid");
      await call("IncluirCliente", action.payload);
    },
    async associate(action) {
      if (action.action !== "associate" || !safeId(action.omieId) ||
        !/^cus_[a-zA-Z0-9]+$/.test(action.customerId)) throw new CustomerLinkError("customer_action_invalid");
      await call("AssociarCodIntCliente", { codigo_cliente_omie: action.omieId,
        codigo_cliente_integracao: integrationCode(action.customerId) });
    },
  };
}
export function verifyCustomer(action, record) {
  if (action.payload?.exterior === "S") return verifyForeignCustomer(action, record);
  if (!safeId(record?.codigo_cliente_omie) || record.codigo_cliente_integracao !== integrationCode(action.customerId)
    || record.inativo === "S") return false;
  if (action.action === "associate") return record.codigo_cliente_omie === action.omieId &&
    normalizeDocument(record.cnpj_cpf) === normalizeDocument(action.payload.cnpj_cpf);
  return norm(record.razao_social) === norm(action.payload.razao_social) &&
    emailOf(record.email) === emailOf(action.payload.email) &&
    normalizeDocument(record.cnpj_cpf) === normalizeDocument(action.payload.cnpj_cpf) &&
    record.bloquear_faturamento === "S" && record.recomendacoes?.gerar_boletos === "N";
}

export async function executeCustomerAction(action, gateway) {
  if (!["create", "associate"].includes(action.action)) return { status: action.action };
  let uncertain = false, writeHints = [];
  try { await gateway[action.action](action); }
  catch (e) { uncertain = true; writeHints = e instanceof CustomerLinkError ? e.hints : []; }
  try {
    const record = await gateway.get(integrationCode(action.customerId));
    return verifyCustomer(action, record)
      ? { status: "verified", recoveredAfterUncertainResponse: uncertain, record }
      : { status: "verification_failed" };
  } catch (e) { return { status: "outcome_unknown", writeHints,
    readHints: e instanceof CustomerLinkError ? e.hints : [] }; }
}
