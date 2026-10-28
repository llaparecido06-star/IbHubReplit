import assert from "node:assert/strict";
import { test } from "node:test";
import { applySalesCatalog, getAnnualPlanOptions, annualTotalCents, subscriptionReturnPath, checkoutModeFromSearch } from "../src/lib/planBilling.ts";

const plan = {
  id: "basico", name: "Basic", subtitle: "", price_cents: 14999,
  features: [], is_active: true, sort_order: 1, stripe_price_id: "price_old",
  stripe_price_id_annual_onetime: "price_old_single",
  price_cents_annual_onetime: 149900,
  stripe_price_id_annual_recurring: "price_old_monthly_commitment",
  price_cents_annual_recurring: 12499,
};
const catalog = { account: "new", plans: [{
  id: "basico", monthlyPriceId: "price_new_monthly", monthlyCents: 14999,
  annualPriceId: "price_new_yearly", annualCents: 149999,
}] };

test("new account offers only the configured full-year recurring charge, without mutating the legacy catalog", () => {
  const original = structuredClone(plan);
  const [effective] = applySalesCatalog([plan], catalog);
  assert.deepEqual(plan, original);
  assert.equal(effective.stripe_price_id, "price_new_monthly");
  assert.equal(effective.stripe_price_id_annual_onetime, null);
  const options = getAnnualPlanOptions(effective);
  assert.equal(options.length, 1);
  assert.equal(options[0].mode, "recurring");
  assert.equal(options[0].period, "/ano");
  assert.equal(options[0].priceCents, 149999);
  assert.equal(annualTotalCents(options[0]), 149999); // never 12 times an annual charge
  assert.match(options[0].label, /renovação anual/);
  assert.equal(options[0].checkoutAvailable, true);
});

test("legacy catalog is preserved, including its monthly annual-commitment total", () => {
  const plans = [plan];
  assert.equal(applySalesCatalog(plans, { account: "legacy", plans: [] }), plans);
  const [single, monthly] = getAnnualPlanOptions(plan);
  assert.equal(annualTotalCents(single), 149900);
  assert.equal(monthly.period, "/mês");
  assert.equal(annualTotalCents(monthly), 12499 * 12);
});

test("free plans survive; unmapped legacy paid prices cannot be offered as new sales", () => {
  const free = { ...plan, id: "gratuito", price_cents: 0 };
  assert.deepEqual(applySalesCatalog([free, { ...plan, id: "old_only" }], catalog), [free]);
  assert.deepEqual(applySalesCatalog([plan], { account: "new", plans: [] }), []);
});

test("annual selection survives login and never falls back to a monthly checkout", () => {
  const path = subscriptionReturnPath("basico", "recurring");
  assert.equal(path, "/assinar?plano=basico&ciclo=anual&modo=recurring");
  assert.equal(checkoutModeFromSearch(new URL(path, "https://fixture.test").searchParams), "recurring");
  assert.equal(checkoutModeFromSearch(new URLSearchParams("plano=basico&ciclo=anual")), "recurring");
  assert.equal(checkoutModeFromSearch(new URLSearchParams()), "monthly");
  assert.equal(checkoutModeFromSearch(new URLSearchParams("modo=onetime")), "onetime");
  assert.throws(() => checkoutModeFromSearch(new URLSearchParams("modo=invalid")));
  assert.throws(() => checkoutModeFromSearch(new URLSearchParams("modo=monthly&ciclo=anual")));
});
