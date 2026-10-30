import assert from "node:assert/strict";
import { test } from "node:test";
import { eventRegistrationOrigin } from "../src/lib/eventRegistrationOrigin.ts";

test("keeps the same recorded label and code for the screen and CSV", () => {
  const origin = { status: "recorded", label: "Parceiro A", code: "parceiro-a", detail: "Origem pelo link." };
  assert.deepEqual(eventRegistrationOrigin({ referral_link_id: "link-a", referral_origin: origin }), origin);
});

test("missing attribution does not imply direct access or an inferred representative", () => {
  const origin = eventRegistrationOrigin({ referral_link_id: null });
  assert.equal(origin.label, "Sem indicação registrada");
  assert.equal(origin.status, "unrecorded");
  assert.equal(origin.code, null);
});

test("an older API with a recorded link is not classified as unrecorded", () => {
  const origin = eventRegistrationOrigin({ referral_link_id: "link-a" });
  assert.equal(origin.status, "unavailable");
  assert.match(origin.detail, /Existe um link associado/);
});

test("a missing or cross-event link preserves the explicit unavailable state", () => {
  const origin = { status: "unavailable", label: "Link de convite não localizado", code: null, detail: "Indicação registrada, link indisponível." };
  assert.deepEqual(eventRegistrationOrigin({ referral_link_id: "link-a", referral_origin: origin }), origin);
});
