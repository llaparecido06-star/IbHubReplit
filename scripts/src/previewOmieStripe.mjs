// Read-only, no files/reports with personal data, no automatic import or activation.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { createOmieReader, matchOmieClient, matchOmiePayment, normalizeDocument } from "./omieReadOnly.mjs";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";
import { verifiedOmieFeeCategory, planOmieClearingAccount, operatorConfirmedOmieCompany } from "../../artifacts/api-server/src/lib/omieFinanceConfig.ts";
const Stripe = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("stripe");
const asOf = new Date(), cutoff = Math.floor(asOf.getTime() / 1000);
const idOf = value => typeof value === "string" ? value : value?.id;
const increment = (obj, key, n = 1) => { obj[key] = (obj[key] ?? 0) + n; };
const docsFrom = items => (items ?? []).map(t => t.value).filter(Boolean);
const report = { readOnly: true, automaticSyncEnabled: false, asOf: asOf.toISOString(), complete: false, sources: {}, unavailable: [] };
let db, phase = "omie";
async function collect(iterable) {
  const rows = [];
  for await (const row of iterable) { if (rows.length >= 10000) throw Error("pagination_limit"); rows.push(row); }
  return rows;
}
try {
  const read = createOmieReader();
  const companies = await read("companies");
  if (companies.length !== 1 || companies[0].inativa === "S") throw Error("omie_company_requires_review");
  const company = companies[0];
  // These arrays live only in this process; output below contains aggregates only.
  const clients = await read("clients"), receivables = await read("receivables");
  const configuration = {};
  for (const source of ["categories", "accounts"]) {
    try {
      const rows = await read(source);
      configuration[source] = source === "categories"
        ? { total: rows.length, approvedFeeCategoryVerified: verifiedOmieFeeCategory(rows), activeRevenueLeaves: rows.filter(r => r.conta_receita === "S" && r.conta_inativa !== "S" && r.totalizadora !== "S" && r.nao_exibir !== "S").map(r => ({ code: r.codigo, description: r.descricao })) }
        : { total: rows.length, approvedClearingAccountVerified: planOmieClearingAccount(rows).action === "reuse", active: rows.filter(r => r.inativo !== "S").map(r => ({
          code: r.nCodCC, description: r.descricao, type: r.tipo_conta_corrente,
          stripeLabel: /stripe/i.test(r.descricao ?? ""),
        })) };
    } catch (e) { report.unavailable.push({ source: `omie_${source}`, reason: e.code ?? "read_failed" }); }
  }
  report.sources.omie = {
    operatorCompanyConfirmationApplies: operatorConfirmedOmieCompany(company),
    company: company.razao_social, companyTaxIdSuffix: normalizeDocument(company.cnpj).slice(-4),
    clients: clients.length, receivables: receivables.length,
    receivableStatuses: receivables.reduce((a, r) => { increment(a, r.status_titulo ?? "unknown"); return a; }, {}),
    receivablesWithIntegrationReference: receivables.filter(r => r.codigo_lancamento_integracao).length,
    configuration,
  };
  const source = await readFile(new URL("../../artifacts/api-server/src/lib/stripeAccounts.ts", import.meta.url), "utf8");
  const expectedMerchant = source.match(/NEW_STRIPE_ACCOUNT_ID = "([^"]+)"/)?.[1];
  if (!expectedMerchant) throw Error("expected_merchant_not_configured");
  let newStripe, newCharges, paidInvoices, sessions;
  for (const account of ["new", "legacy"]) {
    phase = `stripe_${account}`;
    try {
      const stripe = new Stripe(process.env[account === "new" ? "STRIPE_NEW_SECRET_KEY" : "STRIPE_SECRET_KEY"], {
        apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0,
      });
      const identity = await stripe.accounts.retrieve();
      if (account === "new" && identity.id !== expectedMerchant) throw Error("merchant_identity_mismatch");
      const charges = await collect(stripe.charges.list({ limit: 100, created: { lte: cutoff }, expand: ["data.balance_transaction"] }));
      const captured = charges.filter(c => c.paid && c.captured && c.status === "succeeded" && c.amount > 0);
      const gross = {}, fees = {}, net = {};
      for (const c of captured) {
        increment(gross, c.currency, c.amount);
        if (c.balance_transaction && typeof c.balance_transaction !== "string") {
          increment(fees, c.balance_transaction.currency, c.balance_transaction.fee);
          increment(net, c.balance_transaction.currency, c.balance_transaction.net);
        }
      }
      report.sources[phase] = {
        complete: true, identityMatchesConfiguredMerchant: account === "new" ? true : null,
        companyNameMatchesOmie: String(identity.company?.name ?? identity.business_profile?.name ?? "").trim().toUpperCase() === String(company.razao_social).trim().toUpperCase(),
        companyTaxIdComparison: typeof identity.company?.tax_id === "string"
          ? (normalizeDocument(identity.company.tax_id) === normalizeDocument(company.cnpj) ? "matched" : "different") : "unavailable_from_provider",
        reviewedCharges: charges.length, capturedPayments: captured.length,
        capturedGrossCentsByCurrency: gross, feesCentsBySettlementCurrency: fees, balanceNetCentsBySettlementCurrency: net,
        bankPayoutVerified: false,
        firstCapturedAt: captured.length ? new Date(Math.min(...captured.map(c => c.created)) * 1000).toISOString() : null,
        refundedOrDisputed: captured.filter(c => c.amount_refunded > 0 || c.disputed).length,
        ...(account === "legacy" ? { excludedFromImport: captured.length, reason: "other_merchant_company" } : {}),
      };
      if (account === "new") { newStripe = stripe; newCharges = captured; }
    } catch (e) {
      report.sources[phase] = { complete: false };
      report.unavailable.push({ source: phase, reason: e.type ?? (["merchant_identity_mismatch", "pagination_limit"].includes(e.message) ? e.message : "provider_read_failed") });
    }
  }
  if (!newStripe || !newCharges) throw Error("primary_payment_source_unavailable");
  phase = "stripe_fiscal_snapshots";
  paidInvoices = await collect(newStripe.invoices.list({ status: "paid", limit: 100, created: { lte: cutoff }, expand: ["data.payments"] }));
  sessions = await collect(newStripe.checkout.sessions.list({ status: "complete", limit: 100, created: { lte: cutoff } }));
  const customers = new Map();
  for (const c of newCharges) {
    const id = idOf(c.customer);
    if (id && !customers.has(id)) customers.set(id, await newStripe.customers.retrieve(id, { expand: ["tax_ids"] }));
  }
  const rows = [];
  for (const charge of newCharges) {
    const customerId = idOf(charge.customer), customer = customers.get(customerId);
    const paymentIntent = idOf(charge.payment_intent);
    const invoices = paidInvoices.filter(i => idOf(i.charge) === charge.id
      || (paymentIntent && (idOf(i.payment_intent) === paymentIntent
        || i.payments?.data?.some(p => idOf(p.payment?.payment_intent) === paymentIntent
          || idOf(p.payment?.charge) === charge.id))));
    const sessionsForCharge = sessions.filter(s => (paymentIntent && idOf(s.payment_intent) === paymentIntent)
      || invoices.some(i => idOf(s.subscription) && idOf(s.subscription) === idOf(i.parent?.subscription_details?.subscription)));
    // An invoice fiscal snapshot takes precedence over today's mutable customer.
    const snapshot = invoices.length === 1 ? invoices[0] : null;
    const checkout = sessionsForCharge.length === 1 ? sessionsForCharge[0] : null;
    const historicalDocs = snapshot ? docsFrom(snapshot.customer_tax_ids) : docsFrom(checkout?.customer_details?.tax_ids);
    const currentDocs = customer && !customer.deleted ? docsFrom(customer.tax_ids?.data) : [];
    const customerMatch = matchOmieClient({ account: "new", customerId,
      documents: historicalDocs.length ? historicalDocs : currentDocs,
      email: snapshot?.customer_email ?? checkout?.customer_details?.email ?? charge.billing_details?.email ?? customer?.email,
    }, clients);
    const paymentMatch = matchOmiePayment({ account: "new", id: charge.id, paymentIntent,
      invoiceIds: invoices.map(i => i.id), amountCents: charge.amount, currency: charge.currency,
      refunded: charge.amount_refunded > 0, disputed: charge.disputed,
    }, customerMatch, receivables);
    rows.push({ customerId, documents: historicalDocs.length ? "historical_snapshot" : currentDocs.length ? "current_customer_only" : "missing",
      customerMatch, paymentMatch, invoiceLinks: invoices.length,
      billingCountry: snapshot?.customer_address?.country ?? checkout?.customer_details?.address?.country ?? charge.billing_details?.address?.country ?? null });
  }
  report.review = {
    capturedPayments: rows.length, distinctStripeCustomers: customers.size,
    customerMapping: {}, paymentMapping: {}, fiscalEvidence: {},
    invoiceLinks: { unique: rows.filter(r => r.invoiceLinks === 1).length, missingOrAmbiguous: rows.filter(r => r.invoiceLinks !== 1).length },
    foreignOrUnknownBillingCountry: rows.filter(r => r.billingCountry !== "BR").length,
    automaticCreationProposed: 0,
  };
  for (const row of rows) {
    increment(report.review.customerMapping, row.customerMatch.reason);
    increment(report.review.paymentMapping, row.paymentMatch.reason);
    increment(report.review.fiscalEvidence, row.documents);
  }
  phase = "external_supabase_profile_links";
  db = await openExternalSupabase("ibhub-omie-readonly-preview");
  await db.query("begin isolation level repeatable read read only");
  const ids = [...customers.keys()];
  const links = await db.query("select stripe_new_customer_id from public.profiles where stripe_new_customer_id = any($1::text[])", [ids]);
  const linkCounts = new Map();
  for (const r of links.rows) incrementMap(linkCounts, r.stripe_new_customer_id);
  report.review.profileLinks = { unique: ids.filter(id => linkCounts.get(id) === 1).length,
    missing: ids.filter(id => !linkCounts.has(id)).length, ambiguous: ids.filter(id => (linkCounts.get(id) ?? 0) > 1).length };
  await db.query("rollback"); await db.end(); db = null;
  report.complete = report.unavailable.length === 0;
} catch (e) {
  report.unavailable.push({ source: phase, reason: e.code && /^[a-z0-9_]{1,60}$/i.test(e.code) ? e.code : "review_incomplete" });
} finally {
  if (db) { await db.query("rollback").catch(() => {}); await db.end(); }
}
function incrementMap(map, key) { map.set(key, (map.get(key) ?? 0) + 1); }
console.log(JSON.stringify(report, null, 2));
if (!report.complete) process.exitCode = 1;
