import type Stripe from "stripe";
import { createHash } from "node:crypto";
import { createOmieReader, normalizeDocument } from "./omieReadOnly.mjs";
import { BatchError, type BatchItem, type BatchRecord } from "./omieBatchModel.js";
import { batchDbError, type BatchDb } from "./omieBatchStore.js";
import { omiePreviewDb } from "./omiePreview.js";
import { OMIE_CONFIGURATION, operatorConfirmedOmieCompany, planOmieClearingAccount, verifiedOmieFeeCategory } from "./omieFinanceConfig.js";
import { createFinanceGateway } from "./omieFinanceGateway.js";
import { NEW_STRIPE_ACCOUNT_ID, stripeClient, verifyNewStripeIdentity } from "./stripeAccounts.js";
import { assessPayout, matchPayoutTransfer, type PayoutComponent, type PayoutSnapshot } from "./omiePayoutModel.js";
import { createPayoutCashReader } from "./omiePayoutGateway.js";
import { payoutReadFetch } from "./omiePayoutReadCache.js";
import { DiscoverOmiePayoutsQueryParams, DiscoverOmiePayoutsResponse } from "@workspace/api-zod";

/** One read-only page. Never consult Omie or create a reconciliation case here. */
export function makePayoutDiscovery(deps: {
  stripe?: Stripe; verifyStripe?: typeof verifyNewStripeIdentity;
} = {}) {
  return async (input: unknown) => {
    if (!input || typeof input !== "object" || Array.isArray(input)
      || Object.values(input).some(v => typeof v !== "string" && typeof v !== "number"))
      throw new BatchError("invalid_request", 400);
    const parsed = DiscoverOmiePayoutsQueryParams.strict().safeParse(input);
    if (!parsed.success) throw new BatchError("invalid_request", 400);
    const q = parsed.data;
    const date = (s: string) => {
      const ms = Date.parse(`${s}T00:00:00.000Z`);
      if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== s)
        throw new BatchError("invalid_request", 400);
      return ms / 1000;
    };
    const start = date(q.start_date), end = date(q.end_date) + 86400;
    if (end <= start || end - start > 92 * 86400) throw new BatchError("invalid_request", 400);
    const stripe = deps.stripe ?? stripeClient("new");
    await (deps.verifyStripe ?? verifyNewStripeIdentity)(stripe);
    const limit = q.limit ?? 25;
    const page = await stripe.payouts.list({ created: { gte: start, lt: end }, limit,
      ...(q.starting_after ? { starting_after: q.starting_after } : {}) });
    if (page.data.length > limit || page.data.some(p => !p.livemode || p.created < start || p.created >= end)
      || new Set(page.data.map(p => p.id)).size !== page.data.length
      || page.data.some(p => p.id === q.starting_after))
      throw new BatchError("payout_identity_invalid");
    const nextCursor = page.has_more ? page.data.at(-1)?.id : null;
    if (page.has_more && !nextCursor) throw new BatchError("payout_pagination_incomplete", 503);
    return DiscoverOmiePayoutsResponse.parse({
      payouts: page.data.map(p => ({ id: p.id, status: p.status, amountCents: p.amount, currency: p.currency,
        createdDate: new Date(p.created * 1000).toISOString().slice(0, 10),
        arrivalDate: new Date(p.arrival_date * 1000).toISOString().slice(0, 10) })),
      hasMore: page.has_more, nextCursor,
    });
  };
}
export const discoverPayouts = makePayoutDiscovery();

