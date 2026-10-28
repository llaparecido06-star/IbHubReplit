import assert from "node:assert/strict";
import { test } from "node:test";
import { hasExistingLaunchSubscription } from "../src/lib/launchSubscriptionGuard.ts";

test("free and courtesy access are not evidence of paid subscription", () => {
  assert.equal(hasExistingLaunchSubscription(null), false);
  assert.equal(hasExistingLaunchSubscription({}), false);
  assert.equal(hasExistingLaunchSubscription({ plan: "executivo", courtesy_until: "2099-01-01" }), false);
});

test("open provider subscriptions cannot be duplicated, including RevenueCat status", () => {
  for (const status of ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"]) {
    assert.equal(hasExistingLaunchSubscription({ stripe_subscription_status: status }), true);
  }
  assert.equal(hasExistingLaunchSubscription({ stripe_subscription_id: "existing" }), true);
  assert.equal(hasExistingLaunchSubscription({ stripe_subscription_id: "existing", stripe_subscription_status: "canceled" }), false);
});

test("annual access is blocked only while valid", () => {
  assert.equal(hasExistingLaunchSubscription({ annual_plan_expires_at: "2026-11-01" }, Date.parse("2026-10-28")), true);
  assert.equal(hasExistingLaunchSubscription({ annual_plan_expires_at: "2026-10-01" }, Date.parse("2026-10-28")), false);
});
