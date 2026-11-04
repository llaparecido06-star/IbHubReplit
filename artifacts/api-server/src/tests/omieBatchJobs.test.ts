import { describe, it, expect, vi } from "vitest";
import { makeOmieBatchHandler } from "../lib/omieBatchJobs.js";
import { BatchError, OMIE_BATCH_JOB } from "../lib/omieBatchModel.js";
import { batchFixture, previewFixture, ID } from "./omieBatchFixtures.js";
import type { ArtifactJob } from "../lib/artifactQueue.js";
const job = () => ({ id: ID, type: OMIE_BATCH_JOB, payload: { batchId: ID }, lease_owner: ID }) as ArtifactJob;
function setup() {
  const b = batchFixture();
  const rpc = vi.fn(async (name: string, args: any) => ({ data: name === "omie_finance_claim"
    ? structuredClone(b) : { ...b, plan: { ...b.plan, items: structuredClone(args.p_items) } }, error: null }));
  const gateway = {
    findTitle: vi.fn(async () => null), createTitle: vi.fn(async () => 10),
    findReceipt: vi.fn(async () => null), createReceipt: vi.fn(async () => 20),
    findFee: vi.fn(async () => null), createFee: vi.fn(async () => 30),
  };
  const build = vi.fn(async () => previewFixture());
  const createGateway = vi.fn(() => gateway);
  const handler = makeOmieBatchHandler({ db: { rpc } as any, build, gateway: createGateway });
  return { handler, rpc, gateway, build, createGateway };
}
describe("Approved-only outbox worker, fixtures only", () => {
  it("claims, revalidates fresh provider facts and persists successful completion", async () => {
    const h = setup(); await h.handler(job());
    expect(h.build).toHaveBeenCalledOnce();
    expect(h.rpc.mock.calls.at(-1)?.[1]).toMatchObject({ p_status: "completed" });
    const owners = new Set(h.rpc.mock.calls.map(c => c[1].p_owner));
    expect(owners.size).toBe(1);
    expect([...owners][0]).not.toBe(ID); // Never reuse shared queue owner as a fencing token.
  });
  it("missing claim/permission prevents even constructing the provider writer", async () => {
    const h = setup(); h.rpc.mockResolvedValueOnce({ data: null, error: null } as any);
    await h.handler(job());
    expect(h.build).not.toHaveBeenCalled(); expect(h.createGateway).not.toHaveBeenCalled();
  });
  it("changed payment pauses with sanitized audit, before any provider write", async () => {
    const h = setup(), p = previewFixture(); p.rows[0]!.amountCents++;
    h.build.mockResolvedValue(p); await h.handler(job());
    expect(h.createGateway).not.toHaveBeenCalled();
    expect(h.rpc.mock.calls.at(-1)?.[1]).toMatchObject({ p_status: "review", p_code: "payment_changed" });
  });
  it("a failed receipt does not produce an expense or completed batch", async () => {
    const h = setup(); h.gateway.createReceipt.mockRejectedValue(new BatchError("receipt_outcome_unknown"));
    await h.handler(job());
    expect(h.gateway.createFee).not.toHaveBeenCalled();
    expect(h.rpc.mock.calls.at(-1)?.[1]).toMatchObject({ p_status: "review", p_code: "receipt_outcome_unknown" });
  });
  it("raw provider failure bodies are not put in queue errors or audit", async () => {
    const h = setup(); h.build.mockRejectedValue(Error("fixtureSecret and confidential body"));
    await h.handler(job());
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("fixtureSecret");
    expect(h.rpc.mock.calls.at(-1)?.[1].p_code).toBe("processing_not_confirmed");
  });
});
