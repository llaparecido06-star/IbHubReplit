import { z } from "zod";
import { PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { autoRpc, readAutoCase, readAutoControl, resolveAutomaticCharge, verifyAutomaticDestination } from "./omieAutomation.js";
import { assertNewCapturedPayment, automaticPlan, automaticRetryable, OMIE_AUTO_JOB, type AutoCase } from "./omieAutomationModel.js";
import { BatchError, assertPreviewUsable, fingerprintPlan, OMIE_BATCH_JOB, type BatchPlan } from "./omieBatchModel.js";
import { readBatch, batchDbError, type BatchDb } from "./omieBatchStore.js";
import { buildOmiePreview, omiePreviewDb } from "./omiePreview.js";
import { makeOmieBatchHandler } from "./omieBatchJobs.js";

export function makeOmieAutomaticHandler(deps: {
  db?: BatchDb; resolve?: typeof resolveAutomaticCharge; build?: typeof buildOmiePreview;
  execute?: ReturnType<typeof makeOmieBatchHandler>;
  verifyDestination?: typeof verifyAutomaticDestination;
} = {}) {
  return async (job: ArtifactJob) => {
    const p = z.object({ eventId: z.string().uuid() }).strict().safeParse(job.payload);
    if (!p.success || job.type !== OMIE_AUTO_JOB || !job.lease_owner) throw new PermanentJobError("invalid_automatic_finance_job");
    const db = deps.db ?? omiePreviewDb();
    let paymentId: string | undefined;
    const progress = (status: AutoCase["status"], code: string | null = null) =>
      autoRpc(db, "omie_automation_progress", { p_event: p.data.eventId, p_status: status, p_code: code,
        p_payment: paymentId ?? null });
    try {
      const [control, e] = await Promise.all([readAutoControl(db), readAutoCase(db, p.data.eventId)]);
      if (["completed", "historical"].includes(e.status)) return;
      if (control.mode !== "active" || control.epoch !== e.epoch) { await progress("held", "automation_inactive"); return; }
      if (!control.webhook) throw new BatchError("webhook_configuration_requires_review");
      await (deps.verifyDestination ?? verifyAutomaticDestination)(control.webhook);
      const charge = await (deps.resolve ?? resolveAutomaticCharge)(e);
      paymentId = charge.id;
      if (e.event_type === "charge.refunded" || e.event_type.startsWith("charge.dispute."))
        throw new BatchError("refund_or_dispute_requires_review");
      assertNewCapturedPayment(charge, control.cutoff!);
      const build = () => (deps.build ?? buildOmiePreview)({ paymentId: charge.id });
      const current = await build();
      assertPreviewUsable(current);
      const ledger = await db.from("omie_finance_payments").select("batch_id")
        .eq("merchant_id", current.financialContext!.merchantId)
        .eq("company_fingerprint", current.financialContext!.companyFingerprint).eq("payment_id", charge.id).maybeSingle();
      if (ledger.error) batchDbError(ledger.error);
      let plan: BatchPlan;
      if (ledger.data?.batch_id) {
        const prior = await readBatch(db, ledger.data.batch_id);
        plan = { ...prior.plan, items: prior.plan.items.filter(i => i.payment.paymentId === charge.id) };
      } else plan = automaticPlan(current, charge.id);
      const prepared = await autoRpc<AutoCase>(db, "omie_automation_prepare", {
        p_event: e.id, p_plan: plan, p_fingerprint: fingerprintPlan(plan), p_paid: new Date(charge.created * 1000).toISOString(),
      });
      if (prepared.status === "completed" || prepared.status === "review") return;
      if (!prepared.batch_id) throw new BatchError("checkpoint_not_confirmed");
      const execute = deps.execute ?? makeOmieBatchHandler({ db, build });
      await execute({ ...job, type: OMIE_BATCH_JOB, payload: { batchId: prepared.batch_id } });
      const result = await readBatch(db, prepared.batch_id);
      if (result.status !== "completed") throw new BatchError("batch_busy");
      await progress("completed");
    } catch (err) {
      const code = err instanceof BatchError ? err.code : "provider_read_unavailable";
      if (code === "automation_inactive") { await progress("held", code); return; }
      if (code === "historical_payment") { await progress("historical", code); return; }
      if (automaticRetryable(code)) {
        const last = job.attempts >= job.max_attempts;
        await progress(last ? "dead" : "retry", code);
        if (last) throw new PermanentJobError(code);
        throw new Error(code); // Queue owns bounded exponential retry; no raw provider detail.
      }
      await progress("review", code);
    }
  };
}
export const handleOmieAutomaticSale = makeOmieAutomaticHandler();
