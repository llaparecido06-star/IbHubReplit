import { describe, expect, it } from "vitest";
import {
  currentIaPeriodStart,
  getSaoPauloIaPeriodKey,
  resetIaMonthlyBalance,
  shouldResetFreeIaPeriod,
} from "../lib/creditUtils.js";

describe("free Market AI monthly credits", () => {
  it("uses the São Paulo civil month at the renewal boundary", () => {
    expect(getSaoPauloIaPeriodKey(new Date("2026-08-01T02:59:59.000Z"))).toBe("2026-07");
    expect(getSaoPauloIaPeriodKey(new Date("2026-08-01T03:00:00.000Z"))).toBe("2026-08");
    expect(currentIaPeriodStart(new Date("2026-08-01T03:00:00.000Z"))).toBe("2026-08-01T00:00:00-03:00");
  });

  it("detects a previous free cycle without treating a current row as stale", () => {
    const now = new Date("2026-08-15T12:00:00.000Z");
    expect(shouldResetFreeIaPeriod("2026-07-01T00:00:00.000Z", now)).toBe(true);
    expect(shouldResetFreeIaPeriod("2026-08-01T00:00:00.000Z", now)).toBe(false);
  });

  it("replaces only the monthly portion and carries purchased credits", () => {
    expect(resetIaMonthlyBalance({
      currentRemaining: 2,
      oneTimeCredits: 20,
      monthlyCredits: 5,
    })).toEqual({ credits_remaining: 25, credits_total: 5 });
  });
});