export function makePayoutBuilder(deps: {
  db?: BatchDb; stripe?: Stripe; verifyStripe?: typeof verifyNewStripeIdentity;
  read?: ReturnType<typeof createOmieReader>;
  cash?: ReturnType<typeof createPayoutCashReader>; finance?: ReturnType<typeof createFinanceGateway>;
} = {}) {
  return async (payoutId: string, bankAccountId: number): Promise<PayoutSnapshot> => {
    const deadline = Date.now() + 150_000;
    const checkDeadline = () => { if (Date.now() >= deadline) throw new BatchError("payout_read_incomplete",503); };
    const stripe = deps.stripe ?? stripeClient("new"), db = deps.db ?? omiePreviewDb();
    await (deps.verifyStripe ?? verifyNewStripeIdentity)(stripe);
    const payout = await stripe.payouts.retrieve(payoutId);
    if (payout.id !== payoutId || !payout.livemode) throw new BatchError("payout_identity_invalid");
    const components: PayoutComponent[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 100; page++) {
      checkDeadline();
      const result = await stripe.balanceTransactions.list({ payout: payoutId, limit: 100,
        ...(cursor ? { starting_after: cursor } : {}) });
      components.push(...result.data.map(t => ({ id: t.id, sourceId: typeof t.source === "string" ? t.source : t.source?.id ?? null,
        type: t.type, currency: t.currency, grossCents: t.amount, feeCents: t.fee, netCents: t.net, linked: false })));
      if (!result.has_more) break;
      const next = result.data.at(-1)?.id;
      if (!next || next === cursor || page === 99) throw new BatchError("payout_pagination_incomplete", 503);
      cursor = next;
    }
    checkDeadline();
    const read = deps.read ?? createOmieReader({ deadlineMs: deadline, fetchImpl: payoutReadFetch });
    const companies = await read("companies"), categories = await read("categories"), accounts = await read("accounts");
    const company = companies.length === 1 ? companies[0] : undefined;
    const identity = await stripe.accounts.retrieve(null);
    const taxId = (identity.company as { tax_id?: string } | undefined)?.tax_id;
    const clearing = planOmieClearingAccount(accounts);
    const clearingRecord = clearing.action === "reuse" ? accounts.find(a => a.nCodCC === clearing.id) : undefined;
    if (!company || company.inativa !== "N" || identity.id !== NEW_STRIPE_ACCOUNT_ID
      || taxId && normalizeDocument(taxId) !== normalizeDocument(company.cnpj)
      || !taxId && !operatorConfirmedOmieCompany(company)
      || clearing.action !== "reuse" || clearingRecord?.cobr_sn !== "N"
      || clearingRecord.bol_sn !== "N" || clearingRecord.pix_sn !== "N"
      || !verifiedOmieFeeCategory(categories)
      || !categories.some(c => c.codigo === OMIE_CONFIGURATION.revenueCategory.code && c.conta_receita === "S"
        && c.conta_inativa !== "S" && c.totalizadora !== "S" && c.nao_exibir !== "S"))
      throw new BatchError("financial_configuration_requires_review");
    const ctx = { merchantId: NEW_STRIPE_ACCOUNT_ID, companyFingerprint:
      createHash("sha256").update(normalizeDocument(company.cnpj)).digest("hex"), clearingAccountId: clearing.id };
    const bank = accounts.filter(a => a.nCodCC === bankAccountId);
    if (bank.length !== 1 || bank[0]!.inativo !== "N" || bank[0]!.tipo_conta_corrente !== "CC"
      || bankAccountId === ctx.clearingAccountId || /stripe|caixinha/i.test(bank[0]!.descricao ?? ""))
      throw new BatchError("bank_account_requires_review");
    const s: PayoutSnapshot = {
      merchantId: NEW_STRIPE_ACCOUNT_ID, companyFingerprint: ctx.companyFingerprint,
      clearingAccountId: ctx.clearingAccountId, bankAccountId, bankLabel: bank[0]!.descricao ?? String(bankAccountId),
      destinationId: typeof payout.destination === "string" ? payout.destination : payout.destination?.id ?? null,
      payoutId, payoutStatus: payout.status, arrivalDate: new Date(payout.arrival_date * 1000).toISOString().slice(0,10),
      currency: payout.currency, amountCents: payout.amount, grossCents: 0, feeCents: 0,
      adjustmentCents: 0, virtualNetCents: 0, bankCreditCents: null, components, transfer: null, reasons: [],
    };
    if (!payout.automatic || payout.reconciliation_status !== "completed" || payout.type !== "bank_account")
      s.reasons.push("payout_composition_not_final");
    if (payout.failure_balance_transaction || payout.failure_code) s.reasons.push("payout_returned");
    const balanceId = typeof payout.balance_transaction === "string" ? payout.balance_transaction : payout.balance_transaction?.id;
    if (!balanceId) s.reasons.push("stripe_debit_not_proven");
    else {
      const debit = await stripe.balanceTransactions.retrieve(balanceId);
      const source = typeof debit.source === "string" ? debit.source : debit.source?.id;
      if (debit.id !== balanceId || debit.type !== "payout" || source !== payoutId || debit.currency !== s.currency
        || debit.amount !== -s.amountCents || debit.fee !== 0 || debit.net !== -s.amountCents)
        s.reasons.push("stripe_debit_not_proven");
    }
    const cash = await (deps.cash ?? createPayoutCashReader({ fetchImpl: payoutReadFetch }))();
    const finance = deps.finance ?? createFinanceGateway({ financialContext: ctx, rows: [] },
      { cashEntries: cash, fetchImpl: payoutReadFetch });
    // Reuse the original per-payment reservations and checkpoints, not email/name/date matching.
    for (const c of components.filter(t => t.type === "charge" && t.sourceId)) {
      checkDeadline();
      const link = await db.from("omie_finance_payments").select("batch_id")
        .eq("merchant_id", ctx.merchantId).eq("company_fingerprint", ctx.companyFingerprint)
        .eq("payment_id", c.sourceId!).maybeSingle();
      if (link.error) batchDbError(link.error);
      if (!link.data) continue;
      const batch = await db.from("omie_finance_batches").select("*").eq("id", link.data.batch_id).single();
      if (batch.error) batchDbError(batch.error);
      const b = batch.data as BatchRecord | null;
      const items = b?.plan.items.filter(i => i.payment.paymentId === c.sourceId) ?? [];
      const i = items[0];
      if (!b || b.status !== "completed" || b.plan.context.merchantId !== ctx.merchantId
        || b.plan.context.companyFingerprint !== ctx.companyFingerprint || b.plan.context.clearingAccountId !== ctx.clearingAccountId
        || items.length !== 1 || !i?.checkpoint.done || !i.checkpoint.titleId || !i.checkpoint.receiptId
        || i.payment.amountCents !== c.grossCents || i.payment.feeCents !== c.feeCents || i.payment.netCents !== c.netCents
        || i.payment.currency !== c.currency || i.payment.settlementCurrency !== c.currency
        || c.feeCents > 0 && !i.checkpoint.feeId) continue;
      // Use the linked title explicitly, so a preview of the first grouped sale cannot select another title.
      const linked: BatchItem = { ...i, action: "link", omieTitleId: i.checkpoint.titleId };
      const title = await finance.findTitle(linked);
      if (!title?.closed || title.id !== i.checkpoint.titleId) continue;
      if (await finance.findReceipt(title, linked) !== i.checkpoint.receiptId) continue;
      if (c.feeCents > 0 && await finance.findFee(linked) !== i.checkpoint.feeId) continue;
      c.linked = true;
    }
    checkDeadline();
    s.transfer = matchPayoutTransfer(s, cash);
    return assessPayout(s);
  };
}
export const buildPayoutSnapshot = makePayoutBuilder();
