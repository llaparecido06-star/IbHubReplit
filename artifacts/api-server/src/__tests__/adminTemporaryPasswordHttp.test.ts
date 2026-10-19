import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({
  isAdmin: true,
  update: vi.fn(async () => ({ data: {}, error: null } as { data: unknown; error: unknown })),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: {
      getUser: async (token: string) => ({
        data: { user: token === "fixture-admin-token" ? { id: "fixture-admin" } : null }, error: null,
      }),
      admin: { updateUserById: state.update },
    },
    from: () => ({
      select: () => ({ eq: () => ({
        maybeSingle: async () => ({ data: { is_admin: state.isAdmin }, error: null }),
      }) }),
    }),
  }),
}));
import adminRouter from "../routes/admin.js";

const app = express();
app.use(express.json());
app.use(adminRouter);
const userId = "00000000-0000-4000-8000-000000000001";
const body = { userId, newPassword: "Fixture-only-password-42" };
const post = () => request(app).post("/admin/set-password").set("Authorization", "Bearer fixture-admin-token");

beforeEach(() => {
  state.isAdmin = true;
  state.update.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe("temporary password endpoint (mock provider only)", () => {
  it.each([undefined, "Bearer invalid"])("rejects unauthenticated requests: %s", async authorization => {
    const req = request(app).post("/admin/set-password");
    if (authorization) req.set("Authorization", authorization);
    expect((await req.send(body)).status).toBe(401);
    expect(state.update).not.toHaveBeenCalled();
  });
  it("does not grant password-changing access to a CRM-only administrator", async () => {
    state.isAdmin = false;
    expect((await post().send(body)).status).toBe(403);
    expect(state.update).not.toHaveBeenCalled();
  });
  it.each([
    { ...body, userId: "not-a-uuid" },
    { ...body, newPassword: "short" },
    { ...body, newPassword: "x".repeat(129) },
    { userId },
  ])("rejects invalid input without touching the provider", async input => {
    expect((await post().send(input)).status).toBe(400);
    expect(state.update).not.toHaveBeenCalled();
  });
  it("sets the password and next-login flag together, never returning the password", async () => {
    const response = await post().send(body);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true });
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(state.update).toHaveBeenCalledExactlyOnceWith(userId, {
      password: body.newPassword, user_metadata: { must_change_password: true },
    });
    expect(response.text).not.toContain(body.newPassword);
  });
  it("does not report success or leak provider details on a rejected update", async () => {
    state.update.mockResolvedValue({ data: null, error: { message: "Private provider details" } });
    const response = await post().send(body);
    expect(response.status).toBe(502);
    expect(response.body.success).not.toBe(true);
    expect(response.text).not.toContain("Private provider details");
    expect(response.text).not.toContain(body.newPassword);
    expect(state.update).toHaveBeenCalledTimes(1);
  });
});
