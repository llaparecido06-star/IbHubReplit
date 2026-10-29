import { test } from "node:test";
import assert from "node:assert/strict";
import { recoveryPatch } from "./recoverPaidStripeActivations.mjs";
const future = Math.floor(Date.now() / 1000) + 86400 * 20;
const profile = { id: "fixture-user", plan: "gratuito", stripe_new_customer_id: "cus_fixture" };
const candidate = { plan: "professional",
  invoice: { status: "paid", amount_paid: 12499, customer: "cus_fixture", parent: { subscription_details: { subscription: "sub_fixture" } } },
  subscription: { id: "sub_fixture", status: "active", customer: "cus_fixture", billing_cycle_anchor: 1793229719, items: { data: [{ current_period_end: future }] } },
  session: { mode: "subscription", payment_status: "paid", customer: "cus_fixture", subscription: "sub_fixture", metadata: { supabase_user_id: "fixture-user" } } };
test("patch uses provider period and selected plan without changing customer or overrides", () => {
  const patch = recoveryPatch(profile, candidate);
  assert.equal(patch.expiry, new Date(future * 1000).toISOString());
  assert.equal(patch.plan, "professional");
  assert.equal(patch.account, "new");
  assert.equal("reveal_credits_override" in patch, false);
});
test("matching previously activated subscription is safe to verify again", () => {
  assert.equal(recoveryPatch({ ...profile, plan: "professional", stripe_subscription_id: "sub_fixture", stripe_subscription_account: "new" }, candidate).subscriptionId, "sub_fixture");
});
test("cannot overwrite another individual subscription", () => {
  assert.throws(() => recoveryPatch({ ...profile, stripe_subscription_id: "sub_another" }, candidate), /Another subscription/);
});
test("cannot grant against the wrong authenticated linkage", () => {
  assert.throws(() => recoveryPatch({ ...profile, id: "another-fixture-user" }, candidate), /identity mismatch/);
  assert.throws(() => recoveryPatch({ ...profile, stripe_new_customer_id: "cus_another" }, candidate), /identity mismatch/);
});
test("rejects unpaid invoice and inactive provider subscription", () => {
  assert.throws(() => recoveryPatch(profile, { ...candidate, invoice: { ...candidate.invoice, status: "open" } }), /Unpaid/);
  assert.throws(() => recoveryPatch(profile, { ...candidate, subscription: { ...candidate.subscription, status: "canceled" } }), /inactive/);
});
test("does not treat a renewal as a new validity period or grant expired access", () => {
  assert.throws(() => recoveryPatch(profile, { ...candidate, subscription: { ...candidate.subscription, items: { data: [{ current_period_end: 1 }] } } }), /Invalid provider period/);
});
