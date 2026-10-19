import { beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  grant: false, features: [] as string[],
  profile: { plan: "gratuito", is_admin: false, stripe_subscription_status: "active" },
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from(table: string) {
      const query: any = { select: () => query, eq: () => query,
        maybeSingle: async () => ({ data: table === "profiles" ? fixture.profile : { features: fixture.features } }) };
      return query;
    },
  }),
}));
vi.mock("../lib/marketModuleAccess.js", () => ({
  hasMarketModuleFeatureGrant: async (_id: string, keys: string[]) =>
    fixture.grant && keys.includes("mercado:apresentacoes"),
}));
import { checkPlanFeature, checkAnyPlanFeature, requirePlanFeature, requireAnyPlanFeature } from "../lib/planCheck.js";
beforeEach(() => {
  fixture.grant = false; fixture.features = [];
  fixture.profile = { plan: "gratuito", is_admin: false, stripe_subscription_status: "active" };
});
const res = () => { const response: any = { status: vi.fn(() => response), json: vi.fn() }; return response; };
describe("manual access supplements plan rights without modifying billing", () => {
  it("allows a free user only the manually granted module through all feature gates", async () => {
    fixture.grant = true;
    expect(await checkPlanFeature("fixture", "mercado:apresentacoes")).toBe(true);
    expect(await checkAnyPlanFeature("fixture", ["mercado:apresentacoes"])).toBe(true);
    expect(await requirePlanFeature({} as any, res(), "fixture", "mercado:apresentacoes")).toBe(true);
    expect(await requireAnyPlanFeature({} as any, res(), "fixture", ["mercado:apresentacoes"])).toBe(true);
    expect(await checkPlanFeature("fixture", "mercado:idealbi")).toBe(false);
  });
  it("removing a grant restores the free user's plan rules", async () => {
    expect(await checkPlanFeature("fixture", "mercado:apresentacoes")).toBe(false);
    expect(await requirePlanFeature({} as any, res(), "fixture", "mercado:apresentacoes")).toBe(false);
  });
  it("removing a grant does not remove a paid plan's rights", async () => {
    fixture.features = ["mercado:apresentacoes"];
    expect(await checkPlanFeature("fixture", "mercado:apresentacoes")).toBe(true);
    expect(await checkAnyPlanFeature("fixture", ["mercado:apresentacoes"])).toBe(true);
    expect(await requirePlanFeature({} as any, res(), "fixture", "mercado:apresentacoes")).toBe(true);
    expect(await requireAnyPlanFeature({} as any, res(), "fixture", ["mercado:apresentacoes"])).toBe(true);
  });
  it("an independent explicit grant is not lost because a subscription is past due", async () => {
    fixture.profile.stripe_subscription_status = "past_due";
    fixture.grant = true;
    expect(await checkPlanFeature("fixture", "mercado:apresentacoes")).toBe(true);
    fixture.grant = false;
    expect(await checkPlanFeature("fixture", "mercado:apresentacoes")).toBe(false);
  });
});
