import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { makeOmieFinanceRouter } from "../routes/omieFinance.js";
import { makeOmiePreviewHandler, previewDto, cleanupOmiePreviews, OMIE_PREVIEW_JOB, OMIE_PREVIEW_TTL_MS } from "../lib/omiePreviewJobs.js";
import { OMIE_CONFIGURATION } from "../lib/omiePreviewTypes.js";
import type { ArtifactJob, enqueueArtifact } from "../lib/artifactQueue.js";
import type { omiePreviewDb } from "../lib/omiePreview.js";
const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const ID = "00000000-0000-4000-8000-000000000003";
const REQUEST = "00000000-0000-4000-8000-000000000004";
const makeJob = (changes: Partial<ArtifactJob> = {}) => ({
  id: ID, type: OMIE_PREVIEW_JOB, status: "pending", created_at: new Date().toISOString(),
  payload: { requestedBy: A, requestId: REQUEST }, lease_owner: "fixture_worker",
  ...changes,
} as ArtifactJob);
function fakeDb(rows: ArtifactJob[] = []) {
  const operations: { table: string; method: string; filters: [string, unknown][] }[] = [];
  function from(table: string) {
    const op = { table, method: "select", filters: [] as [string, unknown][] };
    operations.push(op);
    let update: Record<string, unknown> | null = null;
    const execute = () => {
      const matches = rows.filter(r => op.filters.every(([key, value]) => {
        if (key === "payload->>requestedBy") return (r.payload as { requestedBy?: string }).requestedBy === value;
        if (key.startsWith("gte:")) return String((r as unknown as Record<string, unknown>)[key.slice(4)]) >= String(value);
        if (key.startsWith("lt:")) return String((r as unknown as Record<string, unknown>)[key.slice(3)]) < String(value);
        if (key.startsWith("in:")) return (value as unknown[]).includes((r as unknown as Record<string, unknown>)[key.slice(3)]);
        return (r as unknown as Record<string, unknown>)[key] === value;
      }));
      if (update) for (const row of matches) Object.assign(row, update);
      return matches;
    };
    const q = {
      select: (_?: string) => q,
      eq: (key: string, value: unknown) => { op.filters.push([key, value]); return q; },
      gte: (key: string, value: unknown) => { op.filters.push([`gte:${key}`, value]); return q; },
      lt: (key: string, value: unknown) => { op.filters.push([`lt:${key}`, value]); return q; },
      in: (key: string, value: unknown) => { op.filters.push([`in:${key}`, value]); return q; },
      order: () => q, limit: () => q,
      update: (value: Record<string, unknown>) => { op.method = "update"; update = value; return q; },
      delete: () => { op.method = "delete"; return q; },
      maybeSingle: async () => ({ data: execute()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: execute(), error: null }).then(resolve),
    };
    return q;
  }
  return { db: { from } as unknown as ReturnType<typeof omiePreviewDb>, operations };
}
async function withServer(router: express.Router, use: (url: string) => Promise<void>) {
  const app = express(); app.use(express.json()); app.use("/api", router);
  const server: Server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const address = server.address() as { port: number };
  try { await use(`http://127.0.0.1:${address.port}/api/admin/finance/omie`); }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
function deps(rows: ArtifactJob[] = []) {
  const { db, operations } = fakeDb(rows);
  const enqueue = vi.fn(async (_input: Parameters<typeof enqueueArtifact>[0]) => makeJob());
  const resolveActor = vi.fn(async (_req: express.Request, _res: express.Response) => A);
  const requirePermission = vi.fn(async (_req: express.Request, _res: express.Response, _actor: string, _key: string) => true);
  return { db, operations, enqueue, resolveActor, requirePermission,
    configured: () => ({ omie: true, stripe: true }) };
}
describe("private Omie preview endpoints and jobs", () => {
  it("requires nominal finance.read and never queries data when permission is denied", async () => {
    const d = deps();
    d.requirePermission.mockImplementation(async (_req: unknown, res: express.Response) => { res.status(403).json({ error: "Denied" }); return false; });
    await withServer(makeOmieFinanceRouter(d), async base => {
      const response = await fetch(base); expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
    expect(d.operations).toHaveLength(0);
    expect(d.requirePermission.mock.calls[0]?.[3]).toBe("finance.read");
  });
  it("rejects unauthenticated callers before any DB access", async () => {
    const d = deps();
    const router = makeOmieFinanceRouter({ ...d, resolveActor: async (_req, res) => {
      res.status(401).json({ error: "Unauthorized" }); return null;
    } });
    await withServer(router, async base => { expect((await fetch(base)).status).toBe(401); });
    expect(d.operations).toHaveLength(0);
  });
  it("overview is own-user only, private/no-store and exposes only the proposed read-only configuration", async () => {
    const d = deps([makeJob(), makeJob({ id: B, payload: { requestedBy: B, result: { secret: "other-user-data" } } })]);
    await withServer(makeOmieFinanceRouter(d), async base => {
      const response = await fetch(base), body = await response.json() as { previews: unknown[] };
      expect(response.headers.get("x-robots-tag")).toContain("noindex");
      expect(body).toMatchObject({ mode: "read_only", configuration: OMIE_CONFIGURATION });
      expect(body.previews).toHaveLength(1);
      expect(JSON.stringify(body)).not.toContain("other-user-data");
    });
    expect(d.enqueue).not.toHaveBeenCalled();
    expect(d.operations.every(o => o.method === "select" && o.table === "artifact_queue")).toBe(true);
  });
  it("a guessed id belonging to another admin returns 404", async () => {
    const d = deps([makeJob({ payload: { requestedBy: B, requestId: REQUEST } })]);
    await withServer(makeOmieFinanceRouter(d), async base => { expect((await fetch(`${base}/previews/${ID}`)).status).toBe(404); });
  });
  it("rejects forged actors and attempts to enable invoices/imports", async () => {
    const d = deps();
    await withServer(makeOmieFinanceRouter(d), async base => {
      const response = await fetch(`${base}/previews`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: REQUEST, requestedBy: B, issueInvoices: true }) });
      expect(response.status).toBe(400);
    });
    expect(d.enqueue).not.toHaveBeenCalled();
  });
  it("repeated submissions use the same actor-scoped idempotency key and read-only job type", async () => {
    const d = deps();
    await withServer(makeOmieFinanceRouter(d), async base => {
      for (let n = 0; n < 2; n++) {
        const response = await fetch(`${base}/previews`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request_id: REQUEST }) });
        expect(response.status).toBe(202);
      }
    });
    const first = d.enqueue.mock.calls[0]?.[0];
    expect(first).toEqual(d.enqueue.mock.calls[1]?.[0]);
    expect(first).toMatchObject({ type: OMIE_PREVIEW_JOB, maxAttempts: 1,
      payload: { requestedBy: A, requestId: REQUEST }, idempotencyKey: `omie-preview:v1:${A}:${REQUEST}` });
  });
  it("an ambiguous enqueue error returns 502, preserving same-request retry rather than claiming no submission", async () => {
    const d = deps(); d.enqueue.mockRejectedValueOnce(Error("private-provider-details"));
    await withServer(makeOmieFinanceRouter(d), async base => {
      const response = await fetch(`${base}/previews`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: REQUEST }) });
      expect(response.status).toBe(502);
      const body = await response.text(); expect(body).not.toContain("private-provider-details");
    });
  });
  it("expiry hides cached results and raw queue errors", () => {
    const row = makeJob({ status: "completed", created_at: new Date(Date.now() - OMIE_PREVIEW_TTL_MS - 1).toISOString(),
      payload: { requestedBy: A, result: { private: "do-not-leak" } }, last_error: "secret-error" });
    expect(previewDto(row)).toMatchObject({ status: "expired", result: null, error_code: "preview_expired" });
    expect(JSON.stringify(previewDto(row))).not.toContain("secret-error");
    expect(previewDto(makeJob({ status: "completed" })).status).toBe("failed");
  });
  it("a revoked grant prevents provider calls even for an already queued job", async () => {
    const job = makeJob({ status: "running" }), d = fakeDb([job]), build = vi.fn();
    await makeOmiePreviewHandler({ db: d.db, canRead: async () => false, build })(job);
    expect(build).not.toHaveBeenCalled();
    expect((job.payload as { errorCode: string }).errorCode).toBe("access_revoked");
    expect(d.operations).toHaveLength(1);
    expect(d.operations[0]).toMatchObject({ table: "artifact_queue", method: "update" });
  });
  it("failure never stores provider exception text or writes to financial/profile tables", async () => {
    const job = makeJob({ status: "running" }), d = fakeDb([job]);
    await makeOmiePreviewHandler({ db: d.db, canRead: async () => true,
      build: vi.fn(async () => { throw Error("secret=do-not-store"); }) })(job);
    expect(JSON.stringify(job.payload)).not.toContain("do-not-store");
    expect((job.payload as { errorCode: string }).errorCode).toBe("preview_failed");
    expect(d.operations.every(o => o.table === "artifact_queue")).toBe(true);
    expect(d.operations[0]?.filters).toContainEqual(["lease_owner", "fixture_worker"]);
  });
  it("lease loss prevents a stale worker from overwriting a private result", async () => {
    const job = makeJob({ status: "running" }), actual = makeJob({ status: "running", lease_owner: "new_worker" });
    const d = fakeDb([actual]);
    await expect(makeOmiePreviewHandler({ db: d.db, canRead: async () => false })(job)).rejects.toThrow("omie_preview_persistence_unavailable");
    expect((actual.payload as { errorCode?: string }).errorCode).toBeUndefined();
  });
  it("retention is restricted to expired completed/dead preview jobs", async () => {
    const d = fakeDb();
    await cleanupOmiePreviews(d.db);
    expect(d.operations[0]).toMatchObject({ table: "artifact_queue", method: "delete" });
    expect(d.operations[0]?.filters).toContainEqual(["type", OMIE_PREVIEW_JOB]);
    expect(d.operations[0]?.filters).toContainEqual(["in:status", ["completed", "dead"]]);
    expect(d.operations[0]?.filters.some(([key]) => key === "lt:created_at")).toBe(true);
  });
});
