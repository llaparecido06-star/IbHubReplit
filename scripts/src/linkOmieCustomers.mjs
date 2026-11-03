// Operator-only batch explicitly authorized in chat. Default: dry run.
// No public report, raw provider logging, automatic sync, or financial writes.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { createOmieReader, OmieReadError } from "./omieReadOnly.mjs";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";
import { createCustomerGateway, planCustomer, fingerprint, executeCustomerAction, CustomerLinkError,
  createListSnapshotCache, verifyCustomer, integrationCode } from "./omieCustomerLinks.mjs";
import { foreignFields, countryOf, planForeignCustomer, readOmieCountries } from "./omieForeignCustomers.mjs";
const Stripe = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("stripe");
const CUTOFF = "2026-11-03T15:16:52.000Z", MAX_CUSTOMERS = 10;
const foreignMode = process.argv.includes("--foreign-reviewed");
const foreignDetails = new Map();
let lastReadHttpStatus, readRetrySeconds, lastReadFault;
const rawRead = createOmieReader({ fetchImpl: async (...args) => {
  const response = await fetch(...args);
  lastReadHttpStatus = response.status;
  const retry = Number(response.headers.get("retry-after"));
  readRetrySeconds = Number.isFinite(retry) && retry > 0 ? retry : null;
  const body = await response.clone().json().catch(() => null);
  // Enrich only the operator's RAM snapshot; never return extra fields in the API.
  if (foreignMode && Array.isArray(body?.clientes_cadastro)) {
    for (const r of body.clientes_cadastro)
      foreignDetails.set(r.codigo_cliente_omie, Object.fromEntries(foreignFields.filter(k => Object.hasOwn(r, k)).map(k => [k, r[k]])));
  }
  lastReadFault = body?.faultcode ? "business_fault" : null;
  if (body?.faultcode === "SOAP-ENV:Client-6") {
    lastReadFault = "redundant_request";
    readRetrySeconds = Math.max(65, readRetrySeconds ?? 0);
  }
  return response;
} });
async function readProvider(resource) {
  // Retry ONLY pure list operations, bounded, respecting the provider's delay.
  // Customer writes below are NEVER automatically retried.
  for (let attempt = 0; ; attempt++) {
    lastReadHttpStatus = null; readRetrySeconds = null; lastReadFault = null;
    try { return await rawRead(resource); }
    catch (e) {
      const retryable = e instanceof OmieReadError && (lastReadFault === "redundant_request" ||
        e.code === "transport_unavailable" || (!lastReadFault &&
        e.code === "provider_http_error" && [408, 429, 500, 502, 503, 504].includes(lastReadHttpStatus)));
      if (!retryable || attempt >= 1 || readRetrySeconds > 65) throw e;
      await new Promise(resolve => setTimeout(resolve, Math.max(2000 * (attempt + 1), (readRetrySeconds ?? 0) * 1000)));
    }
  }
}
const snapshots = createListSnapshotCache(readProvider);
const read = async (resource, force = false) => {
  const rows = await snapshots.read(resource, force);
  return foreignMode && resource === "clients"
    ? rows.map(r => ({ ...r, ...foreignDetails.get(r.codigo_cliente_omie) })) : rows;
};
const gateway = createCustomerGateway();
const stripe = new Stripe(process.env.STRIPE_NEW_SECRET_KEY, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0 });
const idOf = v => typeof v === "string" ? v : v?.id;
const norm = s => String(s ?? "").trim().toUpperCase();
const increment = (obj, k) => { obj[k] = (obj[k] ?? 0) + 1; };
const report = { cutoff: CUTOFF, automaticSyncEnabled: false, financialWrites: false,
  mode: process.argv.includes("--verify-links-only") ? "verify_customer_links"
    : process.argv.includes("--execute-confirmed-clients") ? "execute_customer_links" : "dry_run",
  confirmedCreates: 0, confirmedAssociations: 0, alreadyLinked: 0, review: {}, failures: {}, complete: false };
