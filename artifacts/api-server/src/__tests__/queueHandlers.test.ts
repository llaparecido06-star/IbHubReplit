import { describe, expect, it } from "vitest";
import {
  ARTIFACT_JOB_TYPES,
  artifactHandlers,
  getScheduleIdempotencyKey,
} from "../lib/queueHandlers.js";

describe("scheduled artifact jobs", () => {
  it("uses UTC schedule windows independent of the local timezone", () => {
    const date = new Date("2026-01-05T11:17:32.000Z");
    expect(getScheduleIdempotencyKey(ARTIFACT_JOB_TYPES.dailyUnlock, date))
      .toBe("schedule:dailyUnlockJob:2026-01-05T00:00:00.000Z");
    expect(getScheduleIdempotencyKey(ARTIFACT_JOB_TYPES.welcomeEmailSweep, date))
      .toBe("schedule:welcomeEmailSweepJob:2026-01-05T11:10:00.000Z");
    expect(getScheduleIdempotencyKey(ARTIFACT_JOB_TYPES.marketAiAudit, date))
      .toBe("schedule:marketAiConversationAuditJob:2026-01-05T11:00:00.000Z");
  });

  it("registers every scheduled job handler", () => {
    expect(Object.keys(artifactHandlers)).toEqual(expect.arrayContaining([
      ARTIFACT_JOB_TYPES.brevoSync,
      ARTIFACT_JOB_TYPES.dailyUnlock,
      ARTIFACT_JOB_TYPES.marketAiAudit,
      ARTIFACT_JOB_TYPES.weeklyDigest,
      ARTIFACT_JOB_TYPES.welcomeEmailSweep,
      ARTIFACT_JOB_TYPES.rateLimitCleanup,
      ARTIFACT_JOB_TYPES.pageViewRetention,
    ]));
  });
});