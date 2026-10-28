import test from "node:test";
import assert from "node:assert/strict";
import { readLaunchReferral, launchCouponForReferral, readLaunchCoupon, saveLaunchCoupon } from "../src/lib/launchReferral.ts";
function storage() {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) };
}
test("referral survives sign-in, accepts only bounded codes and expires", () => {
  const s = storage();
  assert.equal(readLaunchReferral(s, "?ref=Bruno", 1000), "bruno");
  assert.equal(readLaunchReferral(s, "?plano=basico", 2000), "bruno");
  assert.equal(readLaunchReferral(s, "", 31 * 86400000), undefined);
  assert.equal(readLaunchReferral(s, "?ref=%3Cscript%3E", 1), undefined);
});
test("a link still works with disabled storage", () => {
  const s = { getItem() { throw Error("blocked"); }, setItem() { throw Error("blocked"); } };
  assert.equal(readLaunchReferral(s, "?ref=prowine"), "prowine");
});
test("each representative link prefills its own promotion code", () => {
  for (const [ref, coupon] of Object.entries({
    jeanstelmach: "JEAN50", bruno: "BRUNO50", prowine: "PROWINE50",
    karinekds: "KARINE50", absrs: "ABSRS50",
  })) {
    assert.equal(readLaunchCoupon(storage(), ref), coupon);
    assert.equal(launchCouponForReferral(ref.toUpperCase()), coupon);
  }
  assert.equal(launchCouponForReferral("unknown"), "");
});
test("manual overrides survive login for the same link, but cannot contaminate a different link", () => {
  const s = storage();
  saveLaunchCoupon(s, "bruno", "JEAN50");
  assert.equal(readLaunchCoupon(s, "bruno"), "JEAN50");
  assert.equal(readLaunchCoupon(s, "karinekds"), "KARINE50");
  s.setItem("ibhub_launch_rep_coupon", "OFERTA50OFF");
  s.removeItem("ibhub_launch_rep_coupon_ref");
  assert.equal(readLaunchCoupon(s, "bruno"), "BRUNO50");
});
