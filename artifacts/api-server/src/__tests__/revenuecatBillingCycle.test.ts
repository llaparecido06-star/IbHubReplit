import { describe, expect, it } from "vitest";
import { revenueCatBillingDay } from "../lib/revenuecatBillingCycle.js";

describe("verified Apple monthly credit anchor", () => {
  it("follows the store anniversary despite a daylight-saving hour change", () => {
    expect(revenueCatBillingDay({
      purchase_date: "2026-10-16T13:25:28Z", expires_date: "2026-11-16T14:25:28Z",
    })).toBe(16);
  });
  it.each([
    ["2027-01-31", "2027-02-28", "2026-12-31", 31],
    ["2027-02-28", "2027-03-31", "2026-12-31", 31],
    ["2028-01-30", "2028-02-29", "2027-12-30", 30],
    ["2028-02-29", "2028-03-30", "2027-12-30", 30],
    ["2026-10-20", "2026-11-20", "2026-08-16", 20],
  ])("keeps a clamped anniversary or a verified changed product cycle", (start, end, original, day) => {
    expect(revenueCatBillingDay({
      purchase_date: `${start}T13:00:00Z`, expires_date: `${end}T13:00:00Z`,
      original_purchase_date: `${original}T13:00:00Z`,
    })).toBe(day);
  });
  it("does not derive the anniversary from an unrelated grace deadline", () => {
    expect(revenueCatBillingDay({
      purchase_date: "2026-09-16T13:00:00Z", expires_date: "2026-10-16T13:00:00Z",
    })).toBe(16);
  });
  it.each([
    {}, { purchase_date: "invalid", expires_date: "2026-11-16" },
    { purchase_date: "2026-11-16", expires_date: "2026-10-16" },
    { purchase_date: "2026-10-16", expires_date: "2026-11-20" },
  ])("fails closed for missing or ambiguous store dates", value => {
    expect(() => revenueCatBillingDay(value)).toThrow(/billing cycle/);
  });
});
