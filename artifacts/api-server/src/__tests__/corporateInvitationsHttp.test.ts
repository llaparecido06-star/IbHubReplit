import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
vi.mock("../lib/corporateInvitationNotifications.js", () => ({
  persistCorporateInvitationNotifications: (...args: unknown[]) => f.notice(...args),
}));
const f = vi.hoisted(() => ({
  actor: "00000000-0000-4000-8000-000000000001",
  contract: "00000000-0000-4000-8000-000000000002",
  invitation: "00000000-0000-4000-8000-000000000003",
  key: "00000000-0000-4000-8000-000000000004",
  permissions: new Set(["admin.crm_companies", "finance.read", "finance.manage"]),
  rpc: vi.fn(), query: vi.fn(), notice: vi.fn(), received: [] as any[], error: null as { code: string } | null,
  invalid: false, currentVersion: 2,
  invitations: [] as any[], replays: new Map<string, { args: string; data: any }>(),
}));
vi.mock("../lib/planCheck.js", () => ({
  resolveUserId: async (req: any, res: any) => {
    if (req.header("Authorization") !== "Bearer fixture") { res.status(401).json({ error: "Unauthorized" }); return null; }
    return f.actor;
  },
  requireAdminPermission: async (_req: any, res: any, _actor: string, key: string) => {
    if (!f.permissions.has(key)) { res.status(403).json({ error: "Forbidden" }); return false; } return true;
  },
}));
vi.mock("../lib/config.js", () => ({ config: {
  EXPO_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "fixture",
} }));
vi.mock("../lib/corporateFoundation.js", () => ({
  FoundationError: class extends Error { constructor(public status: number) { super("Fixture"); } },
  readCorporateDraft: async () => ({
    contract: { current_version: 2 },
    seats: [{ seat_number: 1, assigned_user_id: null }, { seat_number: 2, assigned_user_id: null }],
  }),
}));
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({
  rpc: async (name: string, args: any) => {
    f.rpc(name, args);
    if (f.error) return { data: null, error: f.error };
    if (name === "read_my_corporate_invitations") return { data: f.invalid ? null : f.received, error: null };
    if (f.invalid) return { data: { state: "active" }, error: null };
    const old = f.replays.get(args.p_request_id);
    if (old) return old.args !== JSON.stringify(args)
      ? { data: null, error: { code: "23505" } }
      : { data: { ...old.data, replayed: true }, error: null };
    const data = { id: f.contract, version: 3, state: "draft", replayed: false, invitation_id: f.invitation };
    f.replays.set(args.p_request_id, { args: JSON.stringify(args), data });
    return { data, error: null };
  },
  from: (table: string) => {
    f.query(table);
    const result = () => ({ data: table === "corporate_contracts" ? { current_version: f.currentVersion } : f.invitations, error: f.error });
    const q: any = { select: () => q, eq: () => q, in: () => q, limit: () => q,
      maybeSingle: async () => result(), then: (resolve: any) => Promise.resolve(result()).then(resolve) };
    return q;
  },
}) }));
import router from "../routes/corporateInvitations.js";
const app = express().use(express.json()).use("/api", router);
const base = () => `/api/admin/corporate-foundation/contracts/${f.contract}`;
const post = (path: string, body: object, key = f.key) =>
  request(app).post(path).set("Authorization", "Bearer fixture").set("Idempotency-Key", key).send(body);
