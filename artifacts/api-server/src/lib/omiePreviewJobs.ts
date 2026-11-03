import { z } from "zod";
import { PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { buildOmiePreview, omiePreviewDb } from "./omiePreview.js";
import type { OmiePreview, OmiePreviewResult } from "./omiePreviewTypes.js";

export const OMIE_PREVIEW_JOB = "omieFinancialReadOnlyPreview";
export const OMIE_PREVIEW_RETENTION_JOB = "omieFinancialPreviewRetention";
export const OMIE_PREVIEW_TTL_MS = 24 * 60 * 60_000;
const payloadSchema = z.object({ requestedBy: z.string().uuid(), requestId: z.string().uuid() });
type StoredPayload = z.infer<typeof payloadSchema> & { result?: OmiePreviewResult; errorCode?: string };
type PreviewJobRow = Pick<ArtifactJob, "id" | "status" | "created_at" | "payload">;

export function previewDto(job: PreviewJobRow, now = Date.now()): OmiePreview {
  const created = new Date(job.created_at).getTime();
  const expired = !Number.isFinite(created) || created + OMIE_PREVIEW_TTL_MS <= now;
  const payload = job.payload as StoredPayload | null;
  const failed = job.status === "dead" || Boolean(payload?.errorCode) || (job.status === "completed" && !payload?.result);
  return {
    id: job.id, created_at: job.created_at,
    expires_at: new Date(Number.isFinite(created) ? created + OMIE_PREVIEW_TTL_MS : 0).toISOString(),
    status: expired ? "expired" : failed ? "failed" : job.status === "completed" ? "ready" : job.status === "running" ? "running" : "queued",
    result: !expired && !failed && job.status === "completed" ? payload?.result ?? null : null,
    // No queue last_error or SDK exception text ever crosses the API.
    error_code: expired ? "preview_expired" : failed ? "preview_failed" : null,
  };
}
type JobDb = ReturnType<typeof omiePreviewDb>;
export async function cleanupOmiePreviews(db: JobDb = omiePreviewDb(), now = Date.now()): Promise<void> {
  const { error } = await db.from("artifact_queue").delete()
    .eq("type", OMIE_PREVIEW_JOB).in("status", ["completed", "dead"])
    .lt("created_at", new Date(now - OMIE_PREVIEW_TTL_MS).toISOString());
  if (error) throw new Error("omie_preview_retention_unavailable");
}
async function permissionStillValid(actor: string, db: JobDb): Promise<boolean> {
  const profile = await db.from("profiles").select("is_admin").eq("id", actor).maybeSingle();
  if (profile.error) throw new Error("omie_preview_permission_unavailable");
  if (!profile.data) return false;
  if (profile.data.is_admin) return true;
  const assignments = await db.from("admin_user_roles").select("role_id").eq("user_id", actor);
  if (assignments.error) throw new Error("omie_preview_permission_unavailable");
  const ids = (assignments.data ?? []).map(a => a.role_id);
  if (!ids.length) return false;
  const permissions = await db.from("admin_role_permissions").select("permission_key").in("role_id", ids)
    .eq("permission_key", "finance.read").limit(1);
  if (permissions.error) throw new Error("omie_preview_permission_unavailable");
  return Boolean(permissions.data?.length);
}
interface HandlerDependencies {
  db?: JobDb;
  build?: typeof buildOmiePreview;
  canRead?: (actor: string, db: JobDb) => Promise<boolean>;
}
export function makeOmiePreviewHandler(deps: HandlerDependencies = {}) {
  return async function handle(job: ArtifactJob): Promise<void> {
    if (job.type !== OMIE_PREVIEW_JOB) throw new PermanentJobError("invalid_omie_preview_type");
    const parsed = payloadSchema.safeParse(job.payload);
    if (!parsed.success) throw new PermanentJobError("invalid_omie_preview_request");
    if (!job.lease_owner) throw new PermanentJobError("omie_preview_lease_missing");
    const db = deps.db ?? omiePreviewDb();
    const payload: StoredPayload = parsed.data;
    if (previewDto(job).status === "expired") payload.errorCode = "preview_expired";
    else {
      try {
        if (!await (deps.canRead ?? permissionStillValid)(payload.requestedBy, db)) payload.errorCode = "access_revoked";
        else payload.result = await (deps.build ?? buildOmiePreview)();
      } catch {
        // Do not propagate provider/DB error bodies into the queue's error log.
        payload.errorCode = "preview_failed";
      }
    }
    const saved = await db.from("artifact_queue").update({ payload })
      .eq("id", job.id).eq("type", OMIE_PREVIEW_JOB).eq("status", "running")
      .eq("lease_owner", job.lease_owner).select("id").maybeSingle();
    if (saved.error || !saved.data) throw new PermanentJobError("omie_preview_persistence_unavailable");
  };
}
export const handleOmiePreview = makeOmiePreviewHandler();
