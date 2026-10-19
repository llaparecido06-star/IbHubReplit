import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const fixture = vi.hoisted(() => ({
  grants: [] as { user_id: string; module: string }[], fail: false, allowed: true,
  modulePermission: true, mutations: vi.fn(), permissions: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: { getUser: async (token: string) => ({
      data: { user: token === "fixture" ? { id: "00000000-0000-4000-8000-000000000001" } : null },
    }) },
    from(table: string) {
      if (table !== "market_module_access_grants") throw new Error(`Unexpected table access: ${table}`);
      let action = "read", row: any, filters: Record<string, unknown> = {};
      const query: any = {
        select: () => query, eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        upsert: (value: any, options: any) => { action = "upsert"; row = value;
          expect(options.onConflict).toBe("user_id,module"); return query; },
        delete: () => { action = "delete"; return query; },
        then(resolve: any, reject: any) {
          try {
            if (fixture.fail) return resolve({ data: null, error: { message: "private infrastructure" } });
            const matches = (item: any) => Object.entries(filters).every(([key, value]) => item[key] === value);
            if (action === "upsert") {
              fixture.mutations(row);
              fixture.grants = fixture.grants.filter(item => item.user_id !== row.user_id || item.module !== row.module);
              fixture.grants.push(row);
            } else if (action === "delete") {
              fixture.mutations(filters);
              fixture.grants = fixture.grants.filter(item => !matches(item));
            }
            return resolve({ data: fixture.grants.filter(matches), error: null });
          } catch (error) { return reject(error); }
        },
      };
      return query;
    },
  }),
}));
vi.mock("../lib/planCheck.js", () => ({
  requireAdminPermission: async (_req: unknown, res: any, _id: string, permission: string) => {
    fixture.permissions(permission);
    const allowed = fixture.allowed && (permission === "admin.crm_users" || fixture.modulePermission);
    if (!allowed) res.status(403).json({ error: "Forbidden" });
    return allowed;
  },
  resolveUserId: async (req: any, res: any) => {
    if (req.headers.authorization === "Bearer fixture") return "00000000-0000-4000-8000-000000000001";
    res.status(401).json({ error: "Unauthorized" }); return null;
  },
}));
import adminRouter from "../routes/admin.js";
import marketRouter from "../routes/market.js";
import { hasMarketModuleFeatureGrant, moduleFeatures } from "../lib/marketModuleAccess.js";
const app = express();
app.use(express.json(), adminRouter, marketRouter);
const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const path = `/admin/users/${id}/module-access`;
const get = () => request(app).get(path).set("Authorization", "Bearer fixture");
const set = (module: string, enabled: unknown) => request(app).post(`${path}/${module}`)
  .set("Authorization", "Bearer fixture").send({ enabled });
beforeEach(() => {
  fixture.grants = []; fixture.fail = false; fixture.allowed = true; fixture.modulePermission = true;
  fixture.mutations.mockClear(); fixture.permissions.mockClear();
});
describe("independent CRM module grants — synthetic HTTP fixtures only", () => {
  it("requires authentication for reads and writes", async () => {
    expect((await request(app).get(path)).status).toBe(401);
    expect((await request(app).post(`${path}/market`).send({ enabled: true })).status).toBe(401);
    expect(fixture.mutations).not.toHaveBeenCalled();
  });
  it("requires CRM permission and module-specific mutation permission", async () => {
    fixture.allowed = false;
    expect((await get()).status).toBe(403);
    fixture.allowed = true; fixture.modulePermission = false;
    expect((await set("market", true)).status).toBe(403);
    expect(fixture.permissions).toHaveBeenCalledWith("admin.market");
    expect((await set("presentations", true)).status).toBe(403);
    expect(fixture.permissions).toHaveBeenCalledWith("admin.presentation_slides");
    expect(fixture.mutations).not.toHaveBeenCalled();
  });
  it("keeps repeated grants idempotent and modules independent", async () => {
    for (const module of ["market", "market", "presentations"]) expect((await set(module, true)).status).toBe(200);
    expect(fixture.grants).toHaveLength(2);
    expect((await set("market", false)).status).toBe(200);
    expect((await get()).body).toEqual({ grants: ["presentations"] });
    expect(await hasMarketModuleFeatureGrant(id, ["mercado:apresentacoes"])).toBe(true);
    expect(await hasMarketModuleFeatureGrant(id, ["mercado:idealbi"])).toBe(false);
  });
  it("never exposes presentations through the Market master feature", async () => {
    await set("market", true);
    expect(await hasMarketModuleFeatureGrant(id, ["mercado:apresentacoes"])).toBe(false);
    expect(moduleFeatures(["market"])).not.toContain("mercado:apresentacoes");
    expect(moduleFeatures(["presentations"])).toEqual(["mercado:apresentacoes"]);
    expect(await hasMarketModuleFeatureGrant(id, ["Criar Grupos"])).toBe(false);
  });
  it("isolates users, reports no-store, and only returns the caller's grants", async () => {
    fixture.grants = [{ user_id: other, module: "market" }, { user_id: id, module: "presentations" }];
    const response = await request(app).get("/market/module-access?user_id=" + other).set("Authorization", "Bearer fixture");
    expect(response.body).toEqual({ user_id: id, features: ["mercado:apresentacoes"] });
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect((await request(app).get("/market/module-access")).status).toBe(401);
  });
  it.each([["unknown", true], ["market", "true"], ["presentations", null]])("rejects invalid module or body (%s)", async (module, enabled) => {
    expect((await set(module as string, enabled)).status).toBe(400);
    expect(fixture.mutations).not.toHaveBeenCalled();
  });
  it("validates UUID before reading or modifying grants", async () => {
    expect((await request(app).get("/admin/users/invalid/module-access").set("Authorization", "Bearer fixture")).status).toBe(400);
  });
  it("reports outages without claiming a grant was removed or exposing details", async () => {
    fixture.fail = true;
    expect((await get()).status).toBe(503);
    const response = await set("market", true);
    expect(response.status).toBe(503);
    expect(response.text).not.toContain("private infrastructure");
    expect(await hasMarketModuleFeatureGrant(id, ["mercado:idealbi"])).toBe(false);
  });
});
