import type { ArtifactHandler, ArtifactJob } from "./artifactQueue.js";
import { handleOmieFiscalPreparation } from "./omieFiscalJobs.js";
import { OMIE_FISCAL_JOB } from "./omieFiscalModel.js";
import { OMIE_BATCH_JOB } from "./omieBatchModel.js";
import { handleOmieHistoricalBatch } from "./omieBatchJobs.js";
import { handleOmieAutomaticSale } from "./omieAutomationJobs.js";
import { OMIE_AUTO_JOB } from "./omieAutomationModel.js";
import { dailyUnlockJob } from "../jobs/dailyUnlock.js";
import { welcomeEmailSweepJob } from "../jobs/welcomeEmailSweep.js";
import { weeklyDigestJob } from "../jobs/weeklyDigest.js";
import { brevoSyncJob } from "../jobs/brevoSync.js";
import { marketAiConversationAuditJob } from "../jobs/marketAiConversationAudit.js";
import { handleExpoPushUser, handleExpoPushBroadcast, handleExpoReceiptCheck } from "./pushUtils.js";
import { handleWebPushUser } from "./webPushUtils.js";
import { EMAIL_JOB_TYPES, handleTransactionalEmail } from "./emailQueue.js";
import { cleanupDistributedRateLimits } from "./distributedRateLimit.js";
import { pageViewRetentionJob } from "../jobs/pageViewRetention.js";
import { logger } from "./logger.js";
import { presentationStorageCleanupJob } from "../jobs/presentationStorageCleanup.js";
import { handleAdminCrmEmail, CRM_EMAIL_JOB_TYPE } from "./adminCrmEmail.js";
import { handleRevenueCatDelivery, REVENUECAT_SYNC_JOB } from "./revenuecatDelivery.js";
import { GUEST_INVITATION_JOBS, guestInvitationHandler } from "./guestInvitationDelivery.js";
import { CORPORATE_INVITATION_JOBS, corporateInvitationHandler } from "./corporateInvitationDelivery.js";
import { CORPORATE_BENEFIT_JOBS, corporateBenefitHandler } from "./corporateBenefitDelivery.js";
import { applyCorporateCommercialJob } from "./corporateCommercialDelivery.js";
import { applyCorporateLifecycleJob } from "./corporateLifecycleDelivery.js";
import { PAID_JOURNEY_JOB, handlePaidSubscriberJourney } from "./paidSubscriberJourney.js";
import { CUSTOMER_COMMS_SCAN, CUSTOMER_COMMS_SEND, scanCustomerEngagement, sendCustomerCommunication } from "./customerComms.js";
import { OMIE_PREVIEW_JOB, OMIE_PREVIEW_RETENTION_JOB, handleOmiePreview, cleanupOmiePreviews } from "./omiePreviewJobs.js";

export const ARTIFACT_JOB_TYPES = {
  dailyUnlock: "dailyUnlockJob",
  welcomeEmailSweep: "welcomeEmailSweepJob",
  weeklyDigest: "weeklyDigestJob",
  brevoSync: "brevoSyncJob",
  marketAiAudit: "marketAiConversationAuditJob",
  expoPushUser: "expoPushUser",
  expoPushBroadcast: "expoPushBroadcast",
  expoReceiptCheck: "expoReceiptCheck",
  webPushUser: "webPushUser",
  transactionalEmail: EMAIL_JOB_TYPES.transactional,
  adminCrmEmail: CRM_EMAIL_JOB_TYPE,
  rateLimitCleanup: "rateLimitCleanupJob",
  pageViewRetention: "pageViewRetentionJob",
  presentationStorageCleanup: "presentationStorageCleanupJob",
} as const;

