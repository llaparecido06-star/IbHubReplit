import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import {
  assertSubscriptionPackageOfferedOnPlatform,
  isPlanOfferedOnPlatform,
  isSubscriptionPackageOfferedOnPlatform,
} from "../lib/iosPlanAvailability";

describe("Starter is temporarily unavailable for new Apple purchases", () => {
  it("hides only Starter on iOS, without changing the web or Android catalog", () => {
    for (const platform of ["ios", "android", "web"]) {
      expect(isPlanOfferedOnPlatform("starter", platform)).toBe(platform !== "ios");
      for (const id of ["gratuito", "basic", "professional", "empresa", "executivo"]) {
        expect(isPlanOfferedOnPlatform(id, platform)).toBe(true);
      }
    }
  });

  it.each([
    ["ibhub_starter", "ibhub_starter_monthly"],
    ["$rc_monthly", "br.com.ibhub.starter.monthly"],
    ["Starter_Annual", "ibhub_starter_annual"],
    ["starter", "fixture_product"],
  ])("excludes Starter by package or store product: %s", (identifier, productId) => {
    const pkg = { identifier, product: { identifier: productId } };
    expect(isSubscriptionPackageOfferedOnPlatform(pkg, "ios")).toBe(false);
    expect(isSubscriptionPackageOfferedOnPlatform(pkg, "web")).toBe(true);
  });

  it("keeps other Apple packages unchanged", () => {
    for (const identifier of ["ibhub_premium", "ibhub_exclusivo", "ibhub_business"]) {
      const pkg = { identifier, product: { identifier: `${identifier}_monthly` } };
      expect(isSubscriptionPackageOfferedOnPlatform(pkg, "ios")).toBe(true);
      expect(() => assertSubscriptionPackageOfferedOnPlatform(pkg, "ios")).not.toThrow();
    }
  });

  it("rejects a stale Starter selection before the store purchase call", () => {
    const storePurchase = vi.fn();
    const pkg = { identifier: "$rc_monthly", product: { identifier: "ibhub_starter_monthly" } };
    expect(() => {
      assertSubscriptionPackageOfferedOnPlatform(pkg, "ios");
      storePurchase(pkg);
    }).toThrow("Subscription unavailable");
    expect(storePurchase).not.toHaveBeenCalled();
  });

  it("keeps catalog labels available for existing Starter subscribers", () => {
    const hook = readFileSync(new URL("../hooks/usePlans.ts", import.meta.url), "utf8");
    expect(hook).toContain("isPlanOfferedOnPlatform(p.id, Platform.OS)");
    expect(hook).toContain("plans.find(p => p.id === planId)?.name");
    const store = readFileSync(new URL("../lib/revenuecat.tsx", import.meta.url), "utf8");
    expect(store).toContain(".filter(pkg => isSubscriptionPackageOfferedOnPlatform(pkg, Platform.OS))");
    expect(store).toContain("assertSubscriptionPackageOfferedOnPlatform(pkg, Platform.OS)");
  });
});