beforeEach(() => {
  vi.clearAllMocks(); f.error = null; f.invalid = false; f.currentVersion = 2; f.invitations = [];
  f.received = []; f.notice.mockReset();
  f.replays.clear(); f.permissions = new Set(["admin.crm_companies", "finance.read", "finance.manage"]);
});
describe("Corporate invitations real HTTP router with isolated database fixture", () => {
  it("requires authentication and both nominal admin permissions", async () => {
    expect((await request(app).get(`${base()}/beneficiaries`)).status).toBe(401);
    f.permissions.delete("finance.read");
    expect((await request(app).get(`${base()}/beneficiaries`).set("Authorization", "Bearer fixture")).status).toBe(403);
    f.permissions.delete("admin.crm_companies");
    expect((await post(`${base()}/invitations/invite`, { expected_version: 2, seat_number: 1, email: "user@example.invalid" })).status).toBe(403);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("dispatches canonical mailbox, server actor and version to atomic RPC", async () => {
    const response = await post(`${base()}/invitations/invite`, { expected_version: 2, seat_number: 1, email: "USER@example.invalid" });
    expect(response.status).toBe(200); expect(response.headers["cache-control"]).toBe("no-store");
    expect(f.rpc).toHaveBeenCalledWith("manage_corporate_invitation", {
      p_actor_id: f.actor, p_request_id: f.key, p_action: "invite", p_contract_id: f.contract,
      p_invitation_id: null, p_expected_version: 2, p_payload: { seat_number: 1, email: "user@example.invalid" },
    });
    expect(response.body.state).toBe("draft");
  });
  it.each([
    { expected_version: 2, seat_number: 1001, email: "user@example.invalid" },
    { expected_version: 2, seat_number: 1, email: "not-email" },
    { expected_version: 2, seat_number: 1, email: "user@example.invalid", actor: "forged" },
    { expected_version: 2, seat_number: 1, email: "user@example.invalid", invitation_id: f.invitation },
    { expected_version: 2, email: "user@example.invalid" },
    { expected_version: 0, seat_number: 1, email: "user@example.invalid" },
  ])("rejects malformed or forged command %j without mutation", async body => {
    expect((await post(`${base()}/invitations/invite`, body)).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each(["resend", "cancel"])("requires existing invitation id for %s", async action => {
    expect((await post(`${base()}/invitations/${action}`, { expected_version: 2, seat_number: 1 })).status).toBe(400);
    const response = await post(`${base()}/invitations/${action}`, { expected_version: 2, invitation_id: f.invitation });
    expect(response.status).toBe(200);
    expect(f.rpc.mock.calls[0][1]).toMatchObject({ p_action: action, p_invitation_id: f.invitation, p_payload: {} });
  });
  it("safely recovers the same request after an ambiguous HTTP failure", async () => {
    const body = { expected_version: 2, seat_number: 1, email: "user@example.invalid" };
    expect((await post(`${base()}/invitations/invite`, body)).body.replayed).toBe(false);
    expect((await post(`${base()}/invitations/invite`, body)).body.replayed).toBe(true);
    expect(f.replays.size).toBe(1);
    expect((await post(`${base()}/invitations/invite`, { ...body, seat_number: 2 })).status).toBe(409);
  });
  it.each([["40001",409],["23505",409],["42501",403],["P0002",404],["XX000",503]])("maps DB failure %s without leaking provider details", async (code, status) => {
    f.error = { code: String(code) };
    const response = await post(`${base()}/invitations/invite`, { expected_version: 2, seat_number: 1, email: "user@example.invalid" });
    expect(response.status).toBe(status); expect(JSON.stringify(response.body)).not.toContain(String(code));
  });
  it("does not render unavailable or inconsistent roster as empty", async () => {
    expect((await request(app).get(`${base()}/beneficiaries`).set("Authorization", "Bearer fixture")).body.seats).toHaveLength(2);
    f.currentVersion = 3;
    expect((await request(app).get(`${base()}/beneficiaries`).set("Authorization", "Bearer fixture")).status).toBe(409);
    f.currentVersion = 2; f.error = { code: "XX000" };
    expect((await request(app).get(`${base()}/beneficiaries`).set("Authorization", "Bearer fixture")).status).toBe(503);
  });
  it("lists recipient invitations using only session identity, without admin rights", async () => {
    f.permissions.clear();
    const response = await request(app).get("/api/corporate-invitations").set("Authorization", "Bearer fixture");
    expect(response.status).toBe(200); expect(response.body).toEqual([]);
    expect(f.rpc).toHaveBeenCalledWith("read_my_corporate_invitations", { p_user_id: f.actor });
    expect((await request(app).get("/api/corporate-invitations?user_id=forged").set("Authorization", "Bearer fixture")).status).toBe(400);
  });
  it("reconciles existing inbox notices only for the session owner's verified RPC results", async () => {
    f.permissions.clear();
    f.received = [{
      id: f.invitation, version: 1, company_name: "Fixture company", plan_name: "Exclusive",
      seat_number: 1, expires_at: new Date(Date.now() + 86400000).toISOString(), contract_state: "active",
    }];
    const response = await request(app).get("/api/corporate-invitations").set("Authorization", "Bearer fixture");
    expect(response.status).toBe(200);
    expect(f.notice).toHaveBeenCalledWith(f.actor, [f.invitation]);
    expect(f.rpc.mock.calls.every(([name]) => name === "read_my_corporate_invitations")).toBe(true);
    expect(response.body[0].id).toBe(f.invitation);
  });
  it("does not reconcile forged or unauthenticated recipient queries", async () => {
    expect((await request(app).get("/api/corporate-invitations")).status).toBe(401);
    expect((await request(app).get("/api/corporate-invitations?user_id=forged")
      .set("Authorization", "Bearer fixture")).status).toBe(400);
    expect(f.notice).not.toHaveBeenCalled(); expect(f.rpc).not.toHaveBeenCalled();
  });
  it("keeps invitations available if notification persistence fails and retries on the next read", async () => {
    f.notice.mockRejectedValueOnce(new Error("Unavailable fixture inbox"));
    expect((await request(app).get("/api/corporate-invitations").set("Authorization", "Bearer fixture")).status).toBe(200);
    expect((await request(app).get("/api/corporate-invitations").set("Authorization", "Bearer fixture")).status).toBe(200);
    expect(f.notice).toHaveBeenCalledTimes(2);
  });
  it("accepts only session actor, invite version and empty server-owned payload", async () => {
    f.permissions.clear();
    expect((await post(`/api/corporate-invitations/${f.invitation}/accept`, { expected_version: 1, user_id: f.actor })).status).toBe(400);
    expect((await post(`/api/corporate-invitations/${f.invitation}/accept`, { expected_version: 1 })).status).toBe(200);
    expect(f.rpc.mock.calls[0][1]).toMatchObject({
      p_action: "accept", p_actor_id: f.actor, p_contract_id: null, p_invitation_id: f.invitation, p_payload: {},
    });
  });
  it("requires UUID idempotency keys and validates output, never claiming active access", async () => {
    const body = { expected_version: 2, seat_number: 1, email: "user@example.invalid" };
    expect((await post(`${base()}/invitations/invite`, body, "bad")).status).toBe(400);
    f.invalid = true;
    expect((await post(`${base()}/invitations/invite`, body)).status).toBe(503);
  });
});
