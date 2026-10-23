import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const fixture = vi.hoisted(() => ({
  allowed: true, planExists: true, fail: false, permission: vi.fn(), update: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: { getUser: async (token: string) => ({ data: { user: token === "fixture" ? { id: "fixture-admin" } : null } }) },
    from(table: string) {
      if (table === "plans") {
        const query: any = { select: () => query, eq: () => query,
          maybeSingle: async () => ({ data: fixture.planExists ? { id: "premium" } : null }) };
        return query;
      }
      if (table === "profiles") return { update: (value: unknown) => ({
        eq: async (key: string, id: string) => {
          fixture.update(value, key, id);
          return { error: fixture.fail ? { message: "Fixture failure" } : null };
        },
      }) };
      throw new Error("Unexpected table mutation");
    },
  }),
}));
vi.mock("../lib/planCheck.js", () => ({
  requireAdminPermission: async (_req: unknown, res: any, _id: string, permission: string) => {
    fixture.permission(permission);
    if (!fixture.allowed) res.status(403).json({ error: "Forbidden" });
    return fixture.allowed;
  },
}));
import adminRouter from "../routes/admin.js";
const app = express();
app.use(express.json(), adminRouter);
const userId = "00000000-0000-4000-8000-000000000001";
const save = (isCourtesy: boolean) => request(app).post("/admin/change-plan")
  .set("Authorization", "Bearer fixture").send({ userId, plan: "premium", isCourtesy });
beforeEach(() => {
  fixture.allowed = true; fixture.planExists = true; fixture.fail = false;
  fixture.update.mockClear(); fixture.permission.mockClear();
});
describe("restored CRM plan and courtesy contract — mocked accounts only", () => {
  it.each([
    [{}, "amount é obrigatório"],
    [{ amount: "1" }, "amount deve ser numérico"],
    [{ amount: 0 }, "amount não pode ser zero"],
    [{ amount: 1.5 }, "amount deve ser inteiro"],
  ])("preserves administrative credit validation errors after the Zod migration (%j)", async (body, message) => {
    const response = await request(app).post(`/admin/users/${userId}/credits`)
      .set("Authorization", "Bearer fixture").send(body);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid request body");
    expect(response.body.issues.map((issue: { message: string }) => issue.message)).toContain(message);
    expect(fixture.update).not.toHaveBeenCalled();
  });
  it("requires authentication and the existing plan-builder permission", async () => {
    expect((await request(app).post("/admin/change-plan").send({ userId, plan: "premium" })).status).toBe(401);
    fixture.allowed = false;
    expect((await save(true)).status).toBe(403);
    expect(fixture.permission).toHaveBeenCalledWith("admin.plan_builder");
    expect(fixture.update).not.toHaveBeenCalled();
  });
  it("saves the selected plan with courtesy using the server's existing expiry rule", async () => {
    expect((await save(true)).body).toEqual({ success: true });
    const [update, key, id] = fixture.update.mock.calls[0];
    expect(update.plan).toBe("premium");
    expect(Date.parse(update.courtesy_until)).toBeGreaterThan(Date.now() + 9 * 365 * 86400_000);
    expect(key).toBe("id"); expect(id).toBe(userId);
    expect(Object.keys(update).sort()).toEqual(["courtesy_until", "plan"]);
    expect(fixture.update).toHaveBeenCalledTimes(1);
  });
  it("explicitly removes courtesy when unchecked, without changing provider or wallet fields", async () => {
    expect((await save(false)).status).toBe(200);
    expect(fixture.update).toHaveBeenCalledExactlyOnceWith({ plan: "premium", courtesy_until: null }, "id", userId);
  });
  it("rejects a plan not in the catalogue", async () => {
    fixture.planExists = false;
    expect((await save(true)).status).toBe(400);
    expect(fixture.update).not.toHaveBeenCalled();
  });
  it("does not report success after an update failure", async () => {
    fixture.fail = true;
    const response = await save(true);
    expect(response.status).toBe(500);
    expect(response.body.success).toBeUndefined();
  });
});
