import { createSupabaseClient } from "../lib/supabase.js";
import { PermanentJobError, type ArtifactJob } from "../lib/artifactQueue.js";

const BUCKETS = new Set(["presentation-slides", "presentation-covers"]);
const client = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } }, "upload");

export type PresentationStorageCleanupPayload = { bucket: "presentation-slides" | "presentation-covers"; paths: string[] };

export function validatePresentationStorageCleanupPayload(value: unknown): PresentationStorageCleanupPayload {
  const p = value as Partial<PresentationStorageCleanupPayload> | null;
  if (!p || typeof p.bucket !== "string" || !BUCKETS.has(p.bucket) || !Array.isArray(p.paths) || p.paths.length < 1 || p.paths.length > 100 ||
      p.paths.some((x) => typeof x !== "string" || x.length < 1 || x.length > 512 || x.startsWith("/") || x.includes(".."))) {
    throw new PermanentJobError("Invalid presentation storage cleanup payload");
  }
  return { bucket: p.bucket as PresentationStorageCleanupPayload["bucket"], paths: p.paths };
}

export async function presentationStorageCleanupJob(job: ArtifactJob): Promise<void> {
  const payload = validatePresentationStorageCleanupPayload(job.payload);
  const { error } = await client.storage.from(payload.bucket).remove(payload.paths);
  if (error) throw new Error(`Presentation storage cleanup failed: ${error.message}`);
}