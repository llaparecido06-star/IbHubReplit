import { describe, expect, it } from "vitest";
import { hasActivePlanEntitlement, type CallerProfile } from "../lib/planCheck.js";

const baseProfile: CallerProfile = {
  plan: "gratuito",
  is_admin: false,
  courtesy_until: null,
  stripe_subscription_id: null,
  stripe_subscription_status: null,
  annual_plan: null,
  annual_plan_expires_at: null,
};

describe("credit purchase plan entitlement", () => {
  it.each([
    ["active subscription", { stripe_subscription_status: "active" }, true],
    ["trial subscription", { stripe_subscription_status: "trialing" }, true],
    ["active courtesy", { courtesy_until: "2099-01-01T00:00:00.000Z" }, true],
    ["active annual plan", { annual_plan: "profissional", annual_plan_expires_at: "2099-01-01T00:00:00.000Z" }, true],
    ["free account", {}, false],
    ["past-due subscription", { plan: "profissional", stripe_subscription_status: "past_due" }, false],
    ["expired annual plan", { annual_plan: "profissional", annual_plan_expires_at: "2000-01-01T00:00:00.000Z" }, false],
  ])("allows %s only when entitled", (_label, patch, expected) => {
    expect(hasActivePlanEntitlement({ ...baseProfile, ...patch })).toBe(expected);
  });
});