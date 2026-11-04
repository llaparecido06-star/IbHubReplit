import type Stripe from "stripe";
import { createHash } from "node:crypto";
import { stripeClient, NEW_STRIPE_ACCOUNT_ID, NEW_STRIPE_PRICES, type StripeAccount } from "./stripeAccounts.js";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { createOmieReader, OmieReadError, normalizeDocument, matchOmieClient, matchOmiePayment, omiePaymentIntegrationCode, type OmieRecord, type OmieResource } from "./omieReadOnly.mjs";
import { OMIE_CONFIGURATION, type OmiePreviewResult, type OmiePaymentRow } from "./omiePreviewTypes.js";
import { operatorConfirmedOmieCompany, planOmieClearingAccount, verifiedOmieFeeCategory } from "./omieFinanceConfig.js";

export function omiePreviewDb() {
  return createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }, "background");
}
type ProfileLink = { id: string; full_name: string | null; stripe_new_customer_id: string };
interface Dependencies {
  /** Automation reads one captured payment, never the legacy account/history window. */
  paymentId?: string;
  read?: (resource: OmieResource) => Promise<OmieRecord[]>;
  stripeFor?: (account: StripeAccount) => Stripe;
  profiles?: (customerIds: string[]) => Promise<ProfileLink[]>;
  now?: Date;
}
export const idOf = (value: unknown): string | null => typeof value === "string" ? value
  : value && typeof value === "object" && "id" in value && typeof value.id === "string" ? value.id : null;
