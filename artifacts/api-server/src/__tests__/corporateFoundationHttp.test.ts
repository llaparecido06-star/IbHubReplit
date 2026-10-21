import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const f = vi.hoisted(() => ({
  actor: "00000000-0000-4000-8000-000000000001",
  id: "00000000-0000-4000-8000-000000000101",
  allowed: new Set(["admin.crm_companies", "finance.read", "finance.manage"]),
  permissions: vi.fn(), rpc: vi.fn(), reads: vi.fn(),
  error: null as { code: string; message: string } | null,
  invalidResult: false, readError: false,
  tables: {} as Record<string, any[]>, replies: new Map<string, { args: string; result: any }>(),
}));
vi.mock("../lib/planCheck.js", () => ({
  resolveUserId: async (req: any, res: any) => {
    if (req.get("Authorization") !== "Bearer fixture-session") {
      res.status(401).json({ error: "Unauthorized" }); return null;
    }
    return f.actor;
  },
  requireAdminPermission: async (_req: any, res: any, _actor: string, key: string) => {
    f.permissions(key);
    if (!f.allowed.has(key)) { res.status(403).json({ error: "Forbidden" }); return false; }
    return true;
  },
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    rpc: async (name: string, args: any) => {
      f.rpc(name, args);
      if (f.error) return { data: null, error: f.error };
      if (f.invalidResult) return { data: { id: f.id, state: "active", version: 1, replayed: false }, error: null };
      const old = f.replies.get(args.p_request_id);
      if (old) return old.args === JSON.stringify(args)
        ? { data: { ...old.result, replayed: true }, error: null }
        : { data: null, error: { code: "23505", message: "private conflict details" } };
      const result = { id: args.p_contract_id ?? f.id, state: "draft",
        version: (args.p_expected_version ?? 0) + 1, replayed: false };
      f.replies.set(args.p_request_id, { args: JSON.stringify(args), result });
      return { data: result, error: null };
    },
    from(table: string) {
      if (!Object.hasOwn(f.tables, table)) throw new Error("Unexpected table: no legacy financial writes allowed");
      const filters: Record<string, unknown> = {};
      let limit = Infinity, before: string | undefined;
      const predicates: ((row: any) => boolean)[] = [];
      const results = () => f.tables[table].filter(row =>
        Object.entries(filters).every(([key, value]) => row[key] === value)
        && predicates.every(p => p(row)) && (!before || row.id < before)).slice(0, limit);
      let fields: string[] = [];
      const project = (row: any) => Object.fromEntries(fields.map(key => [key, row[key]]));
      const value = () => f.readError
        ? { data: null, error: { code: "timeout", message: "private infrastructure" } }
        : { data: results().map(project), error: null };
      const query: any = {
        select: (columns: string) => { f.reads(table, columns); fields = columns.split(","); return query; },
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        is: (key: string, value: unknown) => { predicates.push(row => (row[key] ?? null) === value); return query; },
        in: (key: string, values: unknown[]) => { predicates.push(row => values.includes(row[key])); return query; },
        gt: (key: string, value: number) => { predicates.push(row => row[key] > value); return query; },
        or: (conditions: string) => {
          const pairs = [...conditions.matchAll(/and\(contract_id\.eq\.([^,]+),version\.eq\.(\d+)\)/g)];
          predicates.push(row => pairs.some(p => row.contract_id === p[1] && row.version === Number(p[2])));
          return query;
        },
        lt: (_key: string, value: string) => { before = value; return query; },
        order: () => query,
        limit: (count: number) => { limit = count; return query; },
        maybeSingle: async () => { const result = value(); return { ...result, data: result.data?.[0] ?? null }; },
        then: (resolve: any) => resolve(value()),
      };
      return query;
    },
  }),
}));
import router from "../routes/corporateFoundation.js";
const app = express();
app.use(express.json(), router);
const base = "/admin/corporate-foundation";
const key = "00000000-0000-4000-8000-000000000201";
const user = "00000000-0000-4000-8000-000000000002";
const terms = {
  company_name: "Synthetic company", financial_contact_name: "Fixture contact",
  financial_contact_email: "fixture@example.invalid", plan_id: "empresa", seat_count: 6,
  unit_price_cents: 37499, discount_bps: 1000, billing_interval: "month",
  starts_at: "2026-11-01T00:00:00Z", ends_at: "2027-11-01T00:00:00Z",
  commercial_terms: "Synthetic terms only",
};
const send = (path: string, body: object, idempotencyKey = key) =>
  request(app).post(`${base}${path}`).set("Authorization", "Bearer fixture-session")
    .set("Idempotency-Key", idempotencyKey).send(body);
const get = (path: string) => request(app).get(`${base}${path}`)
  .set("Authorization", "Bearer fixture-session");