/** The queue payload is deliberately small; the jobs remain the source of truth. */
export const artifactHandlers: Record<string, ArtifactHandler> = {
  [OMIE_FISCAL_JOB]: handleOmieFiscalPreparation,
  [OMIE_PREVIEW_JOB]: handleOmiePreview,
  [OMIE_BATCH_JOB]: handleOmieHistoricalBatch,
  [OMIE_AUTO_JOB]: handleOmieAutomaticSale,
  [OMIE_PREVIEW_RETENTION_JOB]: async () => { await cleanupOmiePreviews(); },
  [PAID_JOURNEY_JOB]: handlePaidSubscriberJourney,
  [CUSTOMER_COMMS_SCAN]: scanCustomerEngagement,
  [CUSTOMER_COMMS_SEND]: sendCustomerCommunication,
  [CORPORATE_INVITATION_JOBS.email]: corporateInvitationHandler("email"),
  [CORPORATE_BENEFIT_JOBS.email]: corporateBenefitHandler("email"),
  [CORPORATE_BENEFIT_JOBS.expo]: corporateBenefitHandler("expo"),
  [CORPORATE_BENEFIT_JOBS.web]: corporateBenefitHandler("web"),
  corporateCommercialApply: applyCorporateCommercialJob,
  corporateLifecycleApply: applyCorporateLifecycleJob,
  [CORPORATE_INVITATION_JOBS.expo]: corporateInvitationHandler("expo"),
  [CORPORATE_INVITATION_JOBS.web]: corporateInvitationHandler("web"),
  [GUEST_INVITATION_JOBS.email]:guestInvitationHandler("email"),
  [GUEST_INVITATION_JOBS.expo]:guestInvitationHandler("expo"),
  [GUEST_INVITATION_JOBS.web]:guestInvitationHandler("web"),
  [REVENUECAT_SYNC_JOB]: handleRevenueCatDelivery,
  [ARTIFACT_JOB_TYPES.dailyUnlock]: async () => { await dailyUnlockJob(); },
  [ARTIFACT_JOB_TYPES.welcomeEmailSweep]: async () => { await welcomeEmailSweepJob(); },
  [ARTIFACT_JOB_TYPES.weeklyDigest]: async (job: ArtifactJob) => {
    const payload = job.payload as { scheduleWindow?: unknown };
    await weeklyDigestJob(typeof payload.scheduleWindow === "string" ? payload.scheduleWindow : undefined);
  },
  [ARTIFACT_JOB_TYPES.brevoSync]: async () => { await brevoSyncJob(); },
  [ARTIFACT_JOB_TYPES.marketAiAudit]: async (job: ArtifactJob) => {
    const payload = job.payload as { hours?: unknown };
    const hours = typeof payload.hours === "number" && Number.isFinite(payload.hours)
      ? payload.hours
      : 12;
    await marketAiConversationAuditJob(hours);
  },
  [ARTIFACT_JOB_TYPES.expoPushUser]: handleExpoPushUser,
  [ARTIFACT_JOB_TYPES.expoPushBroadcast]: handleExpoPushBroadcast,
  [ARTIFACT_JOB_TYPES.expoReceiptCheck]: handleExpoReceiptCheck,
  [ARTIFACT_JOB_TYPES.webPushUser]: handleWebPushUser,
  [ARTIFACT_JOB_TYPES.transactionalEmail]: handleTransactionalEmail,
  [ARTIFACT_JOB_TYPES.adminCrmEmail]: handleAdminCrmEmail,
  [ARTIFACT_JOB_TYPES.rateLimitCleanup]: async () => {
    let total = 0;
    let hasMore = false;
    for (let batch = 0; batch < 10; batch++) {
      const deleted = await cleanupDistributedRateLimits(1000);
      total += deleted;
      hasMore = deleted === 1000;
      if (!hasMore) break;
    }
    logger.info({ deleted: total, hasMore }, "distributed rate-limit cleanup completed");
  },
  [ARTIFACT_JOB_TYPES.pageViewRetention]: async () => {
    const deleted = await pageViewRetentionJob();
    logger.info({ deleted, retentionMonths: 13 }, "page-view retention cleanup completed");
  },
  [ARTIFACT_JOB_TYPES.presentationStorageCleanup]: presentationStorageCleanupJob,
};

// Named export kept explicit for callers that want to pass the registry
// directly to runArtifactWorker.
export const queueHandlers = artifactHandlers;

/**
 * Return an idempotency key for a UTC schedule window.  The cron expressions
 * are UTC expressions (their BRT times are documented at the call sites), so
 * this remains stable regardless of the host's local timezone.
 */
export function getScheduleIdempotencyKey(
  jobType: string,
  now: Date = new Date(),
  scheduleWindow?: string,
): string {
  if (jobType === ARTIFACT_JOB_TYPES.weeklyDigest && scheduleWindow) {
    return `schedule:${jobType}:${scheduleWindow}`;
  }
  const time = now.getTime();
  let windowMs: number;
  switch (jobType) {
    case ARTIFACT_JOB_TYPES.welcomeEmailSweep:
      windowMs = 10 * 60 * 1000;
      break;
    case ARTIFACT_JOB_TYPES.marketAiAudit:
      windowMs = 60 * 60 * 1000;
      break;
    case ARTIFACT_JOB_TYPES.weeklyDigest: {
      const weekStart = new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - ((now.getUTCDay() + 6) % 7),
      ));
      return `schedule:${jobType}:${weekStart.toISOString()}`;
    }
    default:
      windowMs = 24 * 60 * 60 * 1000;
  }
  const windowStart = new Date(Math.floor(time / windowMs) * windowMs);
  return `schedule:${jobType}:${windowStart.toISOString()}`;
}
