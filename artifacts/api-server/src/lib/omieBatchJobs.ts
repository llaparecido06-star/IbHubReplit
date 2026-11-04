import { z } from "zod";
import { randomUUID } from "node:crypto";
import { buildOmiePreview, omiePreviewDb } from "./omiePreview.js";
import { PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { OMIE_BATCH_JOB, BatchError, assertCurrentPlan, type BatchRecord } from "./omieBatchModel.js";
import { batchRpc, type BatchDb } from "./omieBatchStore.js";
import { createFinanceGateway, type FinanceGateway } from "./omieFinanceGateway.js";
import { processOmieItem } from "./omieBatchProcessor.js";

export function makeOmieBatchHandler(deps: {
  db?: BatchDb; build?: typeof buildOmiePreview;
  gateway?: (current: Awaited<ReturnType<typeof buildOmiePreview>>) => FinanceGateway;
} = {}) {
  return async (job: ArtifactJob) => {
    const parsed = z.object({ batchId: z.string().uuid() }).strict().safeParse(job.payload);
    if (job.type !== OMIE_BATCH_JOB || !parsed.success || !job.lease_owner)
      throw new PermanentJobError("invalid_historical_batch_job");
    const db = deps.db ?? omiePreviewDb();
    const owner = randomUUID(); // A fencing token per invocation, not the shared worker UUID.
    // This independent, fenced lease remains valid even across duplicate queue jobs.
    let batch: BatchRecord | null;
    try {
      batch = await batchRpc(db, "omie_finance_claim", { p_batch: parsed.data.batchId, p_owner: owner });
    } catch { throw new PermanentJobError("historical_batch_claim_unavailable"); }
    if (!batch?.id) return;
    const owned = batch;
    const save = async (status: "processing" | "review" | "completed", code: string | null = null) => {
      const next = await batchRpc(db, "omie_finance_checkpoint", { p_batch: owned.id, p_owner: owner,
        p_items: owned.plan.items, p_status: status, p_code: code });
      if (!next?.id) throw new BatchError("checkpoint_not_confirmed");
    };
    try {
      // Read again from both providers and application DB, never trust a cached count or approval alone.
      const current = await (deps.build ?? buildOmiePreview)();
      assertCurrentPlan(owned.plan, current);
      const gateway = (deps.gateway ?? createFinanceGateway)(current);
      for (const item of owned.plan.items) {
        try { await processOmieItem(item, gateway, () => save("processing")); }
        catch (e) {
          item.checkpoint.errorCode = e instanceof BatchError ? e.code : "processing_not_confirmed";
          throw e;
        }
      }
      await save("completed");
    } catch (e) {
      const code = e instanceof BatchError ? e.code : "processing_not_confirmed";
      try { await save("review", code); }
      catch { throw new PermanentJobError("historical_batch_checkpoint_unavailable"); }
      if (owned.origin === "automatic") throw new BatchError(code);
      // Queue completion is not financial success. The durable batch remains in review.
    }
  };
}
export const handleOmieHistoricalBatch = makeOmieBatchHandler();