export function maskOmieEmail(value: string | null | undefined): string | null {
  if (!value || !/^[^@\s]+@[^@\s]+$/.test(value)) return null;
  const [local, domain] = value.split("@");
  return `${local!.slice(0, 1)}***@${domain}`;
}
export function maskOmieDocument(value: string | undefined): string | null {
  const doc = normalizeDocument(value);
  return doc ? `••••${doc.slice(-4)}` : null;
}
const increment = (record: Record<string, number>, key: string, n = 1) => { record[key] = (record[key] ?? 0) + n; };
const docsFrom = (rows: { value?: string | null }[] | null | undefined) => (rows ?? []).map(r => r.value).filter((v): v is string => Boolean(v));
const safeCode = (error: unknown) => error instanceof OmieReadError ? error.code : "provider_unavailable";
async function profilesFor(ids: string[]): Promise<ProfileLink[]> {
  if (!ids.length) return [];
  const { data, error } = await omiePreviewDb().from("profiles")
    .select("id,full_name,stripe_new_customer_id").in("stripe_new_customer_id", ids);
  if (error) throw new Error("profile_lookup_unavailable");
  return data ?? [];
}
export async function buildOmiePreview(deps: Dependencies = {}): Promise<OmiePreviewResult> {
  const now = deps.now ?? new Date(), cutoff = Math.floor(now.getTime() / 1000);
  const deadline = Date.now() + 8 * 60_000;
  const checkDeadline = () => { if (Date.now() >= deadline) throw new OmieReadError("read_deadline_exceeded"); };
  const read = deps.read ?? createOmieReader({ deadlineMs: deadline });
  const stripeFor = deps.stripeFor ?? stripeClient;
  const result: OmiePreviewResult = {
    version: 1, asOf: now.toISOString(), complete: false, readOnly: true, automaticSyncEnabled: false,
    configuration: OMIE_CONFIGURATION, sources: {}, rows: [], warnings: [],
    unavailable: [], summary: { payments: 0, customers: 0, existingFinancialLinks: 0,
      reviewPayments: 0, missingDocuments: 0, manualCountryReview: 0, uniqueProfileLinks: 0 },
  };
  const omie: Partial<Record<OmieResource, OmieRecord[]>> = {};
  for (const resource of ["companies", "clients", "receivables", "categories", "accounts"] as const) {
    try { checkDeadline(); omie[resource] = await read(resource); }
    catch (e) { result.unavailable.push({ source: `omie_${resource}`, code: safeCode(e) }); }
  }
  const company = omie.companies?.length === 1 && omie.companies[0]?.inativa !== "S" ? omie.companies[0] : null;
  if (omie.companies && !company) result.warnings.push("omie_company_requires_review");
  if (company && omie.clients && omie.receivables && omie.categories && omie.accounts) {
    result.sources.omie = {
      available: true, companyName: company.razao_social ?? "", clientCount: omie.clients.length,
      receivableCount: omie.receivables.length,
      receivableStatuses: omie.receivables.reduce<Record<string, number>>((counts, r) => {
        increment(counts, r.status_titulo ?? "unknown"); return counts;
      }, {}),
      receivablesWithIntegrationReference: omie.receivables.filter(r => r.codigo_lancamento_integracao).length,
      clearingAccountCandidates: omie.accounts.filter(a => a.cCodCCInt === OMIE_CONFIGURATION.clearingAccount.integrationCode
        || /stripe/i.test(a.descricao ?? "")).map(a => ({
        id: a.nCodCC!, description: a.descricao ?? "", active: a.inativo !== "S",
        integrationMatch: a.cCodCCInt === OMIE_CONFIGURATION.clearingAccount.integrationCode,
      })),
      revenueCategoryVerified: omie.categories.some(c => c.codigo === OMIE_CONFIGURATION.revenueCategory.code
        && c.conta_receita === "S" && c.conta_inativa !== "S" && c.totalizadora !== "S" && c.nao_exibir !== "S"),
      feeCategoryVerified: verifiedOmieFeeCategory(omie.categories),
      clearingAccountVerified: planOmieClearingAccount(omie.accounts).action === "reuse",
    };
    if (!result.sources.omie.revenueCategoryVerified) result.warnings.push("revenue_category_requires_review");
    if (!result.sources.omie.feeCategoryVerified) result.warnings.push("fees_category_requires_review");
    if (!result.sources.omie.clearingAccountVerified) result.warnings.push(result.sources.omie.clearingAccountCandidates.length
      ? "existing_clearing_account_requires_review" : "clearing_account_to_create");
  }
  async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
    const rows: T[] = [];
    checkDeadline();
    for await (const row of iterable) {
      checkDeadline();
      if (rows.length >= 10000) throw new OmieReadError("pagination_limit");
      rows.push(row);
    }
    return rows;
  }
  let newStripe: Stripe | undefined, charges: Stripe.Charge[] = [];
  const clearing = planOmieClearingAccount(omie.accounts ?? []);
  const clearingRecord = clearing.action === "reuse" ? omie.accounts?.find(a => a.nCodCC === clearing.id) : null;
  if (company && clearing.action === "reuse" && clearingRecord?.cobr_sn === "N"
    && clearingRecord.bol_sn === "N" && clearingRecord.pix_sn === "N") result.financialContext = {
    merchantId: NEW_STRIPE_ACCOUNT_ID,
    companyFingerprint: createHash("sha256").update(normalizeDocument(company.cnpj)).digest("hex"),
    clearingAccountId: clearing.id,
  };
  const merchants = new Set<string>();
  for (const account of (deps.paymentId ? ["new"] : ["new", "legacy"]) as StripeAccount[]) {
    try {
      checkDeadline();
      const stripe = stripeFor(account), identity = await stripe.accounts.retrieve(null);
      if (merchants.has(identity.id)) throw new OmieReadError("duplicate_merchant_configuration");
      merchants.add(identity.id);
      if (account === "new" && identity.id !== NEW_STRIPE_ACCOUNT_ID) throw new OmieReadError("merchant_identity_mismatch");
      const all = deps.paymentId
        ? [await stripe.charges.retrieve(deps.paymentId, { expand: ["balance_transaction"] })]
        : await collect(stripe.charges.list({ limit: 100, created: { lte: cutoff }, expand: ["data.balance_transaction"] }));
      const captured = all.filter(c => c.paid && c.captured && c.status === "succeeded" && c.amount > 0);
      const gross: Record<string, number> = {}, fees: Record<string, number> = {}, net: Record<string, number> = {};
      for (const c of captured) {
        increment(gross, c.currency, c.amount);
        const balance = c.balance_transaction;
        if (balance && typeof balance !== "string") {
          increment(fees, balance.currency, balance.fee); increment(net, balance.currency, balance.net);
        } else if (account === "new" && !result.warnings.includes("fees_incomplete")) result.warnings.push("fees_incomplete");
      }
      if (account === "legacy") {
        result.sources.stripeLegacy = { available: true, capturedPayments: captured.length, grossByCurrency: gross, excluded: true };
      } else {
        const companyTaxId = (identity.company as (Stripe.Account.Company & { tax_id?: string }) | undefined)?.tax_id;
        const taxIdComparison = companyTaxId && company?.cnpj ? normalizeDocument(companyTaxId) === normalizeDocument(company.cnpj) ? "matched" : "mismatch" : "not_available";
        const namesMatch = company ? (identity.company?.name ?? identity.business_profile?.name ?? "").trim().toUpperCase() === (company.razao_social ?? "").trim().toUpperCase() : null;
        result.sources.stripeNew = {
          available: true, identityVerified: true,
          companyNameMatchesOmie: namesMatch,
          taxIdComparison,
          fiscalBinding: taxIdComparison === "mismatch" || namesMatch === false ? "conflict"
            : taxIdComparison === "matched" ? "provider_verified"
            : company && namesMatch === true && operatorConfirmedOmieCompany(company) ? "operator_confirmed" : "unverified",
          capturedPayments: captured.length, grossByCurrency: gross, feesByCurrency: fees, netByCurrency: net, payoutVerified: false,
        };
        if (["unverified", "conflict"].includes(result.sources.stripeNew.fiscalBinding)) result.warnings.push("merchant_fiscal_binding_requires_review");
        if (result.sources.stripeNew.companyNameMatchesOmie === false) result.warnings.push("merchant_company_name_mismatch");
        newStripe = stripe; charges = captured;
      }
    } catch (e) { result.unavailable.push({ source: `stripe_${account}`, code: safeCode(e) }); }
  }
  if (!newStripe) { result.complete = false; return result; }
  result.summary.payments = charges.length;
  const customerIds = [...new Set(charges.map(c => idOf(c.customer)).filter((v): v is string => Boolean(v)))];
  result.summary.customers = customerIds.length;
  if (customerIds.length > 250) {
    result.unavailable.push({ source: "stripe_details", code: "review_batch_limit" }); return result;
  }
  let invoices: Stripe.Invoice[] | null = null, sessions: Stripe.Checkout.Session[] | null = null;
  const targetCustomer = deps.paymentId ? customerIds[0] : undefined;
  try { invoices = await collect(newStripe.invoices.list({ status: "paid", limit: 100, created: { lte: cutoff }, expand: ["data.payments"],
    ...(targetCustomer ? { customer: targetCustomer } : {}) })); }
  catch (e) { result.unavailable.push({ source: "stripe_invoices", code: safeCode(e) }); }
  try { sessions = await collect(newStripe.checkout.sessions.list({ status: "complete", limit: 100, created: { lte: cutoff },
    ...(targetCustomer ? { customer: targetCustomer } : {}) })); }
  catch (e) { result.unavailable.push({ source: "stripe_checkout", code: safeCode(e) }); }
  const customers = new Map<string, Stripe.Customer | Stripe.DeletedCustomer>();
  const unavailableCustomers = new Set<string>();
  for (const id of customerIds) {
    try { checkDeadline(); customers.set(id, await newStripe.customers.retrieve(id, { expand: ["tax_ids"] })); }
    catch { unavailableCustomers.add(id); }
  }
  if (unavailableCustomers.size) result.unavailable.push({ source: "stripe_customers", code: "provider_unavailable" });
  let profiles: ProfileLink[] | null = null;
  try { profiles = await (deps.profiles ?? profilesFor)(customerIds); }
  catch { result.unavailable.push({ source: "ibhub_profiles", code: "profile_lookup_unavailable" }); }
  for (const charge of charges) {
    const customerId = idOf(charge.customer), paymentIntent = idOf(charge.payment_intent);
    const invoiceLinks = (invoices ?? []).filter(i => i.payments?.data.some(p =>
      (paymentIntent && idOf(p.payment.payment_intent) === paymentIntent) || idOf(p.payment.charge) === charge.id));
    const checkoutLinks = (sessions ?? []).filter(s => (paymentIntent && idOf(s.payment_intent) === paymentIntent)
      || invoiceLinks.some(i => idOf(s.invoice) === i.id));
    const snapshot = invoiceLinks.length === 1 ? invoiceLinks[0] : null;
    const checkout = checkoutLinks.length === 1 ? checkoutLinks[0] : null;
    const prices = snapshot?.lines.data.map(l => l.pricing?.price_details?.price).filter(Boolean) ?? [];
    const catalog = Object.entries(NEW_STRIPE_PRICES).filter(([, p]) => prices.includes(p.monthly) || prices.includes(p.annual));
    const metadataPlan = snapshot?.parent?.subscription_details?.metadata?.plan ?? checkout?.metadata?.plan;
    const planCode = catalog.length === 1 ? catalog[0]![0] : metadataPlan && Object.hasOwn(NEW_STRIPE_PRICES, metadataPlan) ? metadataPlan : null;
    const purchaseType: OmiePaymentRow["purchaseType"] = checkout?.metadata?.credit_package_id ? "credit_pack"
      : checkout?.metadata?.annual_mode === "onetime" ? "annual_onetime"
      : snapshot?.parent?.subscription_details?.subscription || checkout?.mode === "subscription" ? "subscription" : "unknown";
    const billingInterval: OmiePaymentRow["billingInterval"] = purchaseType === "annual_onetime" ? "year" : catalog.length === 1
      ? prices.includes(catalog[0]![1].annual) ? "year" : "month" : checkout?.metadata?.annual_mode === "recurring" ? "year" : null;
    const retrieved = customerId ? customers.get(customerId) : null;
    const customer = retrieved && !retrieved.deleted ? retrieved : null;
    const historicalDocs = snapshot ? docsFrom(snapshot.customer_tax_ids) : docsFrom(checkout?.customer_details?.tax_ids);
    const currentDocs = customer ? docsFrom(customer.tax_ids?.data) : [];
    const email = snapshot?.customer_email ?? checkout?.customer_details?.email ?? charge.billing_details.email ?? customer?.email;
    const countryRaw = snapshot?.customer_address?.country ?? checkout?.customer_details?.address?.country ?? charge.billing_details.address?.country;
    const country = countryRaw && /^[A-Z]{2}$/i.test(countryRaw) ? countryRaw.toUpperCase() : null;
    const linkedProfiles = profiles?.filter(p => p.stripe_new_customer_id === customerId) ?? [];
    const profile = linkedProfiles.length === 1 ? linkedProfiles[0] : null;
    const client = omie.clients ? matchOmieClient({ account: "new", customerId,
      documents: historicalDocs.length ? historicalDocs : currentDocs, email }, omie.clients)
      : { status: "review" as const, reason: "omie_clients_unavailable", ids: [] };
    const financial = omie.receivables ? matchOmiePayment({ account: "new", id: charge.id,
      paymentIntent, invoiceIds: invoiceLinks.map(i => i.id), amountCents: charge.amount,
      currency: charge.currency, refunded: charge.amount_refunded > 0, disputed: charge.disputed,
    }, client, omie.receivables) : { status: "review" as const, reason: "omie_receivables_unavailable" };
    const document: OmiePaymentRow["document"] = { status: historicalDocs.length ? "historical" : currentDocs.length ? "current_only" : "missing",
      maskedValue: maskOmieDocument((historicalDocs.length ? historicalDocs : currentDocs)[0]) };
    const blockers: string[] = [];
    if (country !== "BR") blockers.push("country_requires_review");
    if (!profile) blockers.push(profiles ? linkedProfiles.length ? "profile_link_ambiguous" : "profile_link_missing" : "profile_lookup_unavailable");
    if (document.status === "missing") blockers.push("pending_fiscal_document");
    if (document.status === "current_only") blockers.push("historical_fiscal_snapshot_missing");
    if (purchaseType === "unknown") blockers.push("purchase_kind_requires_review");
    if (purchaseType === "subscription" && invoiceLinks.length !== 1) blockers.push("invoice_link_requires_review");
    if ((purchaseType === "subscription" || purchaseType === "annual_onetime") && !planCode) blockers.push("catalog_plan_requires_review");
    if (unavailableCustomers.has(customerId ?? "")) blockers.push("customer_details_unavailable");
    const customerName = snapshot?.customer_name ?? checkout?.customer_details?.name ?? charge.billing_details.name ?? null;
    if (!customerName) blockers.push("payment_name_missing");
    if (client.status !== "matched") blockers.push(client.reason);
    if (financial.status !== "existing") blockers.push(financial.reason);
    const balance = charge.balance_transaction && typeof charge.balance_transaction !== "string" ? charge.balance_transaction : null;
    if (!balance) blockers.push("fees_unavailable");
    if (balance && balance.currency !== charge.currency) blockers.push("settlement_currency_differs");
    result.rows.push({
      omieClientId: client.status === "matched" ? client.ids[0] ?? null : null,
      existingOmieTitleId: financial.status === "existing" ? omie.receivables?.find(r =>
        [omiePaymentIntegrationCode(charge.id), `ibhub:stripe:new:${charge.id}`, charge.id, paymentIntent, ...invoiceLinks.map(i => i.id)]
          .some(ref => ref && (ref === r.codigo_lancamento_integracao || ref === r.numero_documento)))?.codigo_lancamento_omie ?? null : null,
      manualCandidates: (omie.receivables ?? []).filter(r => r.codigo_cliente_fornecedor === client.ids[0]
        && Math.round(Number(r.valor_documento) * 100) === charge.amount).map(r => ({
          id: r.codigo_lancamento_omie!, amountCents: Math.round(Number(r.valor_documento) * 100),
          status: r.status_titulo ?? "unknown", date: r.data_emissao ?? r.data_vencimento ?? null,
          reference: r.codigo_lancamento_integracao ?? null,
        })),
      paymentId: charge.id, customerId, invoiceIds: invoiceLinks.map(i => i.id), profileId: profile?.id ?? null,
      purchaseType, planCode, billingInterval,
      customerName, profileName: profile?.full_name ?? null, emailMasked: maskOmieEmail(email),
      amountCents: charge.amount, currency: charge.currency, feeCents: balance?.fee ?? null,
      settlementCurrency: balance?.currency ?? null, netCents: balance?.net ?? null, paidAt: new Date(charge.created * 1000).toISOString(),
      document, country, clientMatch: { status: client.status, reason: client.reason, candidateCount: client.ids.length },
      financialMatch: { status: financial.status, reason: financial.reason, candidateCount: financial.candidates ?? 0 }, blockers,
    });
  }
  result.summary.existingFinancialLinks = result.rows.filter(r => r.financialMatch.status === "existing").length;
  result.summary.reviewPayments = result.rows.filter(r => r.blockers.length > 0).length;
  result.summary.missingDocuments = result.rows.filter(r => r.document.status === "missing").length;
  result.summary.manualCountryReview = result.rows.filter(r => r.country !== "BR").length;
  result.summary.uniqueProfileLinks = result.rows.filter(r => r.profileId).length;
  result.warnings.push("bank_payout_not_verified", "import_not_authorized");
  result.complete = result.unavailable.length === 0;
  return result;
}