beforeEach(() => {
  f.allowed = new Set(["admin.crm_companies", "finance.read", "finance.manage"]);
  f.permissions.mockClear(); f.rpc.mockClear(); f.reads.mockClear();
  f.error = null; f.invalidResult = false; f.readError = false; f.replies.clear();
  const stamp = "2026-10-21T12:00:00Z";
  const snapshot = { id: "empresa", name: "Exclusive", features: ["mercado:ano"],
    ai_search_credits: 75, reveal_credits: 20, delivery_strategy: "NONE" };
  const detailTerms = { ...terms, seat_count: 1 };
  f.tables = {
    corporate_contracts: [{ id: f.id, state: "draft", current_version: 1,
      created_by: f.actor, created_at: stamp, updated_at: stamp }],
    corporate_contract_revisions: [{ contract_id: f.id, version: 1, terms: detailTerms,
      plan_snapshot: snapshot, gross_cents: 37499, total_cents: 33749, created_by: f.actor, created_at: stamp }],
    corporate_seats: [{ contract_id: f.id, seat_number: 1, assigned_user_id: user, updated_at: stamp }],
    corporate_wallets: ["ai", "reveal"].map((kind, index) => ({
      id: `00000000-0000-4000-8000-00000000030${index}`, contract_id: f.id, seat_number: 1,
      credit_kind: kind, quota: kind === "ai" ? 75 : 20, remaining: 0, cycle_start: null, expires_at: null,
    })),
    access_foundation_events: [{ id: key, entity_kind: "corporate", entity_id: f.id,
      actor_id: f.actor, action: "create", version: 1, occurred_at: stamp }],
    individual_guest_agreements: [{ id: f.id, owner_user_id: user, guest_user_id: null,
      eligibility_source: "new_individual", source_reference: "fixture-offer", state: "draft",
      version: 1, plan_snapshot: { ...snapshot, id: "executivo" }, created_by: f.actor, created_at: stamp }],
  };
});

