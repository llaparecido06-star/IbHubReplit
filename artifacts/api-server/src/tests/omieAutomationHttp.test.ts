import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { makeOmieAutomationRouter } from "../routes/omieAutomation.js";
import { ACTOR, OTHER, ID, REQUEST, PREVIEW, previewFixture } from "./omieBatchFixtures.js";
import { BatchError } from "../lib/omieBatchModel.js";
const path = "/api/admin/finance/omie/automation";
function setup() {
  const permissions = new Set(["finance.read","finance.manage"]);
  let loggedIn = true;
  const result = previewFixture(), control = { mode: "off", cutoff: null, epoch: null, activated_by: null,
    context: null, webhook: null, history: [] };
  const db = {
    rpc: vi.fn(async (name: string, _args: any) => ({ data: name === "omie_automation_recover"
      ? { id: ID, event_type: "invoice.paid", event_created: new Date().toISOString(), payment_id: null,
        batch_id: null, status: "queued", code: null, history: [] } : control, error: null })),
    from: vi.fn((table: string) => {
      const c: any = { select: () => c, eq: () => c, order: () => c, limit: () => c,
        single: async () => ({ data: control, error: null }),
        maybeSingle: async () => ({ data: { payload: { result } }, error: null }),
        then: (resolve: any) => resolve({ data: [], error: null }) };
      return c;
    }),
  };
  const resolveActor = vi.fn(async (_req: any, res: any) => {
    if (!loggedIn) { res.status(401).json({ error: "Autenticação necessária" }); return null; } return ACTOR;
  });
  const requirePermission = vi.fn(async (_req: any, res: any, _id: string, permission: string) => {
    if (!permissions.has(permission)) { res.status(403).json({ error: "Acesso negado" }); return false; } return true;
  });
  const verifyDestination = vi.fn(async () => ({ endpointId: "we_fixture", host: "fixture.invalid", urlFingerprint: "a".repeat(64) }));
  const app = express(); app.use(express.json());
  app.use("/api", makeOmieAutomationRouter({ db: db as any, resolveActor, requirePermission, verifyDestination }));
  return { app, db, result, control, verifyDestination, permissions, signOut: () => { loggedIn = false; } };
}
const activation = () => ({ request_id: REQUEST, action: "activate", preview_id: PREVIEW,
  flow_reviewed: true, confirm: "ATIVAR NOVAS VENDAS" });
