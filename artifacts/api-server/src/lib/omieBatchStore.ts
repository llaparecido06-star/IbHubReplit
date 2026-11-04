import { omiePreviewDb } from "./omiePreview.js";
import { BatchError, type BatchRecord } from "./omieBatchModel.js";

export type BatchDb = ReturnType<typeof omiePreviewDb>;
const known = ["access_revoked", "request_conflict", "fresh_preview_required", "batch_not_found",
  "preview_changed", "already_approved_by_other_actor", "original_approver_required", "batch_busy",
  "lease_lost", "invalid_checkpoint", "immutable_plan_changed"];
known.push("automation_inactive", "automation_state_changed", "configuration_changed", "historical_payment",
  "event_not_found", "invalid_action", "invalid_event", "completion_not_proven");
known.push("webhook_configuration_requires_review");
known.push("fiscal_not_found", "fiscal_outcome_unknown");
export function batchDbError(error: { code?: string; message?: string } | null): never {
  if (error?.code === "23505") throw new BatchError("payment_already_reserved");
  const code = known.find(c => error?.message === c);
  if (code) throw new BatchError(code, ["access_revoked", "original_approver_required"].includes(code) ? 403 : 409);
  throw new BatchError("batch_storage_unavailable", 503);
}
export async function batchRpc(db: BatchDb, name: string, args: Record<string, unknown>) {
  const r = await db.rpc(name, args);
  if (r.error) batchDbError(r.error);
  return r.data as BatchRecord | null;
}
export async function readBatch(db: BatchDb, id: string): Promise<BatchRecord> {
  const r = await db.from("omie_finance_batches").select("*").eq("id", id).maybeSingle();
  if (r.error) batchDbError(r.error);
  if (!r.data) throw new BatchError("batch_not_found", 404);
  return r.data as BatchRecord;
}
