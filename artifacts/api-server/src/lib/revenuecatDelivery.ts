import { PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { synchronizeRevenueCatSubscription } from "./revenuecatSubscription.js";

export const REVENUECAT_SYNC_JOB = "revenuecatSubscriptionSync";
export async function handleRevenueCatDelivery(job: ArtifactJob): Promise<void> {
  const payload = job.payload as { eventId?: unknown; userIds?: unknown };
  if (typeof payload?.eventId !== "string" || !payload.eventId || payload.eventId.length > 200
    || !Array.isArray(payload.userIds) || !payload.userIds.length || payload.userIds.length > 100
    || !payload.userIds.every(id => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new PermanentJobError("Invalid RevenueCat delivery payload");
  }
  for (const userId of new Set(payload.userIds as string[])) {
    await synchronizeRevenueCatSubscription(userId, payload.eventId);
  }
}
