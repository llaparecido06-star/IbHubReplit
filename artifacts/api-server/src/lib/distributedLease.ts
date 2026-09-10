import { type SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseClient as createClient } from "./supabase.js";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import { logger } from "./logger.js";

type LeaseClient = Pick<SupabaseClient, "rpc">;

export interface DistributedLeaseOptions {
  /** Lease duration in seconds. The default is deliberately conservative. */
  leaseSeconds?: number;
  /** Injectable client for focused tests. Production uses the service-role client. */
  client?: LeaseClient;
  /** Injectable owner token for deterministic tests. */
  ownerToken?: string;
}

function productionClient(): LeaseClient {
  return createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function rpcSucceeded(data: unknown): boolean {
  if (typeof data === "boolean") return data;
  if (Array.isArray(data) && data.length > 0) return rpcSucceeded(data[0]);
  if (data && typeof data === "object") {
    const value = (data as Record<string, unknown>).acquired ??
      (data as Record<string, unknown>).renewed ??
      (data as Record<string, unknown>).released ??
      (data as Record<string, unknown>).success;
    return value === true;
  }
  return false;
}

/**
 * Runs a scheduled job only while it owns a database lease. The heartbeat is
 * intentionally independent of the job promise, so long-running jobs retain
 * their lease. Release is conditional on the owner token in the database.
 */
export async function runWithDistributedLease(
  jobName: string,
  job: () => Promise<unknown>,
  options: DistributedLeaseOptions = {},
): Promise<boolean> {
  const leaseSeconds = options.leaseSeconds ?? 300;
  const ownerToken = options.ownerToken ?? randomUUID();
  const client = options.client ?? productionClient();

  const { data: acquired, error: acquireError } = await client.rpc("acquire_cron_job_lease", {
    p_job_name: jobName,
    p_owner_token: ownerToken,
    p_lease_seconds: leaseSeconds,
  });
  if (acquireError) {
    logger.error({ err: acquireError, jobName }, "scheduled job lease acquisition failed");
    return false;
  }
  if (!rpcSucceeded(acquired)) {
    logger.info({ jobName }, "scheduled job skipped (lease held by another instance)");
    return false;
  }

  logger.info({ jobName }, "scheduled job lease acquired");
  let lost = false;
  const heartbeatMs = Math.max(1_000, Math.floor(leaseSeconds * 1000 / 3));
  const heartbeat = setInterval(() => {
    void (async () => {
      try {
        const { data, error } = await client.rpc("renew_cron_job_lease", {
          p_job_name: jobName,
          p_owner_token: ownerToken,
          p_lease_seconds: leaseSeconds,
        });
        if (!error && rpcSucceeded(data)) return;
        lost = true;
        logger.error({ err: error, jobName }, "scheduled job lease lost");
      } catch (err) {
        lost = true;
        logger.error({ err, jobName }, "scheduled job lease heartbeat failed");
      }
    })();
  }, heartbeatMs);

  try {
    await job();
    if (lost) logger.error({ jobName }, "scheduled job completed after losing lease");
    return true;
  } catch (err) {
    logger.error({ err, jobName }, "scheduled job failed");
    throw err;
  } finally {
    clearInterval(heartbeat);
    const { data: released, error: releaseError } = await client.rpc("release_cron_job_lease", {
      p_job_name: jobName,
      p_owner_token: ownerToken,
    });
    if (releaseError || !rpcSucceeded(released)) {
      logger.error({ err: releaseError, jobName }, "scheduled job lease release failed");
    }
  }
}