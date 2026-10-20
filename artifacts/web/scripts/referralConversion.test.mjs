import { test } from "node:test";
import assert from "node:assert/strict";
import { formatReferralConversionRate } from "../src/lib/referralConversion.ts";

for (const [registrations, visits, expected] of [
  [16, 109, "14.7%"],
  [27, 78, "34.6%"],
  [0, 109, "0.0%"],
  [0, 0, "0.0%"],
  [1, 1, "100.0%"],
  [1, 1000, "0.1%"],
]) {
  test(`${registrations} registrations / ${visits} visits displays ${expected}`, () => {
    // Match the existing HTTP contract: the API rounds to percentage points.
    const apiRate = visits > 0 ? Math.round((registrations / visits) * 1000) / 10 : 0;
    assert.equal(formatReferralConversionRate(apiRate), expected);
  });
}
