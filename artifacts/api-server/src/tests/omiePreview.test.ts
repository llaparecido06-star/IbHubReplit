import { describe, it, expect, vi } from "vitest";
import type Stripe from "stripe";
import { buildOmiePreview, maskOmieEmail, maskOmieDocument } from "../lib/omiePreview.js";
import { NEW_STRIPE_ACCOUNT_ID, NEW_STRIPE_PRICES } from "../lib/stripeAccounts.js";
import { createOmieReader, OmieReadError, type OmieRecord, type OmieResource } from "../lib/omieReadOnly.mjs";
const actor = "00000000-0000-4000-8000-000000000001";
const doc = "11222333000181";
const now = new Date("2026-11-03T12:00:00Z");
const charge = {
  id: "ch_fixture", payment_intent: "pi_fixture", customer: "cus_fixture",
  paid: true, captured: true, status: "succeeded", amount: 10000, currency: "brl",
  amount_refunded: 0, disputed: false, created: 1793180000,
  billing_details: { name: "Cliente de fixture", email: "fixture@example.invalid", address: { country: "BR" } },
  balance_transaction: { currency: "brl", amount: 10000, fee: 300, net: 9700 },
};
const invoice = {
  id: "in_fixture", payments: { data: [{ payment: { type: "payment_intent", payment_intent: "pi_fixture" } }] },
  customer_tax_ids: [{ value: doc }], customer_name: "Cliente de fixture",
  customer_email: "fixture@example.invalid", customer_address: { country: "BR" },
  parent: { subscription_details: { subscription: "sub_fixture", metadata: { plan: "basico" } } },
  lines: { data: [{ pricing: { price_details: { price: NEW_STRIPE_PRICES.basico!.monthly } } }] },
};
const data: Record<OmieResource, OmieRecord[]> = {
  companies: [{ razao_social: "EMPRESA FIXTURE", cnpj: doc, inativa: "N" }],
  clients: [{ codigo_cliente_omie: 1, cnpj_cpf: doc, email: "fixture@example.invalid" }],
  receivables: [{ codigo_cliente_fornecedor: 1, valor_documento: 100, status_titulo: "A VENCER",
    codigo_lancamento_integracao: "ibhub:stripe:new:ch_fixture" }],
  categories: [{ codigo: "1.01.02", conta_receita: "S", conta_inativa: "N", totalizadora: "N" },
    { codigo: "2.05.04", conta_receita: "N", conta_inativa: "N", totalizadora: "N" }],
  accounts: [{ nCodCC: 10, descricao: "Caixinha", inativo: "N" }],
};
function iterable(rows: unknown[]) {
  return { async *[Symbol.asyncIterator]() { yield* structuredClone(rows); } };
}
function setup(options: { invoice?: unknown[]; sessions?: unknown[]; charges?: unknown[]; legacyError?: boolean; docs?: unknown[]; customerError?: boolean; profileError?: boolean; currency?: string } = {}) {
  const reads = vi.fn(async (key: OmieResource) => structuredClone(data[key]));
  const customers = vi.fn(async () => {
    if (options.customerError) throw new Error("a secret and personal data must never propagate");
    return { id: "cus_fixture", name: "Current mutable name", email: "fixture@example.invalid", tax_ids: { data: options.docs ?? [{ value: doc }] } };
  });
  const stripeFor = vi.fn((account: string) => ({
    accounts: { retrieve: vi.fn(async () => {
      if (account === "legacy" && options.legacyError) throw Error("PRIVATE PROVIDER BODY");
      return { id: account === "new" ? NEW_STRIPE_ACCOUNT_ID : "acct_fixture_old", company: { name: account === "new" ? "EMPRESA FIXTURE" : "OTHER COMPANY" } };
    }) },
    charges: { list: () => iterable(options.charges ?? [charge]) },
    invoices: { list: () => iterable(options.invoice ?? [invoice]) },
    checkout: { sessions: { list: () => iterable(options.sessions ?? []) } },
    customers: { retrieve: customers },
  }) as unknown as Stripe);
  const profiles = vi.fn(async () => {
    if (options.profileError) throw Error("private db details");
    return [{ id: actor, full_name: "Perfil de fixture", stripe_new_customer_id: "cus_fixture" }];
  });
  return { read: reads, stripeFor, profiles, now };
}
describe("Omie reviewed read-only preview", () => {
  it("preserves chosen configuration and separates companies, gross, fees and provider net", async () => {
    const result = await buildOmiePreview(setup());
    expect(result.complete).toBe(true);
    expect(result.configuration).toMatchObject({ clearingAccount: { mode: "new_stripe_clearing" },
      revenueCategory: { code: "1.01.02" }, missingFiscalDocument: "pending_no_invoice",
      automaticSyncEnabled: false, issueInvoices: false, generateCollections: false });
    expect(result.sources.stripeNew).toMatchObject({ grossByCurrency: { brl: 10000 }, feesByCurrency: { brl: 300 },
      netByCurrency: { brl: 9700 }, payoutVerified: false });
    expect(result.sources.stripeLegacy).toMatchObject({ excluded: true, capturedPayments: 1 });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ purchaseType: "subscription", planCode: "basico", billingInterval: "month",
      profileId: actor, document: { status: "historical" }, financialMatch: { status: "existing" } });
    expect(result.warnings).toContain("import_not_authorized");
    expect(result.warnings).toContain("clearing_account_to_create");
    expect(result.sources.omie).toMatchObject({ feeCategoryVerified: true, clearingAccountVerified: false });
    expect(result.warnings).not.toContain("fees_category_requires_review");
    expect(result.warnings).not.toContain("fees_category_not_configured");
  });
  it("recognizes the dedicated active account without claiming financial import or bank payout", async () => {
    const deps = setup();
    deps.read.mockImplementation(async key => key === "accounts"
      ? [{ nCodCC: 20, cCodCCInt: "IBHUBSTRIPENEW", descricao: "Stripe - ibhub", tipo_conta_corrente: "CV", codigo_banco: "920", inativo: "N" }]
      : structuredClone(data[key]));
    const result = await buildOmiePreview(deps);
    expect(result.sources.omie?.clearingAccountVerified).toBe(true);
    expect(result.warnings).not.toContain("clearing_account_to_create");
    expect(result.warnings).not.toContain("existing_clearing_account_requires_review");
    expect(result.warnings).toContain("import_not_authorized");
    expect(result.sources.stripeNew?.payoutVerified).toBe(false);
  });
  it("warns about an unavailable fee category instead of silently falling back", async () => {
    const deps = setup();
    deps.read.mockImplementation(async key => key === "categories" ? [] : structuredClone(data[key]));
    const result = await buildOmiePreview(deps);
    expect(result.sources.omie?.feeCategoryVerified).toBe(false);
    expect(result.warnings).toContain("fees_category_requires_review");
  });
  it("does not expose full email, documents or raw customer objects", async () => {
    const serialized = JSON.stringify(await buildOmiePreview(setup()));
    expect(serialized).not.toContain(doc);
    expect(serialized).not.toContain("fixture@example.invalid");
    expect(maskOmieEmail("fixture@example.invalid")).toBe("f***@example.invalid");
    expect(maskOmieDocument(doc)).toBe("••••0181");
  });
  it("retains missing documents as pending fiscal, never inventing a document", async () => {
    const deps = setup({ invoice: [{ ...invoice, customer_tax_ids: [] }], docs: [] });
    const result = await buildOmiePreview(deps);
    expect(result.rows[0]?.document).toEqual({ status: "missing", maskedValue: null });
    expect(result.rows[0]?.blockers).toContain("pending_fiscal_document");
  });
  it("uses historical fiscal identity instead of a changed current customer", async () => {
    const result = await buildOmiePreview(setup({ docs: [{ value: "11144477735" }] }));
    expect(result.rows[0]?.clientMatch.status).toBe("matched");
    expect(result.rows[0]?.customerName).toBe("Cliente de fixture");
  });
  it("does not recycle the initial subscription checkout snapshot on a later invoice", async () => {
    const result = await buildOmiePreview(setup({ invoice: [{ ...invoice, customer_tax_ids: [] }],
      docs: [], sessions: [{ id: "cs_old", invoice: "in_old", subscription: "sub_fixture", mode: "subscription",
        customer_details: { tax_ids: [{ value: doc }] } }] }));
    expect(result.rows[0]?.document.status).toBe("missing");
  });
  it("allows a proved credit-pack payment without falsely requiring a subscription invoice", async () => {
    const result = await buildOmiePreview(setup({ invoice: [], docs: [], sessions: [{
      payment_intent: "pi_fixture", mode: "payment", metadata: { credit_package_id: "fixture_package" },
      customer_details: { name: "Fixture", email: "fixture@example.invalid", tax_ids: [], address: { country: "BR" } },
    }] }));
    expect(result.rows[0]?.purchaseType).toBe("credit_pack");
    expect(result.rows[0]?.blockers).not.toContain("invoice_link_requires_review");
  });
  it("distinguishes annual recurring from annual one-time, without splitting upfront payment", async () => {
    const annual = await buildOmiePreview(setup({ invoice: [{ ...invoice, lines: { data: [{
      pricing: { price_details: { price: NEW_STRIPE_PRICES.basico!.annual } },
    }] } }] }));
    expect(annual.rows[0]).toMatchObject({ purchaseType: "subscription", billingInterval: "year", amountCents: 10000 });
    const oneTime = await buildOmiePreview(setup({ invoice: [], sessions: [{
      payment_intent: "pi_fixture", mode: "payment", metadata: { annual_mode: "onetime", plan: "basico" },
    }] }));
    expect(oneTime.rows[0]).toMatchObject({ purchaseType: "annual_onetime", billingInterval: "year", amountCents: 10000 });
  });
  it("unavailable Omie clients are not reported as unlinked or nonexistent", async () => {
    const deps = setup();
    deps.read.mockImplementation(async key => { if (key === "clients") throw new OmieReadError("provider_fault"); return structuredClone(data[key]); });
    const result = await buildOmiePreview(deps);
    expect(result.complete).toBe(false);
    expect(result.sources.omie).toBeUndefined();
    expect(result.rows[0]?.clientMatch.reason).toBe("omie_clients_unavailable");
    expect(result.unavailable).toContainEqual({ source: "omie_clients", code: "provider_fault" });
  });
  it("unavailable legacy account does not become a false zero or hide valid new-account data", async () => {
    const result = await buildOmiePreview(setup({ legacyError: true }));
    expect(result.complete).toBe(false);
    expect(result.sources.stripeLegacy).toBeUndefined();
    expect(result.sources.stripeNew?.capturedPayments).toBe(1);
    expect(JSON.stringify(result)).not.toContain("PRIVATE PROVIDER BODY");
  });
  it("flags missing profile permissions/data and provider details without exposing error bodies", async () => {
    const result = await buildOmiePreview(setup({ profileError: true, customerError: true }));
    expect(result.complete).toBe(false);
    expect(result.rows[0]?.blockers).toContain("profile_lookup_unavailable");
    expect(result.rows[0]?.blockers).toContain("customer_details_unavailable");
    expect(JSON.stringify(result)).not.toContain("private db details");
  });
  it("does not aggregate currencies or silently interpret unavailable fees as zero", async () => {
    const result = await buildOmiePreview(setup({ charges: [charge,
      { ...charge, id: "ch_usd", amount: 5000, currency: "usd", balance_transaction: null }] }));
    expect(result.sources.stripeNew?.grossByCurrency).toEqual({ brl: 10000, usd: 5000 });
    expect(result.rows.find(r => r.paymentId === "ch_usd")).toMatchObject({ feeCents: null, netCents: null });
    expect(result.warnings).toContain("fees_incomplete");
  });
  it("refunded/disputed payments remain review-only", async () => {
    const result = await buildOmiePreview(setup({ charges: [{ ...charge, amount_refunded: 1000 }] }));
    expect(result.rows[0]?.financialMatch).toMatchObject({ status: "review", reason: "refund_or_dispute" });
  });
  it("only captured successful payments enter the payment preview", async () => {
    const result = await buildOmiePreview(setup({ charges: [charge, { ...charge, id: "ch_failed", paid: false, status: "failed" },
      { ...charge, id: "ch_uncaptured", captured: false }] }));
    expect(result.rows).toHaveLength(1);
  });
  it("a foreign or missing billing country is never presumed Brazilian", async () => {
    const result = await buildOmiePreview(setup({ invoice: [{ ...invoice, customer_address: { country: "PT" } }] }));
    expect(result.rows[0]?.country).toBe("PT");
    expect(result.rows[0]?.blockers).toContain("country_requires_review");
  });
  it("projects Omie reads, stripping certificates, bank numbers and unrelated secrets", async () => {
    const read = createOmieReader({ key: "fake-key", secret: "fake-secret", fetchImpl: vi.fn(async () => new Response(JSON.stringify({
      pagina: 1, total_de_registros: 1, total_de_paginas: 1,
      empresas_cadastro: [{ razao_social: "Fixture", certificado: "do-not-leak", numero_conta_corrente: "private-bank" }],
    }), { status: 200 })) });
    expect(await read("companies")).toEqual([{ razao_social: "Fixture" }]);
  });
  it("refuses to begin a read after its deadline", async () => {
    const fetchImpl = vi.fn();
    const read = createOmieReader({ key: "fake", secret: "fake", fetchImpl, deadlineMs: 0 });
    await expect(read("clients")).rejects.toThrow("read_deadline_exceeded");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