describe("Fiscal administrative endpoint isolation",()=>{
  it("requires authentication and nominal read for fiscal history",async()=>{
    const h=setup();h.signOut();
    expect((await request(h.app).get(`${path}/fiscal`)).status).toBe(401);
    expect(h.db.from).not.toHaveBeenCalled();
    const g=setup();g.permissions.delete("finance.read");
    expect((await request(g.app).get(`${path}/fiscal`)).status).toBe(403);
  });
  it("reports OFF independently of fiscal registration and never claims emission",async()=>{
    const h=setup();const r=await request(h.app).get(`${path}/fiscal`);
    expect(r.status).toBe(200);expect(r.body).toMatchObject({mode:"off",orders:[],automaticEmission:false,generatesReceivable:false,historicalBackfill:false});
    expect(r.headers["cache-control"]).toBe("private, no-store");
  });
  it("read-only users cannot recover; exact confirmation is required",async()=>{
    const h=setup();h.permissions.delete("finance.manage");
    expect((await request(h.app).post(`${path}/fiscal/${ID}/recover`).send({request_id:REQUEST,confirm:"RECUPERAR PREPARACAO FISCAL"})).status).toBe(403);
    const g=setup();
    expect((await request(g.app).post(`${path}/fiscal/${ID}/recover`).send({request_id:REQUEST,confirm:"SIM"})).status).toBe(400);
    expect(g.db.rpc).not.toHaveBeenCalled();
  });
  it("server owns the recovery actor and cannot be supplied an alternate customer",async()=>{
    const h=setup(),body={request_id:REQUEST,confirm:"RECUPERAR PREPARACAO FISCAL"};
    expect((await request(h.app).post(`${path}/fiscal/${ID}/recover`).send({...body,p_actor:OTHER})).status).toBe(400);
    const r=await request(h.app).post(`${path}/fiscal/${ID}/recover`).send(body);
    expect(r.status).toBe(202);expect(h.db.rpc).toHaveBeenCalledWith("omie_fiscal_step",{
      p_id:ID,p_action:"recover",p_actor:ACTOR,p_request:REQUEST,
    });
  });
});
describe("Administrative automation contract with no live providers", () => {
  it("does not disclose state to unauthenticated requests", async () => {
    const h = setup(); h.signOut(); const r = await request(h.app).get(path);
    expect(r.status).toBe(401); expect(h.db.from).not.toHaveBeenCalled();
    expect(r.headers["cache-control"]).toBe("private, no-store");
  });
  it("manage without nominal read cannot view or mutate", async () => {
    const h = setup(); h.permissions.delete("finance.read");
    expect((await request(h.app).get(path)).status).toBe(403);
    expect((await request(h.app).post(`${path}/configure`).send(activation())).status).toBe(403);
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("read-only delegates see OFF but cannot activate", async () => {
    const h = setup(); h.permissions.delete("finance.manage");
    const r = await request(h.app).get(path); expect(r.body.control.mode).toBe("off"); expect(r.body.cases).toEqual([]);
    expect((await request(h.app).post(`${path}/configure`).send(activation())).status).toBe(403);
  });
  it("activation needs explicit final review, exact phrase and a fresh actor-owned preview", async () => {
    const h = setup();
    expect((await request(h.app).post(`${path}/configure`).send({ ...activation(), flow_reviewed: undefined })).status).toBe(400);
    expect((await request(h.app).post(`${path}/configure`).send({ ...activation(), confirm: "SIM" })).status).toBe(400);
    h.result.asOf = new Date(Date.now() - 31*60000).toISOString();
    expect((await request(h.app).post(`${path}/configure`).send(activation())).status).toBe(409);
    expect(h.db.rpc).not.toHaveBeenCalled(); expect(h.verifyDestination).not.toHaveBeenCalled();
  });
  it("the server owns cutoff, epoch, pinned company and responsible identity", async () => {
    const h = setup();
    expect((await request(h.app).post(`${path}/configure`).send({ ...activation(), cutoff: "2020-01-01" })).status).toBe(400);
    const r = await request(h.app).post(`${path}/configure`).send(activation()); expect(r.status).toBe(200);
    expect(h.db.rpc.mock.calls[0]).toEqual(["omie_automation_configure", {
      p_actor: ACTOR, p_request: REQUEST, p_action: "activate", p_context: h.result.financialContext, p_preview: PREVIEW,
      p_webhook: { endpointId: "we_fixture", host: "fixture.invalid", urlFingerprint: "a".repeat(64) },
    }]);
  });
  it("missing required provider topics block activation but do not invoke benefits or Omie writes", async () => {
    const h = setup(); h.verifyDestination.mockRejectedValue(new BatchError("webhook_configuration_requires_review"));
    const r = await request(h.app).post(`${path}/configure`).send(activation());
    expect(r.status).toBe(409); expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("pausing needs no provider availability or fresh preview", async () => {
    const h = setup(); h.verifyDestination.mockRejectedValue(Error("offline"));
    const r = await request(h.app).post(`${path}/configure`).send({ request_id: REQUEST, action: "pause", confirm: "PAUSAR AUTOMACAO" });
    expect(r.status).toBe(200); expect(h.verifyDestination).not.toHaveBeenCalled();
    expect(h.db.rpc.mock.calls[0]?.[1].p_action).toBe("pause");
  });
  it("recovery is explicit and repeated uncertain requests preserve the same identity", async () => {
    const h = setup(), input = { request_id: REQUEST, confirm: "RECUPERAR AUTOMACAO" };
    const first = await request(h.app).post(`${path}/cases/${ID}/recover`).send(input);
    expect(first.body.case.id).toBe(ID);
    await request(h.app).post(`${path}/cases/${ID}/recover`).send(input);
    expect(h.db.rpc.mock.calls[0]).toEqual(h.db.rpc.mock.calls[1]);
    expect((await request(h.app).post(`${path}/cases/${ID}/recover`).send({ request_id: REQUEST })).status).toBe(400);
  });
  it("a revoked manager cannot reuse a previous authorized read to pause", async () => {
    const h = setup(); await request(h.app).get(path); h.permissions.delete("finance.manage");
    expect((await request(h.app).post(`${path}/configure`).send({ request_id: REQUEST, action: "pause", confirm: "PAUSAR AUTOMACAO" })).status).toBe(403);
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("uncertain storage responses return no raw provider or customer details", async () => {
    const h = setup();
    h.db.rpc.mockResolvedValueOnce({ data: null, error: { message: "FIXTURE_SECRET private@example.invalid" } } as any);
    const r = await request(h.app).post(`${path}/configure`).send(activation());
    expect(r.status).toBe(503); expect(JSON.stringify(r.body)).not.toContain("FIXTURE_SECRET");
  });
});
