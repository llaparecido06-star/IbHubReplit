import test from "node:test";
import assert from "node:assert/strict";
import { readLaunchReferral } from "../src/lib/launchReferral.ts";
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
