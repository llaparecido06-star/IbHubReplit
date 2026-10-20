import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const fixture = vi.hoisted(() => ({
  grants: [] as { user_id: string; module: string }[], fail: false, allowed: true,
  modulePermission: true, mutations: vi.fn(), permissions: vi.fn(),
  ai: new Set<string>(), events: [] as any[], failAudit: false,
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: { getUser: async (token: string) => ({
      data: { user: token === "fixture" ? { id: "00000000-0000-4000-8000-000000000001" } : null },
    }) },
    rpc: async (name: string, args: any) => {
      expect(name).toBe("set_admin_module_access");
      expect(Object.keys(args).sort()).toEqual(["p_actor_id", "p_enabled", "p_module", "p_user_id"]);
      if (fixture.fail || fixture.failAudit) return { error: { message: "private infrastructure" } };
      const { p_actor_id: actor, p_enabled: enabled, p_module: module, p_user_id: user } = args;
      const exists = module === "market_ai" ? fixture.ai.has(user)
        : fixture.grants.some(row => row.user_id === user && row.module === module);
      const changed = exists !== enabled;
      fixture.mutations(args);
      if (module === "market_ai") {
        if (enabled) fixture.ai.add(user); else fixture.ai.delete(user);
      } else {
        fixture.grants = fixture.grants.filter(row => row.user_id !== user || row.module !== module);
        if (enabled) fixture.grants.push({ user_id: user, module });
      }
      fixture.events.push({ id: fixture.events.length + 1, actor_id: actor, target_user_id: user, module,
        action: enabled ? "grant" : "revoke", changed, occurred_at: new Date().toISOString() });
      return { data: { granted: enabled, changed, audit_id: String(fixture.events.length) }, error: null };
    },
    from(table: string) {
      if (table === "profiles") {
        const profile: any = { select: () => profile, eq: () => profile,
          maybeSingle: async () => ({ data: { id: "00000000-0000-4000-8000-000000000002", is_admin: false }, error: null }) };
        return profile;
      }
      if (table === "admin_module_access_audit") {
        const filters: Record<string, unknown> = {};
        let before = Infinity;
        const query: any = { select: () => query,
          eq: (key: string, value: unknown) => { filters[key] = value; return query; },
          lt: (_key: string, value: number) => { before = value; return query; },
          order: () => query, limit: () => query,
          then(resolve: any) {
            if (fixture.fail) return resolve({ error: { message: "private infrastructure" } });
            resolve({ data: fixture.events.filter(event => event.id < before
              && Object.entries(filters).every(([key, value]) => event[key] === value))
              .sort((a, b) => b.id - a.id).slice(0, 26), error: null });
          },
        };
        return query;
      }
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
  fixture.ai.clear(); fixture.events = []; fixture.failAudit = false;
  fixture.mutations.mockClear(); fixture.permissions.mockClear();
});

describe("administrative access trail — HTTP contract with synthetic provider/DB fixtures", () => {
  const history = (module: string, before?: number) => request(app)
    .get(`/admin/users/${id}/access-history?module=${module}${before ? `&before=${before}` : ""}`)
    .set("Authorization", "Bearer fixture");
  it.each(["market", "presentations"])("records repeat, revoke and repeat revoke without duplicating %s access", async module => {
    for (const enabled of [true, true, false, false]) expect((await set(module, enabled)).status).toBe(200);
    expect(fixture.grants).toEqual([]);
    expect(fixture.events.map(event => [event.action, event.changed])).toEqual([
      ["grant", true], ["grant", false], ["revoke", true], ["revoke", false],
    ]);
    expect(fixture.events.every(event => event.actor_id === id && event.target_user_id === id && event.module === module)).toBe(true);
    const result = await history(module);
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.body.events).toHaveLength(4);
    expect(result.body.events[0].action).toBe("revoke");
  });
  it("integrates the existing IA endpoint using authenticated actor, ignoring spoofed actor and financial fields", async () => {
    for (const enabled of [true, true, false]) {
      const response = await request(app).put(`/admin/users/${other}/market-ai-access`)
        .set("Authorization", "Bearer fixture").send({ enabled, actor_id: other, plan: "exclusive", credits: 999 });
      expect(response.status).toBe(200);
      expect(response.body.granted).toBe(enabled);
    }
    expect(fixture.events.map(event => event.changed)).toEqual([true, false, true]);
    expect(fixture.events.every(event => event.module === "market_ai" && event.actor_id === id && event.target_user_id === other)).toBe(true);
    expect(fixture.ai.size).toBe(0);
  });
  it("leaves existing grants untouched and reports no false success when atomic audit fails", async () => {
    await set("market", true);
    fixture.failAudit = true;
    const response = await set("market", false);
    expect(response.status).toBe(503);
    expect(response.text).not.toContain("private infrastructure");
    expect(fixture.grants).toHaveLength(1);
    expect(fixture.events).toHaveLength(1);
    const ia = await request(app).put(`/admin/users/${other}/market-ai-access`)
      .set("Authorization", "Bearer fixture").send({ enabled: true });
    expect(ia.status).toBe(503);
    expect(fixture.ai.size).toBe(0);
    expect(fixture.events).toHaveLength(1);
  });
  it("requires CRM and named module permissions; rejects unknown modules and invalid pagination", async () => {
    expect((await request(app).get(`/admin/users/${id}/access-history?module=market`)).status).toBe(401);
    fixture.allowed = false;
    expect((await history("market")).status).toBe(403);
    fixture.allowed = true; fixture.modulePermission = false;
    for (const module of ["market_ai", "market", "presentations"]) expect((await history(module)).status).toBe(403);
    fixture.modulePermission = true;
    expect((await history("unknown")).status).toBe(400);
    expect((await history("market", -1)).status).toBe(400);
    expect((await history("market", 1.5)).status).toBe(400);
    expect((await request(app).get("/admin/users/invalid/access-history?module=market")
      .set("Authorization", "Bearer fixture")).status).toBe(400);
    expect(fixture.events).toEqual([]);
  });
  it("paginates deterministically, isolates users and modules, and never returns financial or contact data", async () => {
    for (let n = 0; n < 28; n++) await set("market", true);
    await set("presentations", true);
    fixture.events.push({ ...fixture.events[0], id: 100, target_user_id: other });
    const first = await history("market");
    expect(first.body.events).toHaveLength(25);
    expect(first.body.next_cursor).toBe(4);
    expect(Object.keys(first.body.events[0]).sort()).toEqual([
      "action", "actor_id", "changed", "id", "module", "occurred_at", "target_user_id",
    ]);
    const next = await history("market", first.body.next_cursor);
    expect(next.body.events.map((event: any) => event.id)).toEqual([3, 2, 1]);
    expect(next.body.next_cursor).toBeNull();
  });
  it("distinguishes no history from unavailable history", async () => {
    expect((await history("market")).body).toEqual({ events: [], next_cursor: null });
    fixture.fail = true;
    const response = await history("market");
    expect(response.status).toBe(503);
    expect(response.body.events).toBeUndefined();
    expect(response.text).not.toContain("private infrastructure");
  });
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