describe("corporate foundation HTTP — synthetic provider-free fixtures", () => {
  it("requires an authenticated session on reads and writes", async () => {
    expect((await request(app).get(`${base}/contracts`)).status).toBe(401);
    expect((await request(app).post(`${base}/contracts`).send(terms)).status).toBe(401);
    expect(f.rpc).not.toHaveBeenCalled(); expect(f.reads).not.toHaveBeenCalled();
  });
  it("requires both CRM-company access and the named financial capability", async () => {
    f.allowed.delete("finance.manage");
    expect((await send("/contracts", terms)).status).toBe(403);
    expect(f.permissions.mock.calls.map(call => call[0])).toEqual(["admin.crm_companies", "finance.manage"]);
    expect(f.rpc).not.toHaveBeenCalled();
    f.allowed.delete("admin.crm_companies");
    expect((await get("/contracts")).status).toBe(403);
    expect(f.reads).not.toHaveBeenCalled();
  });
  it("does not imply finance.read from finance.manage", async () => {
    f.allowed.delete("finance.read");
    expect((await get("/contracts")).status).toBe(403);
    expect((await send("/contracts", terms)).status).toBe(201);
  });
  it.each(["basico", "professional", "empresa", "executivo"])("accepts one canonical plan: %s", async plan_id => {
    const result = await send("/contracts", { ...terms, plan_id });
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ id: f.id, version: 1, state: "draft", replayed: false });
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(f.rpc).toHaveBeenCalledWith("manage_corporate_draft", {
      p_actor_id: f.actor, p_request_id: key, p_action: "create", p_contract_id: null,
      p_expected_version: null, p_payload: { ...terms, plan_id },
    });
  });
  it.each([
    { plan_id: ["basico", "empresa"] }, { plan_id: "exclusive" }, { seat_count: 0 },
    { seat_count: 1.5 }, { seat_count: 1001 }, { discount_bps: -1 }, { discount_bps: 10001 },
    { unit_price_cents: -1 }, { unit_price_cents: 1.5 }, { financial_contact_email: "not-email" },
    { ends_at: "2026-01-01T00:00:00Z" }, { state: "active" }, { actor_id: user },
    { ai_search_credits: 999 }, { features: ["mercado:apresentacoes"] }, { legacy: true },
  ])("rejects malformed terms and injected financial/access fields: %j", async patch => {
    expect((await send("/contracts", { ...terms, ...patch })).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("requires a stable UUID request key for mutations", async () => {
    expect((await request(app).post(`${base}/contracts`).set("Authorization", "Bearer fixture-session").send(terms)).status).toBe(400);
    expect((await send("/contracts", terms, "not-a-key")).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("returns the same draft after a repeated request without a second creation", async () => {
    expect((await send("/contracts", terms)).status).toBe(201);
    const repeat = await send("/contracts", terms);
    expect(repeat.status).toBe(200); expect(repeat.body.replayed).toBe(true);
    expect(f.replies.size).toBe(1);
    expect((await send("/contracts", { ...terms, seat_count: 8 })).status).toBe(409);
  });
  it.each([
    ["revise", { expected_version: 2, terms }],
    ["assign", { expected_version: 2, seat_number: 1, user_id: user }],
    ["release", { expected_version: 2, seat_number: 1 }],
  ])("dispatches %s with server identity, version and payload", async (action, body) => {
    const result = await send(`/contracts/${f.id}/${action}`, body);
    expect(result.status).toBe(200);
    const args = f.rpc.mock.calls[0][1];
    expect(args.p_actor_id).toBe(f.actor); expect(args.p_expected_version).toBe(2);
    expect(args.p_action).toBe(action); expect(args.p_contract_id).toBe(f.id);
    expect(args.p_payload).not.toHaveProperty("expected_version");
  });
  it("rejects invalid paths, missing versions and extra assignment fields", async () => {
    expect((await get("/contracts/not-uuid")).status).toBe(400);
    expect((await get("/contracts?state=active")).status).toBe(400);
    expect((await send(`/contracts/${f.id}/assign`, { seat_number: 1, user_id: user })).status).toBe(400);
    expect((await send(`/contracts/${f.id}/assign`, {
      expected_version: 1, seat_number: 1, user_id: user, remaining: 75,
    })).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each([["40001", 409], ["23505", 409], ["P0002", 404], ["42501", 403], ["22023", 400], ["PGRST202", 503], ["timeout", 503]])(
    "handles %s as %s without disclosing provider or personal details", async (code, status) => {
      f.error = { code: String(code), message: "private credentials/account info" };
      const result = await send("/contracts", terms);
      expect(result.status).toBe(status); expect(result.text).not.toMatch(/credentials|account info/);
    },
  );
  it("fails closed on a malformed or activating mutation response", async () => {
    f.invalidResult = true;
    expect((await send("/contracts", terms)).status).toBe(503);
  });
  it("reads bounded draft details, zero balances and identity-only history", async () => {
    const result = await get(`/contracts/${f.id}`);
    expect(result.status).toBe(200);
    expect(result.body.wallets.map((wallet: any) => wallet.remaining)).toEqual([0, 0]);
    expect(result.body.history[0].actor_id).toBe(f.actor);
    expect(result.body.history[0]).not.toHaveProperty("request");
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(f.reads.mock.calls.every(call => !call[1].includes("*"))).toBe(true);
  });
  it("distinguishes a missing draft from unavailable or corrupt data", async () => {
    f.tables.corporate_contracts = [];
    expect((await get(`/contracts/${f.id}`)).status).toBe(404);
    f.readError = true;
    expect((await get("/contracts")).status).toBe(503);
  });
  it("refuses a draft view with funded wallets", async () => {
    f.tables.corporate_wallets[0].remaining = 1;
    expect((await get(`/contracts/${f.id}`)).status).toBe(503);
  });
  it("lists exact revision summaries without contacts, wallet data or legacy rows", async () => {
    const old = f.tables.corporate_contract_revisions[0];
    f.tables.corporate_contract_revisions.push({
      ...old, version: 9, terms: { ...old.terms, company_name: "Wrong revision" },
    });
    const res = await get("/contract-summaries");
    expect(res.status).toBe(200);
    expect(res.body.contracts).toEqual([{
      id: f.id, state: "draft", current_version: 1, updated_at: old.created_at,
      company_name: terms.company_name, plan_id: "empresa", plan_name: "Exclusive",
      seat_count: 1, total_cents: 33749, billing_interval: "month",
      starts_at: terms.starts_at, ends_at: terms.ends_at,
    }]);
    expect(JSON.stringify(res.body)).not.toContain(terms.financial_contact_email);
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.reads.mock.calls.map(c => c[0])).toEqual(["corporate_contracts", "corporate_contract_revisions"]);
    expect(res.headers["cache-control"]).toBe("no-store");
  });
  it("fails closed for incomplete summaries and validates cursor and permissions", async () => {
    f.tables.corporate_contract_revisions = [];
    expect((await get("/contract-summaries")).status).toBe(503);
    expect((await get("/contract-summaries?before=bad")).status).toBe(400);
    expect((await get("/contract-summaries?search=private")).status).toBe(400);
    f.allowed.delete("finance.read");
    expect((await get("/contract-summaries")).status).toBe(403);
  });
  it("paginates summaries at 25 drafts with a stable UUID cursor", async () => {
    const original = f.tables.corporate_contracts[0];
    const revision = f.tables.corporate_contract_revisions[0];
    f.tables.corporate_contracts = Array.from({ length: 26 }, (_, n) => ({
      ...original, id: `00000000-0000-4000-8000-${String(999 - n).padStart(12, "0")}`,
    }));
    f.tables.corporate_contract_revisions = f.tables.corporate_contracts.map(c => ({
      ...revision, contract_id: c.id,
    }));
    const first = await get("/contract-summaries");
    expect(first.status).toBe(200); expect(first.body.contracts).toHaveLength(25);
    expect(first.body.next_cursor).toBe(first.body.contracts[24].id);
    const next = await get(`/contract-summaries?before=${first.body.next_cursor}`);
    expect(next.body.contracts).toHaveLength(1); expect(next.body.next_cursor).toBeNull();
  });
  it("serves only active paid canonical catalog plans, without provider identifiers", async () => {
    const snap = f.tables.corporate_contract_revisions[0].plan_snapshot;
    f.tables.plans = [
      { ...snap, is_active: true, price_cents: 37499, stripe_price_id: "private" },
      { ...snap, id: "basico", is_active: false, price_cents: 100 },
      { ...snap, id: "professional", is_active: true, price_cents: 0 },
      { ...snap, id: "legacy", is_active: true, price_cents: 100 },
    ];
    const res = await get("/catalog");
    expect(res.status).toBe(200); expect(res.body).toEqual([snap]);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(f.rpc).not.toHaveBeenCalled();
    f.allowed.delete("admin.crm_companies");
    expect((await get("/catalog")).status).toBe(403);
  });
  it("distinguishes an empty from an unavailable catalog and rejects malformed snapshots", async () => {
    f.tables.plans = [];
    expect((await get("/catalog")).body).toEqual([]);
    f.readError = true;
    expect((await get("/catalog")).status).toBe(503);
    f.readError = false;
    f.tables.plans = [{ id: "empresa", is_active: true, price_cents: 1 }];
    expect((await get("/catalog")).status).toBe(503);
  });
  it.each(["new_individual", "courtesy_explicit"])("prepares a guest intent, not an entitlement: %s", async eligibility_source => {
    const result = await send("/guest-drafts", {
      owner_user_id: user, eligibility_source, source_reference: "fixture-offer",
    });
    expect(result.status).toBe(201); expect(result.body.state).toBe("draft");
    expect(f.rpc.mock.calls[0][0]).toBe("create_individual_guest_draft");
    const data = await get(`/guest-drafts/${f.id}`);
    expect(data.status).toBe(200);
    expect(data.body.plan_snapshot.id).toBe("executivo");
  });
  it("does not allow automatic courtesy, existing-offer bypass, self-invitation or injected verification", async () => {
    const valid = { owner_user_id: user, eligibility_source: "new_individual", source_reference: "fixture" };
    for (const patch of [
      { guest_user_id: user }, { eligibility_source: "existing_individual" },
      { eligibility_source: "courtesy_automatic" }, { eligibility_verified: true }, { state: "active" },
    ]) expect((await send("/guest-drafts", { ...valid, ...patch })).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
});

it("returns nonzero active wallets and cycle dates instead of enforcing draft-zero balances", async () => {
  f.tables.corporate_contracts[0].state = "active";
  for (const wallet of f.tables.corporate_wallets) {
    wallet.remaining = wallet.credit_kind === "ai" ? 61 : 17;
    wallet.cycle_start = "2026-10-21T12:00:00Z";
    wallet.expires_at = "2026-11-21T12:00:00Z";
  }
  const response = await get(`/contracts/${f.id}`);
  expect(response.status).toBe(200);
  expect(response.body.contract.state).toBe("active");
  expect(response.body.wallets).toEqual(expect.arrayContaining([
    expect.objectContaining({ credit_kind: "ai", remaining: 61, quota: 75, expires_at: "2026-11-21T12:00:00Z" }),
    expect.objectContaining({ credit_kind: "reveal", remaining: 17, quota: 20 }),
  ]));
  expect(f.rpc).not.toHaveBeenCalled();
});

it.each(["corporate_invite", "corporate_resend", "corporate_cancel", "corporate_accept"])(
  "returns the current revision and %s audit event together through the real detail route", async action => {
    f.tables.corporate_contracts[0].current_version = 2;
    f.tables.corporate_contract_revisions[0].version = 2;
    f.tables.access_foundation_events.push({
      id: "00000000-0000-4000-8000-000000000299", entity_kind: "corporate", entity_id: f.id,
      actor_id: f.actor, action, version: 2, occurred_at: "2026-10-21T13:00:00Z",
    });
    const response = await get(`/contracts/${f.id}`);
    expect(response.status).toBe(200);
    expect(response.body.contract.current_version).toBe(2);
    expect(response.body.history).toEqual(expect.arrayContaining([expect.objectContaining({ action, version: 2 })]));
    expect(f.rpc).not.toHaveBeenCalled();
  },
);
