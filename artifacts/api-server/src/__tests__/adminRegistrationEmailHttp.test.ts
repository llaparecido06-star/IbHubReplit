import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({
  permitted: true,
  permission: vi.fn(),
  getById: vi.fn(),
  listUsers: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: {
      getUser: async (token: string) => ({
        data: { user: token === "fixture-token" ? { id: "fixture-admin" } : null }, error: null,
      }),
      admin: { getUserById: state.getById, listUsers: state.listUsers },
    },
  }),
}));
vi.mock("../lib/planCheck.js", () => ({
  requireAdminPermission: async (_req: unknown, res: any, id: string, permission: string) => {
    state.permission(id, permission);
    if (!state.permitted) res.status(403).json({ error: "Not permitted" });
    return state.permitted;
  },
}));
import adminRouter from "../routes/admin.js";
const app = express();
app.use(adminRouter);
const id = "00000000-0000-4000-8000-000000000001";
const get = (userId = id) => request(app).get(`/admin/users/${userId}/registration-email`)
  .set("Authorization", "Bearer fixture-token");

beforeEach(() => {
  state.permitted = true;
  state.permission.mockReset();
  state.listUsers.mockReset();
  state.getById.mockReset().mockResolvedValue({ data: { user: { id, email: "fixture@example.test" } }, error: null });
});
describe("CRM selected user's registration email", () => {
  it("requires authentication", async () => {
    expect((await request(app).get(`/admin/users/${id}/registration-email`)).status).toBe(401);
    expect(state.getById).not.toHaveBeenCalled();
  });
  it("requires CRM permission, not merely a signed-in session", async () => {
    state.permitted = false;
    expect((await get()).status).toBe(403);
    expect(state.permission).toHaveBeenCalledWith("fixture-admin", "admin.crm_users");
    expect(state.getById).not.toHaveBeenCalled();
  });
  it("retrieves the selected Auth account even outside the first 200 users", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ email: "fixture@example.test" });
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(state.getById).toHaveBeenCalledExactlyOnceWith(id);
    expect(state.listUsers).not.toHaveBeenCalled();
  });
  it("validates the identifier before contacting Auth", async () => {
    expect((await get("invalid")).status).toBe(400);
    expect(state.getById).not.toHaveBeenCalled();
  });
  it.each([null, "", "virtual@ibhub.internal"])("does not invent or expose campaign emails: %s", async email => {
    state.getById.mockResolvedValue({ data: { user: { id, email } }, error: null });
    expect((await get()).body).toEqual({ email: null });
  });
  it("distinguishes an unknown account from a provider outage", async () => {
    state.getById.mockResolvedValue({ data: { user: null }, error: { status: 404 } });
    expect((await get()).status).toBe(404);
    state.getById.mockResolvedValue({ data: { user: null }, error: { status: 503, message: "private" } });
    const response = await get();
    expect(response.status).toBe(502);
    expect(response.text).not.toContain("private");
    expect(response.body).not.toHaveProperty("email");
  });
  it("reports transport failure without claiming that the email is absent", async () => {
    state.getById.mockRejectedValue(new Error("private connection detail"));
    const response = await get();
    expect(response.status).toBe(502);
    expect(response.body).not.toHaveProperty("email");
    expect(response.text).not.toContain("private connection detail");
  });
});
