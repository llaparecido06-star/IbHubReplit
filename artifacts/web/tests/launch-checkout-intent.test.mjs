import assert from "node:assert/strict";
import { test } from "node:test";
import { saveLaunchCheckoutIntent, readLaunchCheckoutIntent, consumeLaunchCheckoutIntent, launchCheckoutReturnPath } from "../src/lib/launchCheckoutIntent.ts";

const storage = () => {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
};

test("explicit selected plan survives login and is consumed only once", () => {
  const s = storage();
  assert.equal(readLaunchCheckoutIntent(s), null);
  saveLaunchCheckoutIntent(s, "empresa");
  assert.equal(launchCheckoutReturnPath(s), "/lancamento?plano=empresa");
  assert.equal(consumeLaunchCheckoutIntent(s), "empresa");
  assert.equal(consumeLaunchCheckoutIntent(s), null);
  assert.equal(launchCheckoutReturnPath(s), null);
});

test("expired, future and malformed intentions never open checkout", () => {
  const s = storage();
  saveLaunchCheckoutIntent(s, "starter", 100);
  assert.equal(readLaunchCheckoutIntent(s, 100 + 30 * 60 * 1000 + 1), null);
  saveLaunchCheckoutIntent(s, "starter", 100);
  assert.equal(readLaunchCheckoutIntent(s, 99), null);
  s.setItem("ibhub_launch_checkout_intent", "{bad");
  assert.equal(readLaunchCheckoutIntent(s), null);
  s.setItem("ibhub_launch_checkout_intent", JSON.stringify({ plan: "invalid", createdAt: Date.now() }));
  assert.equal(readLaunchCheckoutIntent(s), null);
});

test("new explicit selection replaces the previous plan; invalid plans rejected", () => {
  const s = storage();
  saveLaunchCheckoutIntent(s, "starter");
  saveLaunchCheckoutIntent(s, "basico");
  assert.equal(consumeLaunchCheckoutIntent(s), "basico");
  assert.throws(() => saveLaunchCheckoutIntent(s, "invalid"));
});
