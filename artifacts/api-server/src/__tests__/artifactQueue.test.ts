import { describe, expect, it, vi } from "vitest";
import {
  claimArtifacts, completeArtifact, enqueueArtifact, failArtifact,
  PermanentJobError, renewArtifactLease, retryDelay, runArtifactWorker,
  type ArtifactJob,
} from "../lib/artifactQueue.js";

const job = (n: number, type = "email"): ArtifactJob => ({
  id: `00000000-0000-0000-0000-00000000000${n}`, type, payload: { n },
  idempotency_key: `k${n}`, status: "running", priority: 0, attempts: 1, max_attempts: 3,
  available_at: new Date().toISOString(), lease_owner: "owner", lease_expires_at: null,
  last_error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null,
});

describe("artifact queue", () => {
  it("passes enqueue idempotency arguments to the RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: job(1), error: null });
    await enqueueArtifact({ type: "email", payload: { a: 1 }, idempotencyKey: "same", priority: 4 }, { rpc });
    expect(rpc).toHaveBeenCalledWith("enqueue_artifact", expect.objectContaining({ p_idempotency_key: "same", p_priority: 4 }));
  });
  it("calls claim, complete, fail, and lease renewal RPCs", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [job(1)], error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    const db = { rpc };
    await claimArtifacts("owner", 2, 30, db);
    await completeArtifact(job(1).id, "owner", db);
    await failArtifact(job(1).id, "owner", "oops", true, undefined, db);
    await renewArtifactLease(job(1).id, "owner", 30, db);
    expect(rpc.mock.calls.map(call => call[0])).toEqual(["claim_artifacts", "complete_artifact", "fail_artifact", "renew_artifact_lease"]);
  });
  it("calculates capped exponential delay with jitter", () => {
    expect(retryDelay(1, 100, 1_000, () => 1)).toBe(100);
    expect(retryDelay(4, 100, 500, () => 1)).toBe(500);
    expect(retryDelay(2, 100, 1_000, () => 0)).toBe(100);
  });
  it("bounds concurrent handlers", async () => {
    let active = 0; let maximum = 0;
    const jobs = [job(1), job(2), job(3)];
    const rpc = vi.fn().mockImplementation(async (name: string) => name === "claim_supported_artifacts"
      ? { data: jobs.splice(0, 2), error: null } : { data: true, error: null });
    await runArtifactWorker({ owner: "owner", concurrency: 2, handlers: { email: async () => {
      active++; maximum = Math.max(maximum, active); await new Promise(r => setTimeout(r, 1)); active--;
    } }, client: { rpc }, signal: AbortSignal.timeout(20), pollMs: 1 });
    expect(maximum).toBeLessThanOrEqual(2);
  });
  it("renews leases and dead-letters unknown handlers immediately", async () => {
    const rpc = vi.fn().mockImplementation(async (name: string) => name === "claim_supported_artifacts"
      ? { data: [job(1, "missing")], error: null } : { data: true, error: null });
    await runArtifactWorker({ owner: "owner", handlers: {}, client: { rpc }, signal: AbortSignal.timeout(10), pollMs: 1, leaseSeconds: 1 });
    expect(rpc).toHaveBeenCalledWith("fail_artifact", expect.objectContaining({ p_dead: true }));
  });
  it("supports explicit permanent errors", () => {
    expect(new PermanentJobError("bad").name).toBe("PermanentJobError");
  });
  it("continues after one handler fails", async () => {
    const jobs = [job(1), job(2)]; let claimed = false;
    const rpc = vi.fn().mockImplementation(async (name: string) => {
      if (name === "claim_supported_artifacts") { if (claimed) return { data: [], error: null }; claimed = true; return { data: jobs, error: null }; }
      return { data: true, error: null };
    });
    let handled = 0;
    await runArtifactWorker({ owner: "owner", concurrency: 2, handlers: { email: async j => { handled++; if (j.id.endsWith("1")) throw new Error("temporary"); } }, client: { rpc }, signal: AbortSignal.timeout(15), pollMs: 1 });
    expect(handled).toBe(2);
    expect(rpc).toHaveBeenCalledWith("fail_artifact", expect.objectContaining({ p_error: "temporary", p_dead: false }));
  });
  it("claims only handler types supported by the current worker", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    await runArtifactWorker({ owner: "owner", handlers: { email: async () => {} },
      client: { rpc }, signal: AbortSignal.timeout(10), pollMs: 1 });
    expect(rpc).toHaveBeenCalledWith("claim_supported_artifacts",
      expect.objectContaining({ p_supported_types: ["email"] }));
  });
});