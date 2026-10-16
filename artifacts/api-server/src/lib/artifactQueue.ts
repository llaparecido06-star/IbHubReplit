import { randomUUID } from "node:crypto";
import { type SupabaseClient } from "@supabase/supabase-js";
import { config } from "./config.js";
import { createSupabaseClient } from "./supabase.js";
import { logger } from "./logger.js";

export type ArtifactStatus = "pending" | "running" | "completed" | "dead";
export interface ArtifactJob {
  id: string; type: string; payload: unknown; idempotency_key: string;
  status: ArtifactStatus; priority: number; attempts: number; max_attempts: number;
  available_at: string; lease_owner: string | null; lease_expires_at: string | null;
  last_error: string | null; created_at: string; updated_at: string; completed_at: string | null;
}
export class PermanentJobError extends Error {
  constructor(message: string) { super(message); this.name = "PermanentJobError"; }
}
type QueueClient = Pick<SupabaseClient, "rpc">;
const client = (): QueueClient => createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } }, "background");
const check = <T>(result: { data: T; error: unknown }): T => {
  if (result.error) throw result.error;
  return result.data;
};

export async function enqueueArtifact(input: { type: string; payload: unknown; idempotencyKey: string; priority?: number; maxAttempts?: number; availableAt?: string }, db: QueueClient = client()): Promise<ArtifactJob> {
  return check(await db.rpc("enqueue_artifact", { p_type: input.type, p_payload: input.payload, p_idempotency_key: input.idempotencyKey, p_priority: input.priority ?? 0, p_max_attempts: input.maxAttempts ?? 5, p_available_at: input.availableAt }));
}
let reportedLegacyClaim = false;
export async function claimArtifacts(owner: string, limit = 1, leaseSeconds = 300, db: QueueClient = client(), supportedTypes?: string[]): Promise<ArtifactJob[]> {
  const args = { p_owner: owner, p_limit: limit, p_lease_seconds: leaseSeconds };
  if (supportedTypes) {
    const result = await db.rpc("claim_supported_artifacts", { ...args, p_supported_types: supportedTypes });
    if (!result.error) return result.data ?? [];
    if (!["PGRST202", "42883"].includes(result.error.code)) throw result.error;
    if (!reportedLegacyClaim) {
      logger.warn("Typed queue claim is not installed; using legacy claims until migration v197 is applied");
      reportedLegacyClaim = true;
    }
  }
  return check(await db.rpc("claim_artifacts", args)) ?? [];
}
export async function completeArtifact(id: string, owner: string, db: QueueClient = client()): Promise<boolean> {
  return Boolean(check(await db.rpc("complete_artifact", { p_id: id, p_owner: owner })));
}
export async function renewArtifactLease(id: string, owner: string, leaseSeconds = 300, db: QueueClient = client()): Promise<boolean> {
  return Boolean(check(await db.rpc("renew_artifact_lease", { p_id: id, p_owner: owner, p_lease_seconds: leaseSeconds })));
}
export async function failArtifact(id: string, owner: string, error: string, dead = false, availableAt?: string, db: QueueClient = client()): Promise<boolean> {
  return Boolean(check(await db.rpc("fail_artifact", { p_id: id, p_owner: owner, p_error: error, p_dead: dead, p_available_at: availableAt })));
}

// Short names make the queue API convenient for producers and keep the RPC
// boundary hidden from callers.
export const enqueue = enqueueArtifact;
export const claim = claimArtifacts;
export const complete = completeArtifact;
export const fail = failArtifact;

export function retryDelay(attempt: number, baseMs = 1_000, capMs = 60_000, random = Math.random): number {
  const exponential = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.floor(exponential * (0.5 + random() * 0.5));
}

export type ArtifactHandler = (job: ArtifactJob) => Promise<void>;
export interface WorkerOptions { owner?: string; concurrency?: number; pollMs?: number; leaseSeconds?: number; handlers: Record<string, ArtifactHandler>; client?: QueueClient; signal?: AbortSignal; retryDelayMs?: (job: ArtifactJob) => number; }
function waitForPoll(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(done, ms);
    function done() { clearTimeout(timer); signal?.removeEventListener("abort", done); resolve(); }
    signal?.addEventListener("abort", done, { once: true });
  });
}
export async function runArtifactWorker(options: WorkerOptions): Promise<void> {
  const owner = options.owner ?? randomUUID(), concurrency = Math.max(1, options.concurrency ?? 1);
  const db = options.client ?? client(); let stopping = false;
  const stop = () => { stopping = true; };
  options.signal?.addEventListener("abort", stop, { once: true });
  try {
    while (!stopping) {
      const jobs = await claimArtifacts(owner, concurrency, options.leaseSeconds ?? 300, db, Object.keys(options.handlers));
      if (!jobs.length) { await waitForPoll(options.pollMs ?? 1_000, options.signal); continue; }
      await Promise.all(jobs.map(async job => {
        let leaseLost = false;
        const heartbeatMs = Math.max(1_000, Math.floor((options.leaseSeconds ?? 300) * 1000 / 3));
        const heartbeat = setInterval(() => {
          void renewArtifactLease(job.id, owner, options.leaseSeconds ?? 300, db).then(ok => {
            if (!ok) { leaseLost = true; logger.error({ jobId: job.id }, "artifact queue lease lost"); }
          }).catch(err => { leaseLost = true; logger.error({ err, jobId: job.id }, "artifact queue lease renewal failed"); });
        }, heartbeatMs);
        try {
          const handler = options.handlers[job.type];
          if (!handler) throw new PermanentJobError(`Unknown artifact job type: ${job.type}`);
          if (job.payload === null || job.payload === undefined) throw new PermanentJobError(`Malformed artifact job payload for ${job.type}`);
          await handler(job);
          if (!leaseLost) await completeArtifact(job.id, owner, db);
          else logger.error({ jobId: job.id }, "artifact queue job finished after lease loss");
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          const dead = err instanceof PermanentJobError || job.attempts >= job.max_attempts;
          try {
            await failArtifact(job.id, owner, message, dead, dead ? undefined : new Date(Date.now() + (options.retryDelayMs?.(job) ?? retryDelay(job.attempts))).toISOString(), db);
          } catch (failErr) {
            // A transient database failure must not terminate the worker or
            // prevent other claimed jobs from being processed.
            logger.error({ err: failErr, jobId: job.id }, "artifact queue failure update failed");
          }
          logger.error({ err, jobId: job.id, type: job.type }, "artifact queue job failed");
        } finally {
          clearInterval(heartbeat);
        }
      }));
      // Always yield to timers/signals, including when a test double or a
      // very fast database continuously returns work.
      await waitForPoll(0, options.signal);
    }
  } finally { options.signal?.removeEventListener("abort", stop); }
}