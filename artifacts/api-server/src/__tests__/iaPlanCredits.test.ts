import { describe, expect, it, vi } from "vitest";

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({}),
}));

import { getIaCreditsForPlan } from "../lib/creditUtils.js";

describe("IA de Mercado plan quotas", () => {
  it.each([
    ["gratuito", 0],
    ["free", 0],
    ["premium", 10],
    ["profissional", 10],
    ["professional", 10],
    ["empresa", 30],
    ["business", 30],
    ["exclusivo", 80],
    ["exclusive", 80],
  ])("maps the %s plan alias to %i monthly credits", (plan, expected) => {
    expect(getIaCreditsForPlan(plan)).toBe(expected);
  });

  it("uses an explicitly configured plan quota", () => {
    expect(getIaCreditsForPlan("premium", 42)).toBe(42);
  });
  it.each(["gratuito", "free", " GRATUITO ", ""])(
    "never grants a monthly quota to free plan %s, even with stale configuration",
    (plan) => {
      expect(getIaCreditsForPlan(plan, 5)).toBe(0);
    },
  );
});