let db, phase = "source_review";
async function collect(iterable) {
  const rows = [];
  for await (const r of iterable) { if (rows.length >= 10000) throw new CustomerLinkError("source_limit"); rows.push(r); }
  return rows;
}
try {
  const source = await readFile(new URL("../../artifacts/api-server/src/lib/stripeAccounts.ts", import.meta.url), "utf8");
  const expectedAccount = source.match(/NEW_STRIPE_ACCOUNT_ID = "([^"]+)"/)?.[1];
  const identity = await stripe.accounts.retrieve(null), companies = await read("companies");
  if (!expectedAccount || identity.id !== expectedAccount || companies.length !== 1 || companies[0].inativa === "S" ||
    norm(identity.company?.name ?? identity.business_profile?.name) !== norm(companies[0].razao_social))
    throw new CustomerLinkError("merchant_company_requires_review");
  const charges = (await collect(stripe.charges.list({ limit: 100, created: { lte: Date.parse(CUTOFF) / 1000 } })))
    .filter(c => c.paid && c.captured && c.status === "succeeded" && c.amount > 0);
  const ids = [...new Set(charges.map(c => idOf(c.customer)).filter(Boolean))].sort();
  if (!ids.length || ids.length > MAX_CUSTOMERS) throw new CustomerLinkError("authorized_batch_changed");
  const invoices = await collect(stripe.invoices.list({ status: "paid", limit: 100,
    created: { lte: Date.parse(CUTOFF) / 1000 }, expand: ["data.payments"] }));
  const sessions = await collect(stripe.checkout.sessions.list({ status: "complete", limit: 100,
    created: { lte: Date.parse(CUTOFF) / 1000 } }));
  db = await openExternalSupabase("ibhub-omie-authorized-customer-links");
  await db.query("begin isolation level repeatable read read only");
  const profileRows = (await db.query("select id, stripe_new_customer_id from public.profiles where stripe_new_customer_id = any($1::text[])", [ids])).rows;
  await db.query("rollback"); await db.end(); db = null;
  async function targetFor(id) {
    const c = await stripe.customers.retrieve(id, { expand: ["tax_ids"] });
    const customerCharges = charges.filter(ch => idOf(ch.customer) === id);
    const profile = profileRows.filter(p => p.stripe_new_customer_id === id);
    const customerInvoices = invoices.filter(i => customerCharges.some(ch => i.payments?.data.some(p =>
      idOf(p.payment.charge) === ch.id || (idOf(ch.payment_intent) && idOf(p.payment.payment_intent) === idOf(ch.payment_intent)))));
    const customerSessions = sessions.filter(s => customerCharges.some(ch =>
      idOf(s.payment_intent) && idOf(s.payment_intent) === idOf(ch.payment_intent)) ||
      customerInvoices.some(i => idOf(s.invoice) === i.id));
    const historicalNames = [...new Set(customerInvoices.map(i => i.customer_name).filter(Boolean))];
    return {
      id, profileId: profile[0]?.id, profileCount: profile.length, deleted: Boolean(c.deleted),
      sourceIncomplete: Boolean(c.tax_ids?.has_more) || customerInvoices.some(i => i.payments?.has_more),
      refundedOrDisputed: customerCharges.some(ch => ch.amount_refunded > 0 || ch.disputed),
      name: c.business_name || c.individual_name || c.name || (historicalNames.length === 1 ? historicalNames[0] : ""),
      businessNameVerifiedSource: Boolean(c.business_name),
      email: c.email,
      countries: [c.address?.country, ...customerCharges.map(ch => ch.billing_details?.address?.country),
        ...customerInvoices.map(i => i.customer_address?.country),
        ...customerSessions.map(s => s.customer_details?.address?.country)],
      documents: [...(c.tax_ids?.data ?? []), ...customerInvoices.flatMap(i => i.customer_tax_ids ?? []),
        ...customerSessions.flatMap(s => s.customer_details?.tax_ids ?? [])].map(t => t.value),
      taxDocuments: [...(c.tax_ids?.data ?? []), ...customerInvoices.flatMap(i => i.customer_tax_ids ?? []),
        ...customerSessions.flatMap(s => s.customer_details?.tax_ids ?? [])].map(t => ({ type: t.type, value: t.value })),
    };
  }
  const targets = [];
  for (const id of ids) targets.push(await targetFor(id));
  const clientsBefore = await read("clients"), receivablesBefore = await read("receivables");
  const countryCatalog = foreignMode ? await readOmieCountries() : [];
  const planner = (t, clients, peers) => foreignMode
    ? planForeignCustomer(t, clients, peers, countryCatalog) : planCustomer(t, clients, peers);
  const selected = foreignMode ? targets.filter(t => countryOf(t) !== "BR") : targets;
  if (foreignMode && (selected.length !== 2 || selected.some(t => !["IT", "CL"].includes(countryOf(t)))))
    throw new CustomerLinkError("authorized_foreign_batch_changed");
  const actions = selected.map(t => planner(t, clientsBefore, targets));
  const digest = fingerprint({ account: identity.id, company: companies[0].cnpj, cutoff: CUTOFF, actions });
  report.customersReviewed = ids.length; report.planHash = digest;
  report.foreignMode = foreignMode;
  report.clientsBefore = clientsBefore.length; report.receivablesBefore = receivablesBefore.length;
  report.proposed = actions.reduce((a, r) => { increment(a, r.action); return a; }, {});
  report.pendingFiscalCreations = actions.filter(a => a.action === "create" && !a.payload.cnpj_cpf && a.payload.exterior !== "S").length;
  report.omieMissingDocumentPolicyConfirmed = process.argv.includes("--confirm-omie-allows-missing-document");
  for (const a of actions.filter(a => a.action === "review")) increment(report.review, a.reason);
  if (report.mode !== "dry_run") {
    const confirmedLinks = new Map();
    const confirmed = process.argv.find(a => a.startsWith("--plan-hash="))?.slice("--plan-hash=".length);
    if (report.mode === "execute_customer_links" && confirmed !== digest) throw new CustomerLinkError("reviewed_plan_changed");
    if (report.mode === "execute_customer_links" && report.pendingFiscalCreations && !report.omieMissingDocumentPolicyConfirmed)
      throw new CustomerLinkError("omie_missing_document_policy_confirmation_required");
    for (const original of actions) {
      if (original.action === "review") continue;
      if (original.action === "already_linked") {
        // Recover an earlier uncertain registration through its unique reference.
        // Do not treat a reference alone as proof of the requested billing safeguards.
        const expected = planner(targets.find(t => t.id === original.customerId), [], targets);
        const record = await gateway.get(integrationCode(original.customerId));
        if (expected.action !== "create" || !verifyCustomer(expected, record)) {
          increment(report.failures, "existing_link_safeguards_unverified"); break;
        }
        snapshots.mergeClient(record); confirmedLinks.set(record.codigo_cliente_omie, record);
        report.alreadyLinked++; continue;
      }
      if (report.mode === "verify_customer_links") {
        increment(report.failures, "existing_link_missing"); break;
      }
      // Refresh providers and duplicate candidates before EACH write.
      phase = "refresh_stripe_customer";
      const refreshed = await targetFor(original.customerId);
      phase = "refresh_omie_candidates";
      const freshClients = await read("clients");
      const current = planner(refreshed, freshClients, targets.map(t => t.id === refreshed.id ? refreshed : t));
      if (fingerprint(current) !== fingerprint(original)) { increment(report.failures, "source_changed_before_write"); continue; }
      phase = "customer_write_and_verification";
      const outcome = await executeCustomerAction(current, gateway);
      if (outcome.status !== "verified") {
        increment(report.failures, outcome.status);
        report.writeFailureCategories = outcome.writeHints ?? [];
        report.readbackFailureCategories = outcome.readHints ?? [];
        break;
      }
      snapshots.mergeClient(outcome.record);
      confirmedLinks.set(outcome.record.codigo_cliente_omie, outcome.record);
      if (current.action === "create") report.confirmedCreates++; else report.confirmedAssociations++;
    }
    phase = "final_readback";
    const clientsAfter = report.mode === "verify_customer_links" ? clientsBefore : await read("clients", true);
    const receivablesAfter = report.mode === "verify_customer_links" ? receivablesBefore : await read("receivables", true);
    report.clientsAfter = clientsAfter.length; report.receivablesAfter = receivablesAfter.length;
    report.linkedAfter = selected.filter(t => {
      const rows = clientsAfter.filter(r => r.codigo_cliente_integracao === integrationCode(t.id));
      const expected = planner(t, [], targets);
      return rows.length === 1 && expected.action === "create" &&
        verifyCustomer(expected, confirmedLinks.get(rows[0].codigo_cliente_omie));
    }).length;
    if (report.linkedAfter !== actions.filter(a => a.action !== "review").length)
      increment(report.failures, "final_links_unverified");
    report.receivableCountUnchanged = receivablesBefore.length === receivablesAfter.length;
  }
  report.complete = Object.keys(report.failures).length === 0;
} catch (e) {
  const code = e instanceof CustomerLinkError || e instanceof OmieReadError ? e.code : "operation_unavailable";
  report.failedPhase = phase;
  if (lastReadHttpStatus) report.lastReadHttpStatus = lastReadHttpStatus;
  report.errorKind = ["TypeError", "ReferenceError", "RangeError", "StripeAPIError",
    "StripeConnectionError", "StripeRateLimitError"].includes(e.name) ? e.name : "sanitized_error";
  report.codeLocation = String(e.stack ?? "").match(/(?:linkOmieCustomers|omieCustomerLinks|omieReadOnly)\.mjs:\d+:\d+/)?.[0] ?? null;
  increment(report.failures, code); process.exitCode = 1;
} finally {
  if (db) { await db.query("rollback").catch(() => {}); await db.end().catch(() => {}); }
}
// Aggregate only; never output customer names, e-mails, documents, source objects, or secrets.
console.log(JSON.stringify(report, null, 2));
if (!report.complete) process.exitCode = 1;
