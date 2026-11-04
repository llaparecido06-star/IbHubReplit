import { createHash } from "node:crypto";

export const OMIE_CONFIGURATION = {
  version: 1,
  clearingAccount: { mode: "new_stripe_clearing", name: "Stripe - ibhub", integrationCode: "IBHUBSTRIPENEW", type: "CV", bankCode: "920" },
  revenueCategory: { code: "1.01.02", name: "Clientes - Serviços Prestados" },
  feeCategory: { code: "2.05.04", name: "Tarifas Bancárias" },
  financialImport: { history: "explicit_batch_approval", newSales: "automatic_after_validation" },
  missingFiscalDocument: "pending_no_invoice",
  issueInvoices: false, generateCollections: false, automaticSyncEnabled: false,
  foreignOrUnknownCountry: "manual_review",
} as const;
// This object expresses approved policy/defaults, NOT the persisted runtime switch.
// Only omie_finance_automation.mode='active' authorizes automatic stages.

// Operator confirmation applies to this Omie company, not every future key.
// Only a fingerprint is retained; never expose the underlying fiscal document.
const CONFIRMED_COMPANY_FINGERPRINT = "8e627f87313c5038abfcd86aec90d6afa08266ec22a94500528466f06974f2fb";
export function operatorConfirmedOmieCompany(company: { cnpj?: string; inativa?: string }): boolean {
  const document = String(company.cnpj ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return company.inativa === "N" && document.length === 14
    && createHash("sha256").update(document).digest("hex") === CONFIRMED_COMPANY_FINGERPRINT;
}

type Category = { codigo?: string; conta_receita?: string; conta_inativa?: string; totalizadora?: string; nao_exibir?: string };
export function verifiedOmieFeeCategory(categories: Category[]): boolean {
  const matches = categories.filter(c => c.codigo === OMIE_CONFIGURATION.feeCategory.code);
  return matches.length === 1 && matches[0]!.conta_receita === "N"
    && matches[0]!.conta_inativa !== "S" && matches[0]!.totalizadora !== "S" && matches[0]!.nao_exibir !== "S";
}

type Account = { nCodCC?: number; cCodCCInt?: string; descricao?: string; tipo_conta_corrente?: string; codigo_banco?: string; inativo?: string };
export function planOmieClearingAccount(accounts: Account[]) {
  const candidates = accounts.filter(a => a.cCodCCInt === OMIE_CONFIGURATION.clearingAccount.integrationCode
    || a.cCodCCInt === "ibhub_stripe_new" || /stripe/i.test(a.descricao ?? ""));
  if (!candidates.length) return { action: "create" as const };
  const selected = candidates[0]!;
  if (candidates.length !== 1 || selected.cCodCCInt !== OMIE_CONFIGURATION.clearingAccount.integrationCode
    || selected.tipo_conta_corrente !== OMIE_CONFIGURATION.clearingAccount.type
    || selected.codigo_banco !== OMIE_CONFIGURATION.clearingAccount.bankCode
    || selected.inativo !== "N" || !Number.isSafeInteger(selected.nCodCC) || selected.nCodCC! <= 0)
    return { action: "review" as const };
  return { action: "reuse" as const, id: selected.nCodCC! };
}

export function omieClearingAccountPayload() {
  return {
    cCodCCInt: OMIE_CONFIGURATION.clearingAccount.integrationCode,
    descricao: OMIE_CONFIGURATION.clearingAccount.name,
    tipo_conta_corrente: OMIE_CONFIGURATION.clearingAccount.type,
    codigo_banco: OMIE_CONFIGURATION.clearingAccount.bankCode, saldo_inicial: 0,
    cobr_sn: "N", bol_sn: "N", pix_sn: "N",
  };
}

// Operator-only setup boundary. There is intentionally no financial endpoint or
// arbitrary method argument. Never retry an uncertain inclusion automatically.
export function createOmieClearingGateway(options: { fetchImpl?: typeof fetch; key?: string; secret?: string } = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const key = options.key ?? process.env.OMIE_APP_KEY, secret = options.secret ?? process.env.OMIE_APP_SECRET;
  async function call(method: "IncluirContaCorrente" | "ConsultarContaCorrente", param: object) {
    if (!key || !secret) throw Error("credentials_missing");
    let response: Response, body: Record<string, any>;
    try {
      response = await fetchImpl("https://app.omie.com.br/api/v1/geral/contacorrente/", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call: method, app_key: key, app_secret: secret, param: [param] }),
      });
      const parsed: unknown = await response.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error("invalid_response");
      body = parsed as Record<string, any>;
    } catch { throw Error(method === "IncluirContaCorrente" ? "creation_outcome_unknown_reconcile_before_retry" : "verification_unavailable"); }
    if (!response.ok || !body || body.faultcode || body.faultstring)
      throw Error(method === "IncluirContaCorrente" ? "creation_not_confirmed_reconcile_before_retry" : "verification_not_confirmed");
    return body;
  }
  return {
    async create() {
      const body = await call("IncluirContaCorrente", omieClearingAccountPayload());
      if (String(body.cCodStatus) !== "0" || !Number.isSafeInteger(body.nCodCC) || body.nCodCC <= 0
        || body.cCodCCInt !== OMIE_CONFIGURATION.clearingAccount.integrationCode)
        throw Error("creation_outcome_unknown_reconcile_before_retry");
      return { id: body.nCodCC as number };
    },
    async verify(id: number) {
      if (!Number.isSafeInteger(id) || id <= 0) throw Error("account_identifier_invalid");
      const body = await call("ConsultarContaCorrente", { nCodCC: id, cCodCCInt: OMIE_CONFIGURATION.clearingAccount.integrationCode });
      if (planOmieClearingAccount([body]).action !== "reuse" || body.nCodCC !== id
        || body.saldo_inicial !== 0 || body.cobr_sn !== "N" || body.bol_sn !== "N" || body.pix_sn !== "N")
        throw Error("created_account_requires_verification");
      return { verified: true as const };
    },
  };
}
