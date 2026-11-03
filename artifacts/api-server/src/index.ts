import app from "./app";
import type { Server } from "node:http";
import type { ScheduledTask } from "node-cron";
import { logger } from "./lib/logger";
import cron from "node-cron";
import { enqueueArtifact, runArtifactWorker, retryDelay } from "./lib/artifactQueue.js";
import { REVENUECAT_SYNC_JOB } from "./lib/revenuecatDelivery.js";
import { PAID_JOURNEY_JOB, paidJourneyRetryDelay } from "./lib/paidSubscriberJourney.js";
import { CUSTOMER_COMMS_SCAN, CUSTOMER_COMMS_SEND } from "./lib/customerComms.js";
import { OMIE_PREVIEW_RETENTION_JOB } from "./lib/omiePreviewJobs.js";
import { afterBrazilBusinessDays } from "./lib/brazilBusinessDays.js";
import { artifactHandlers, ARTIFACT_JOB_TYPES, getScheduleIdempotencyKey } from "./lib/queueHandlers.js";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server: Server = app.listen(port, () => {

  logger.info({ port }, "Server listening");

  const workerAbort = new AbortController();
  const scheduledTasks: ScheduledTask[] = [];
  let workerPromise: Promise<void> | undefined;
  let shuttingDown = false;
  workerPromise = runArtifactWorker({
    concurrency: 2,
    pollMs: 10_000,
    leaseSeconds: 15 * 60,
    handlers: artifactHandlers,
    retryDelayMs: job => job.type === REVENUECAT_SYNC_JOB
      ? retryDelay(job.attempts, 30_000, 3_600_000)
      : job.type === PAID_JOURNEY_JOB ? paidJourneyRetryDelay(job)
      : job.type === CUSTOMER_COMMS_SEND ? Math.max(60_000, Date.parse(afterBrazilBusinessDays(new Date(), 1)) - Date.now())
      : retryDelay(job.attempts),
    signal: workerAbort.signal,
  }).catch((err) => {
    if (!workerAbort.signal.aborted) logger.error({ err }, "artifact queue worker stopped unexpectedly");
  });

  const enqueueScheduled = (
    jobType: string,
    payload: unknown = {},
    now = new Date(),
  ): Promise<unknown> => {
    const scheduleWindow = jobType === ARTIFACT_JOB_TYPES.weeklyDigest
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7))).toISOString()
      : undefined;
    const idempotencyKey = getScheduleIdempotencyKey(jobType, now, scheduleWindow);
    return (async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= 10; attempt++) {
        try {
          return await enqueueArtifact({
            type: jobType,
            payload: scheduleWindow ? { ...((payload ?? {}) as object), scheduleWindow } : payload,
            idempotencyKey,
          });
        } catch (err) {
          lastError = err;
          logger.error({ err, jobType, idempotencyKey, attempt }, "scheduled artifact enqueue attempt failed");
          if (attempt < 10) {
            await new Promise(resolve => setTimeout(resolve, Math.min(30_000, 1_000 * 2 ** (attempt - 1))));
          }
        }
      }
      throw lastError;
    })();
  };

  const schedule = (jobType: string, payload?: unknown) => {
    void enqueueScheduled(jobType, payload).catch((err) => {
      logger.fatal({ err, jobType }, "scheduled artifact could not be persisted after retries");
    });
  };

  // Schedule daily unlock job at 08:00 BRT (UTC-3 = 11:00 UTC)
  scheduledTasks.push(cron.schedule("0 11 * * *", () => schedule(ARTIFACT_JOB_TYPES.dailyUnlock), { timezone: "UTC" }));

  logger.info("Daily unlock cron scheduled at 08:00 BRT (11:00 UTC)");

  // Welcome-email sweep: every 10 minutes, catch any user whose Supabase
  // Auth confirmation hasn't been welcomed yet.
  scheduledTasks.push(cron.schedule("*/10 * * * *", () => schedule(ARTIFACT_JOB_TYPES.welcomeEmailSweep), { timezone: "UTC" }));

  logger.info("Welcome email sweep cron scheduled every 10 minutes");

  // Weekly digest: Mondays at 09:00 BRT (UTC-3 = 12:00 UTC)
  scheduledTasks.push(cron.schedule("0 12 * * 1", () => schedule(ARTIFACT_JOB_TYPES.weeklyDigest), { timezone: "UTC" }));

  logger.info("Weekly digest cron scheduled for Mondays at 09:00 BRT (12:00 UTC)");
  scheduledTasks.push(cron.schedule("10 12 * * 1-5", () => schedule(CUSTOMER_COMMS_SCAN), { timezone: "UTC" }));

  // Brevo contact sync: daily at 03:00 BRT (UTC-3 = 06:00 UTC)
  scheduledTasks.push(cron.schedule("0 6 * * *", () => schedule(ARTIFACT_JOB_TYPES.brevoSync), { timezone: "UTC" }));

  logger.info("Brevo sync cron scheduled daily at 03:00 BRT (06:00 UTC)");

  scheduledTasks.push(cron.schedule("30 5 * * *", () => schedule(ARTIFACT_JOB_TYPES.rateLimitCleanup), { timezone: "UTC" }));
  logger.info("Rate-limit cleanup scheduled daily at 05:30 UTC");

  scheduledTasks.push(cron.schedule("45 5 * * *", () => schedule(ARTIFACT_JOB_TYPES.pageViewRetention), { timezone: "UTC" }));
  scheduledTasks.push(cron.schedule("40 5 * * *", () => schedule(OMIE_PREVIEW_RETENTION_JOB), { timezone: "UTC" }));
  schedule(OMIE_PREVIEW_RETENTION_JOB);
  logger.info("Page-view retention cleanup scheduled daily at 05:45 UTC");

  scheduledTasks.push(cron.schedule("17 * * * *", () => schedule(ARTIFACT_JOB_TYPES.marketAiAudit, { hours: 12 }), { timezone: "UTC" }));
  schedule(ARTIFACT_JOB_TYPES.marketAiAudit, { hours: 12 });
  logger.info("Market AI conversation audit scheduled hourly");

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Shutting down API server");
    for (const task of scheduledTasks) task.stop();
    workerAbort.abort();
    const closePromise = new Promise<void>((resolve) => server.close(() => resolve()));
    let timeoutHandle: NodeJS.Timeout | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timeoutHandle = setTimeout(() => resolve("timeout"), 10_000);
    });
    const result = await Promise.race([
      Promise.all([workerPromise ?? Promise.resolve(), closePromise]).then(() => "done" as const),
      timeout,
    ]);
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (result === "timeout") {
      logger.error("API shutdown timed out");
      process.exit(1);
    }
  };
  process.once("SIGTERM", () => { void shutdown(); });
  process.once("SIGINT", () => { void shutdown(); });
});
server.requestTimeout = 90 * 60 * 1000;
