import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { autoRpc, readAutoControl, verifyAutomaticDestination } from "./omieAutomation.js";
import { assertNewCapturedPayment } from "./omieAutomationModel.js";
import { assertPreviewUsable, BatchError } from "./omieBatchModel.js";
import { batchDbError, readBatch, type BatchDb } from "./omieBatchStore.js";
import { buildOmiePreview, omiePreviewDb } from "./omiePreview.js";
import { stripeClient, verifyNewStripeIdentity } from "./stripeAccounts.js";
import { fiscalPayload, fiscalReference, OMIE_FISCAL_JOB, verifyFiscalOrder, type FiscalRecord } from "./omieFiscalModel.js";
import { createOmieFiscalGateway } from "./omieFiscalGateway.js";

export function makeOmieFiscalHandler(deps: {
  db?: BatchDb; build?: typeof buildOmiePreview; gateway?: ReturnType<typeof createOmieFiscalGateway>;
  verifyPayment?: (id: string, cutoff: string) => Promise<void>;
  verifyDestination?: typeof verifyAutomaticDestination;
} = {}) {
  return async (job: ArtifactJob) => {
    const p = z.object({ fiscalId: z.string().uuid() }).strict().safeParse(job.payload);
    if (job.type !== OMIE_FISCAL_JOB || !p.success || !job.lease_owner) throw new PermanentJobError("invalid_fiscal_job");
    const db = deps.db ?? omiePreviewDb(), owner = randomUUID();
    let held: FiscalRecord | null = null;
    const step = (action: string, extra: object = {}) => autoRpc<FiscalRecord | null>(db, "omie_fiscal_step",
      { p_id: p.data.fiscalId, p_action: action, p_owner: owner, ...extra });
    try {
      const r = await db.from("omie_fiscal_orders").select("*").eq("id", p.data.fiscalId).single();
      if (r.error || !r.data) batchDbError(r.error);
      const f = r.data as FiscalRecord; if (f.status === "prepared") return;
      const c = await readAutoControl(db);
      if (c.mode !== "active" || !c.cutoff || !c.webhook) return; // No provider work during pause.
      held = await step("claim"); if (!held) return;
      await (deps.verifyDestination ?? verifyAutomaticDestination)(c.webhook);
      const batch = await readBatch(db, f.batch_id);
      if (batch.status !== "completed" || batch.origin !== "automatic" || c.epoch !== batch.automation_epoch)
        throw new BatchError("fiscal_batch_requires_review");
      await (deps.verifyPayment ?? (async (id, cutoff) => {
        const stripe = stripeClient("new"); await verifyNewStripeIdentity(stripe);
        assertNewCapturedPayment(await stripe.charges.retrieve(id), cutoff);
      }))(f.payment_id, c.cutoff);
      const current = await (deps.build ?? buildOmiePreview)({ paymentId: f.payment_id });
      assertPreviewUsable(current);
      const ctx = current.financialContext!;
      if (ctx.merchantId !== f.merchant_id || ctx.companyFingerprint !== f.company_fingerprint
        || ctx.clearingAccountId !== batch.plan.context.clearingAccountId)
        throw new BatchError("fiscal_company_changed");
      const original = batch.plan.items.find(i => i.payment.paymentId === f.payment_id);
      const payment = current.rows.find(i => i.paymentId === f.payment_id);
      if (!original || !payment || payment.omieClientId !== original.payment.omieClientId
        || payment.amountCents !== original.payment.amountCents || payment.currency !== original.payment.currency
        || payment.purchaseType !== original.payment.purchaseType || payment.planCode !== original.payment.planCode
        || payment.billingInterval !== original.payment.billingInterval)
        throw new BatchError("fiscal_payment_changed");
      const payload = fiscalPayload({ ...original, payment }, fiscalReference(f.merchant_id,f.company_fingerprint,f.payment_id),ctx.clearingAccountId);
      const gateway = deps.gateway ?? createOmieFiscalGateway();
      await gateway.service();
      const orders = await gateway.orders();
      const matches = orders.filter(o => o.Cabecalho?.cCodIntOS === payload.Cabecalho.cCodIntOS);
      if (matches.length > 1) throw new BatchError("fiscal_duplicate_reference");
      let order = matches[0];
      if (!order) {
        if (held.attempted) throw new BatchError("fiscal_outcome_unknown");
        const contracts = await gateway.contracts();
        if (contracts.some(o => o.cabecalho?.nCodCli === payload.Cabecalho.nCodCli
          && !["90","99"].includes(o.cabecalho?.cCodSit)))
          throw new BatchError("fiscal_manual_contract_requires_review");
        if (orders.some(o => o.Cabecalho?.nCodCli === payload.Cabecalho.nCodCli
          && o.Cabecalho?.dDtPrevisao === payload.Cabecalho.dDtPrevisao
          && Math.round(o.Cabecalho?.nValorTotal * 100) === payment.amountCents))
          throw new BatchError("fiscal_manual_order_requires_review");
        await step("attempt"); // Persist BEFORE external mutation. Never blindly repeat.
        const response = await gateway.create(payload);
        if (String(response.cCodStatus) !== "0" || response.cCodIntOS !== payload.Cabecalho.cCodIntOS
          || !Number.isSafeInteger(response.nCodOS) || response.nCodOS <= 0)
          throw new BatchError("fiscal_outcome_unknown");
        order = await gateway.consult(response.nCodOS);
      }
      const id = verifyFiscalOrder(order, payload);
      await step("prepared", { p_order: id });
    } catch (e) {
      const code = e instanceof BatchError ? e.code : "fiscal_processing_not_confirmed";
      if (held) {
        try { await step("review", { p_code: code }); } catch { throw new PermanentJobError("fiscal_checkpoint_unavailable"); }
      }
      // Retrying reconciles before create, even when provider response/save was lost.
      if (["fiscal_provider_not_confirmed","fiscal_pagination_incomplete","fiscal_processing_not_confirmed",
        "fresh_preview_required","batch_storage_unavailable"].includes(code)) throw new Error("fiscal_retry_reconcile");
      throw new PermanentJobError(code);
    }
  };
}
export const handleOmieFiscalPreparation = makeOmieFiscalHandler();
