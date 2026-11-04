import express from "express";
import request from "supertest";
import { describe, it, expect, vi } from "vitest";
import { makeOmieBatchesRouter } from "../routes/omieBatches.js";
import { previewFixture, batchFixture, selection, ACTOR, ID, PREVIEW, REQUEST } from "./omieBatchFixtures.js";
import { OMIE_PREVIEW_JOB } from "../lib/omiePreviewJobs.js";
const base = "/api/admin/finance/omie/batches";
function setup() {
  const permissions = new Set(["finance.read", "finance.manage"]);
  let signedIn = true;
  const preview = { id: PREVIEW, type: OMIE_PREVIEW_JOB, status: "completed",
    created_at: new Date().toISOString(), payload: { requestedBy: ACTOR, result: previewFixture() } };
  const b = batchFixture(); b.status = "draft"; b.approved_by = null; b.approved_at = null;
  const operations: { table: string; filters: unknown[] }[] = [];
  const db = {
    rpc: vi.fn(async () => ({ data: b, error: null })),
    from: vi.fn((table: string) => {
      const op = { table, filters: [] as unknown[] }; operations.push(op);
      const single = () => ({ data: table === "artifact_queue" ? preview : b, error: null });
      const chain: any = { select: () => chain, eq: (...v: unknown[]) => { op.filters.push(v); return chain; },
        order: () => chain, limit: () => chain, maybeSingle: async () => single(),
        then: (resolve: any) => resolve({ data: [b], error: null }) };
      return chain;
    }),
  };
  const resolveActor = vi.fn(async (_q: any, res: any) => {
    if (!signedIn) { res.status(401).json({ error: "Autenticação necessária." }); return null; } return ACTOR;
  });
  const requirePermission = vi.fn(async (_q: any, res: any, _actor: string, permission: string) => {
    if (!permissions.has(permission)) { res.status(403).json({ error: "Acesso negado." }); return false; } return true;
  });
  const app = express(); app.use(express.json()); app.use("/api", makeOmieBatchesRouter({ db: db as any, resolveActor, requirePermission }));
  return { app, db, preview, b, permissions, operations, requirePermission, signOut: () => { signedIn = false; } };
}
const body = () => ({ request_id: REQUEST, preview_id: PREVIEW, items: [selection()] });
describe("Nominal historical finance HTTP boundary, fixture database only", () => {
  it("unauthenticated requests disclose no customer or storage data", async () => {
    const h = setup(); h.signOut();
    const r = await request(h.app).get(base);
    expect(r.status).toBe(401); expect(h.db.from).not.toHaveBeenCalled();
    expect(r.headers["cache-control"]).toBe("private, no-store");
    expect(r.headers["x-robots-tag"]).toContain("noindex");
  });
  it("manage never implies read, even on mutations", async () => {
    const h = setup(); h.permissions.delete("finance.read");
    expect((await request(h.app).post(base).send(body())).status).toBe(403);
    expect(h.db.from).not.toHaveBeenCalled(); expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("read-only delegates may review private lots but cannot approve", async () => {
    const h = setup(); h.permissions.delete("finance.manage");
    const r = await request(h.app).get(base); expect(r.status).toBe(200); expect(r.body.batches[0].items).toHaveLength(1);
    expect((await request(h.app).post(`${base}/${ID}/approve`).send({ fingerprint: "a".repeat(64), confirm: "IMPORTAR LOTE" })).status).toBe(403);
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("draft creation uses only the actor-owned fresh preview and immutable server values", async () => {
    const h = setup(), r = await request(h.app).post(base).send(body());
    expect(r.status).toBe(201);
    expect(h.operations[0]!.filters).toContainEqual(["payload->>requestedBy", ACTOR]);
    expect(h.operations[0]!.filters).toContainEqual(["type", OMIE_PREVIEW_JOB]);
    expect(h.db.rpc.mock.calls[0]).toMatchObject(["omie_finance_create", {
      p_actor: ACTOR, p_request: REQUEST, p_preview: PREVIEW, p_plan: { items: [{ payment: { amountCents: 10000, omieClientId: 900 } }] },
    }]);
  });
  it("rejects arbitrary provider method, customer, amount and unsigned actions", async () => {
    const h = setup();
    expect((await request(h.app).post(base).send({ ...body(), method: "IncluirContaReceber" })).status).toBe(400);
    expect((await request(h.app).post(base).send({ ...body(), items: [{ ...selection(), amountCents: 1 }] })).status).toBe(400);
    expect((await request(h.app).post(`${base}/${ID}/approve`).send({ fingerprint: "a".repeat(64) })).status).toBe(400);
    expect((await request(h.app).post(`${base}/${ID}/recover`).send({ request_id: REQUEST })).status).toBe(400);
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("old snapshot counts cannot authorize a new batch", async () => {
    const h = setup(); h.preview.payload.result.asOf = new Date(Date.now() - 31 * 60000).toISOString();
    const r = await request(h.app).post(base).send(body());
    expect(r.status).toBe(409); expect(r.body.code).toBe("fresh_preview_required");
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("approval passes only server-resolved actor, batch id and the frozen fingerprint", async () => {
    const h = setup();
    const r = await request(h.app).post(`${base}/${ID}/approve`).send({ fingerprint: "a".repeat(64), confirm: "IMPORTAR LOTE" });
    expect(r.status).toBe(202);
    expect(h.db.rpc.mock.calls[0]).toEqual(["omie_finance_approve", { p_actor: ACTOR, p_batch: ID, p_fingerprint: "a".repeat(64) }]);
  });
  it("recovery is a separate explicit intent with stable request id", async () => {
    const h = setup(); const input = { request_id: REQUEST, confirm: "RECUPERAR LOTE" };
    await request(h.app).post(`${base}/${ID}/recover`).send(input);
    await request(h.app).post(`${base}/${ID}/recover`).send(input);
    expect(h.db.rpc.mock.calls[0]).toEqual(h.db.rpc.mock.calls[1]);
  });
  it("revoked permissions take effect before every mutation, independent of prior reads", async () => {
    const h = setup(); await request(h.app).get(base); h.permissions.delete("finance.manage");
    expect((await request(h.app).post(`${base}/${ID}/approve`).send({ fingerprint: "a".repeat(64), confirm: "IMPORTAR LOTE" })).status).toBe(403);
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("storage and provider diagnostic bodies never leak on uncertain outcomes", async () => {
    const h = setup();
    h.db.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "fixtureSecret Customer Private" } } as any);
    const r = await request(h.app).post(`${base}/${ID}/approve`).send({ fingerprint: "a".repeat(64), confirm: "IMPORTAR LOTE" });
    expect(r.status).toBe(503);
    expect(JSON.stringify(r.body)).not.toContain("fixtureSecret"); expect(r.body.code).toBe("batch_storage_unavailable");
  });
});
