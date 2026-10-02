import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({
  permitted: true,
  rpc: vi.fn(async () => ({ data: [], error: null } as { data: unknown[] | null; error: unknown })),
  permission: vi.fn(),
}));

vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: { getUser: async (token: string) => ({
      data: { user: token === "test-token" ? { id: "test-admin" } : null },
      error: null,
    }) },
    rpc: state.rpc,
  }),
}));
vi.mock("../lib/planCheck.js", () => ({
  requireAdminPermission: async (_req: unknown, res: any, id: string, permission: string) => {
    state.permission(id, permission);
    if (!state.permitted) res.status(403).json({ error: "Sem permissão" });
    return state.permitted;
  },
}));

import adminRouter from "../routes/admin.js";
const app = express();
app.use(adminRouter);

beforeEach(() => {
  state.permitted = true;
  state.rpc.mockReset().mockResolvedValue({ data: [], error: null });
  state.permission.mockReset();
});

describe("CRM CSV endpoint authorization and download", () => {
  it.each([undefined, "Bearer invalid-token"])("rejects unauthenticated callers: %s", async authorization => {
    const req = request(app).get("/admin/users/export");
    if (authorization) req.set("Authorization", authorization);
    expect((await req).status).toBe(401);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("requires the existing CRM permission and blocks a revoked grant", async () => {
    state.permitted = false;
    const response = await request(app).get("/admin/users/export").set("Authorization", "Bearer test-token");
    expect(response.status).toBe(403);
    expect(state.permission).toHaveBeenCalledWith("test-admin", "admin.crm_users");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("returns a private CSV download with the selected filters, even for zero matches", async () => {
    const response = await request(app)
      .get("/admin/users/export?search=test%40&plan=business&account=regular&status=active&period=30")
      .set("Authorization", "Bearer test-token");
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain('attachment; filename="contatos-crm-');
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(response.headers["x-export-count"]).toBe("0");
    expect(response.text).toContain('"Preferências / áreas de atuação"');
    expect(state.rpc).toHaveBeenCalledWith("admin_crm_export_contacts", expect.objectContaining({
      p_search: "test@", p_plan: "business", p_account: "regular",
      p_status: "active", p_period_days: 30,
    }));
  });

  it("rejects invalid filters without reading contact data", async () => {
    const response = await request(app).get("/admin/users/export?status=invalid").set("Authorization", "Bearer test-token");
    expect(response.status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("returns an explicit error, not a partial or blank CSV, on data failure", async () => {
    state.rpc.mockResolvedValue({ data: null, error: new Error("Database unavailable") });
    const response = await request(app).get("/admin/users/export").set("Authorization", "Bearer test-token");
    expect(response.status).toBe(500);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.error).toContain("Nenhum arquivo parcial");
  });
});