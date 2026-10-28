import Stripe from "stripe";
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyStripeWebhook } from "../lib/stripeAccounts";

const oldSecret = "whsec_legacy_fixture_only";
const newSecret = "whsec_new_fixture_only";
const payload = JSON.stringify({
  id: "evt_snapshot_fixture", object: "event", type: "billing_portal.configuration.updated",
  api_version: "2026-09-30.endive", livemode: true,
  data: { object: { id: "bpc_fixture", object: "billing_portal.configuration", active: true } },
});
function setup() {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture_legacy");
  vi.stubEnv("STRIPE_NEW_SECRET_KEY", "sk_test_fixture_new");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", oldSecret);
  vi.stubEnv("STRIPE_NEW_WEBHOOK_SECRET", newSecret);
  vi.stubEnv("STRIPE_DUAL_ACCOUNT_READY", "true");
}
function sign(secret: string, value = payload, timestamp = Math.floor(Date.now()/1000)) {
  const digest = createHmac("sha256", secret).update(`${timestamp}.${value}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}
afterEach(() => { vi.unstubAllEnvs(); });
describe("real SDK signature verification with fixture-only secrets", () => {
  it("accepts the Endive snapshot envelope without treating its API version as authentication", () => {
    setup();
    const verified = verifyStripeWebhook(Buffer.from(payload), sign(newSecret));
    expect(verified.account).toBe("new");
    expect(verified.event.api_version).toBe("2026-09-30.endive");
    expect(verified.event.data.object.object).toBe("billing_portal.configuration");
  });
  it("keeps the old merchant signature working independently", () => {
    setup();
    expect(verifyStripeWebhook(Buffer.from(payload), sign(oldSecret)).account).toBe("legacy");
  });
  it("rejects tampering and expired signatures", () => {
    setup();
    expect(() => verifyStripeWebhook(Buffer.from(payload + " "), sign(newSecret))).toThrow();
    expect(() => verifyStripeWebhook(Buffer.from(payload), sign(newSecret, payload, Math.floor(Date.now()/1000)-600))).toThrow();
  });
  it("does not accept the new account before recognition is enabled", () => {
    setup(); vi.stubEnv("STRIPE_DUAL_ACCOUNT_READY", "false");
    expect(() => verifyStripeWebhook(Buffer.from(payload), sign(newSecret))).toThrow();
    expect(verifyStripeWebhook(Buffer.from(payload), sign(oldSecret)).account).toBe("legacy");
  });
  it("rejects Connect payloads and shared secrets", () => {
    setup();
    const connect = JSON.stringify({ ...JSON.parse(payload), account: "acct_fixture_connect" });
    expect(() => verifyStripeWebhook(Buffer.from(connect), sign(newSecret, connect))).toThrow();
    vi.stubEnv("STRIPE_NEW_WEBHOOK_SECRET", oldSecret);
    expect(() => verifyStripeWebhook(Buffer.from(payload), sign(oldSecret))).toThrow();
  });
});
