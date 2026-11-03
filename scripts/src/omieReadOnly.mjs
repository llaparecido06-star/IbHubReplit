// Omie uses POST for reads too. Never accept a caller-supplied URL or method.
const resources = Object.freeze({
  companies: ["geral/empresas/", "ListarEmpresas", "empresas_cadastro"],
  clients: ["geral/clientes/", "ListarClientes", "clientes_cadastro"],
  receivables: ["financas/contareceber/", "ListarContasReceber", "conta_receber_cadastro"],
  categories: ["geral/categorias/", "ListarCategorias", "categoria_cadastro"],
  accounts: ["geral/contacorrente/", "ListarContasCorrentes", "ListarContasCorrentes"],
});

export class OmieReadError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export function createOmieReader({
  key = process.env.OMIE_APP_KEY, secret = process.env.OMIE_APP_SECRET,
  fetchImpl = globalThis.fetch,
} = {}) {
  return async function list(resource) {
    if (!Object.hasOwn(resources, resource)) throw new OmieReadError("read_method_not_allowed");
    if (!key || !secret) throw new OmieReadError("credentials_missing");
    const [path, call, rowsKey] = resources[resource];
    const rows = [];
    let expectedCount, expectedPages;
    for (let page = 1; page <= 1000; page++) {
      let response, body;
      try {
        response = await fetchImpl(`https://app.omie.com.br/api/v1/${path}`, {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call, app_key: key, app_secret: secret,
            param: [{ pagina: page, registros_por_pagina: 50 }] }),
        });
      } catch { throw new OmieReadError("transport_unavailable"); }
      if (!response.ok) throw new OmieReadError("provider_http_error");
      try { body = await response.json(); }
      catch { throw new OmieReadError("provider_response_invalid"); }
      // Never forward faultstring: providers can echo credentials or personal data.
      if (body.faultcode || body.faultstring) throw new OmieReadError("provider_fault");
      const count = body.total_de_registros, pages = body.total_de_paginas;
      if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(pages) || pages < 0
        || body.pagina !== page || !Array.isArray(body[rowsKey])
        || (count > 0 && pages < 1)) throw new OmieReadError("pagination_invalid");
      expectedCount ??= count; expectedPages ??= pages;
      if (count !== expectedCount || pages !== expectedPages) throw new OmieReadError("source_changed_during_read");
      rows.push(...body[rowsKey]);
      if (rows.length > count) throw new OmieReadError("pagination_invalid");
      if (page >= Math.max(1, pages)) {
        if (rows.length !== count) throw new OmieReadError("pagination_incomplete");
        return rows;
      }
      if (body[rowsKey].length === 0) throw new OmieReadError("pagination_incomplete");
    }
    throw new OmieReadError("pagination_limit");
  };
}

export const normalizeDocument = value => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const email = value => String(value ?? "").trim().toLowerCase();
const uniqueDocs = values => [...new Set((values ?? []).map(normalizeDocument).filter(Boolean))];
const rowDoc = row => normalizeDocument(row.cnpj_cpf);

export function matchOmieClient({ account, customerId, documents = [], email: customerEmail }, clients) {
  const docs = uniqueDocs(documents);
  if (docs.length > 1) return { status: "review", reason: "multiple_fiscal_identities", ids: [] };
  const integration = `ibhub:stripe:${account}:${customerId}`;
  const external = clients.filter(c => c.codigo_cliente_integracao === integration);
  const byDocument = docs.length ? clients.filter(c => rowDoc(c) === docs[0]) : [];
  if (external.length > 1 || byDocument.length > 1)
    return { status: "review", reason: "duplicate_customer_identity", ids: [] };
  if (external.length && docs.length && rowDoc(external[0]) && rowDoc(external[0]) !== docs[0])
    return { status: "review", reason: "conflicting_fiscal_identity", ids: [] };
  if (external.length && byDocument.length && external[0].codigo_cliente_omie !== byDocument[0].codigo_cliente_omie)
    return { status: "review", reason: "conflicting_customer_links", ids: [] };
  const selected = external[0] ?? byDocument[0];
  if (selected) return { status: "matched", reason: external.length ? "integration_reference" : "fiscal_document",
    ids: [selected.codigo_cliente_omie] };
  const byEmail = customerEmail ? clients.filter(c => email(c.email) === email(customerEmail)) : [];
  if (byEmail.some(c => docs.length && rowDoc(c) && rowDoc(c) !== docs[0]))
    return { status: "review", reason: "email_fiscal_conflict", ids: [] };
  if (byEmail.length) return { status: "review", reason: "email_only_not_proof",
    ids: byEmail.map(c => c.codigo_cliente_omie) };
  return { status: "unmatched", reason: docs.length ? "customer_not_linked" : "fiscal_document_missing", ids: [] };
}

export function matchOmiePayment(payment, clientMatch, receivables) {
  // Cross-company history is never eligible for an automatic proposal.
  if (payment.account !== "new") return { status: "excluded", reason: "other_merchant" };
  if (payment.refunded || payment.disputed) return { status: "review", reason: "refund_or_dispute" };
  const refs = new Set([`ibhub:stripe:new:${payment.id}`, payment.id, payment.paymentIntent, ...(payment.invoiceIds ?? [])].filter(Boolean));
  const exact = receivables.filter(r => refs.has(r.codigo_lancamento_integracao) || refs.has(r.numero_documento));
  if (exact.length > 1) return { status: "review", reason: "multiple_financial_references" };
  if (exact.length) {
    const row = exact[0];
    const amountMatches = typeof row.valor_documento === "number"
      && Math.round(row.valor_documento * 100) === payment.amountCents;
    if (payment.currency !== "brl" || !amountMatches || row.status_titulo === "CANCELADO"
      || clientMatch.status !== "matched" || !clientMatch.ids.includes(row.codigo_cliente_fornecedor))
      return { status: "review", reason: "financial_reference_needs_review" };
    // Matching a receivable does NOT prove a receipt/baixa or bank settlement.
    return { status: "existing", reason: "financial_reference_matches", receiptVerified: false };
  }
  const candidates = payment.currency === "brl" ? receivables.filter(r =>
    clientMatch.ids.includes(r.codigo_cliente_fornecedor) && typeof r.valor_documento === "number"
    && Math.round(r.valor_documento * 100) === payment.amountCents && r.status_titulo !== "CANCELADO") : [];
  return { status: "review", reason: candidates.length ? "possible_manual_entry"
    : clientMatch.status === "matched" ? "no_verified_financial_link" : "customer_mapping_required",
  candidates: candidates.length };
}
