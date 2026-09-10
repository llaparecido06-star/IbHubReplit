import { describe, expect, it, vi, beforeEach } from "vitest";

const { info, error } = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));
vi.mock("../lib/logger.js", () => ({ logger: { info, error, warn: vi.fn() } }));
vi.mock("../lib/config.js", () => ({
  config: {
    EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(),
}));

import { runWithDistributedLease } from "../lib/distributedLease.js";

describe("runWithDistributedLease", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips the job when another owner holds the lease", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    const job = vi.fn();

    await expect(runWithDistributedLease("digest", job, { client: { rpc } })).resolves.toBe(false);
    expect(job).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      { jobName: "digest" },
      "scheduled job skipped (lease held by another instance)",
    );
  });

  it("runs, heartbeats, and releases using the same owner token", async () => {
    vi.useFakeTimers();
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    let finish!: () => void;
    const job = vi.fn().mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const running = runWithDistributedLease("digest", job, {
      client: { rpc },
      ownerToken: "00000000-0000-0000-0000-000000000001",
      leaseSeconds: 3,
    });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    finish();
    await running;

    expect(job).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenNthCalledWith(1, "acquire_cron_job_lease", expect.objectContaining({
      p_job_name: "digest", p_owner_token: "00000000-0000-0000-0000-000000000001",
    }));
    expect(rpc).toHaveBeenCalledWith("release_cron_job_lease", {
      p_job_name: "digest",
      p_owner_token: "00000000-0000-0000-0000-000000000001",
    });
    expect(rpc).toHaveBeenCalledWith("renew_cron_job_lease", expect.objectContaining({
      p_job_name: "digest", p_owner_token: "00000000-0000-0000-0000-000000000001",
    }));
    vi.useRealTimers();
  });

  it("releases the lease and rethrows job failures", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const failure = new Error("boom");

    await expect(runWithDistributedLease("digest", async () => { throw failure; }, {
      client: { rpc },
      ownerToken: "00000000-0000-0000-0000-000000000002",
    })).rejects.toBe(failure);
    expect(rpc).toHaveBeenLastCalledWith("release_cron_job_lease", {
      p_job_name: "digest",
      p_owner_token: "00000000-0000-0000-0000-000000000002",
    });
    expect(error).toHaveBeenCalledWith({ err: failure, jobName: "digest" }, "scheduled job failed");
  });
});