// Operator-only account setup. Default is read-only. Never writes financial titles,
// nonzero opening balances, receipts, charges, invoices or synchronization flags.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { createOmieReader, normalizeDocument } from "./omieReadOnly.mjs";
import {
  OMIE_CONFIGURATION, operatorConfirmedOmieCompany, verifiedOmieFeeCategory,
  planOmieClearingAccount, createOmieClearingGateway,
} from "../../artifacts/api-server/src/lib/omieFinanceConfig.ts";

async function run() {
  const read = createOmieReader({ deadlineMs: Date.now() + 120000 });
  const companies = await read("companies");
  if (companies.length !== 1 || !operatorConfirmedOmieCompany(companies[0])) throw Error("approved_omie_company_mismatch");
  const Stripe = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("stripe");
  const source = await readFile(new URL("../../artifacts/api-server/src/lib/stripeAccounts.ts", import.meta.url), "utf8");
  const expected = source.match(/NEW_STRIPE_ACCOUNT_ID = "([^"]+)"/)?.[1];
  const stripe = new Stripe(process.env.STRIPE_NEW_SECRET_KEY, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0 });
  const identity = await stripe.accounts.retrieve();
  if (!expected || identity.id !== expected
    || (identity.company?.name ?? identity.business_profile?.name ?? "").trim().toUpperCase() !== companies[0].razao_social?.trim().toUpperCase())
    throw Error("approved_stripe_company_mismatch");
  if (identity.company?.tax_id && normalizeDocument(identity.company.tax_id) !== normalizeDocument(companies[0].cnpj))
    throw Error("provider_fiscal_identity_conflict");
  const categories = await read("categories");
  if (!verifiedOmieFeeCategory(categories) || !categories.some(c => c.codigo === OMIE_CONFIGURATION.revenueCategory.code
    && c.conta_receita === "S" && c.conta_inativa !== "S" && c.totalizadora !== "S" && c.nao_exibir !== "S"))
    throw Error("approved_categories_require_review");
  const accounts = await read("accounts"), plan = planOmieClearingAccount(accounts);
  if (plan.action === "review") throw Error("existing_stripe_account_requires_review");
  if (plan.action === "reuse") return { action: "reused", verified: true };
  if (!process.argv.includes("--create-clearing-account")) return { action: "creation_proposed", verified: false };
  // Verify the public institution code, not invented bank/agency details.
  let bank;
  try {
    const response = await fetch("https://app.omie.com.br/api/v1/geral/bancos/", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ call: "ConsultarBanco", app_key: process.env.OMIE_APP_KEY, app_secret: process.env.OMIE_APP_SECRET,
        param: [{ codigo: OMIE_CONFIGURATION.clearingAccount.bankCode }] }),
    });
    if (!response.ok) throw Error("unavailable");
    bank = await response.json();
  } catch { throw Error("stripe_institution_catalog_unavailable"); }
  if (bank.codigo !== OMIE_CONFIGURATION.clearingAccount.bankCode || bank.tipo !== "CV" || bank.nome?.trim().toUpperCase() !== "STRIPE")
    throw Error("stripe_institution_catalog_mismatch");

  // One attempt only. If uncertain, a later run must reconcile the reference first.
  const gateway = createOmieClearingGateway(), created = await gateway.create();
  await gateway.verify(created.id);
  return { action: "created", verified: true, openingBalance: 0, bankCollections: false };
}
try {
  console.log(JSON.stringify({ ...(await run()), financialWrites: false, automaticSyncEnabled: false }, null, 2));
} catch (e) {
  // Only our own allowlisted error codes may reach the operator.
  const code = typeof e.message === "string" && /^[a-z_]{1,100}$/.test(e.message) ? e.message : "setup_unavailable";
  console.log(JSON.stringify({ complete: false, code, financialWrites: false, automaticSyncEnabled: false }));
  process.exitCode = 1;
}
