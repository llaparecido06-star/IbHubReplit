import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeDistributedRateLimit, SupabaseRateLimitStore } from "../lib/distributedRateLimit.js";

describe("distributed rate limiter", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it("maps the atomic RPC result to express-rate-limit fields", async () => {
    const rpcCalls: unknown[] = [];
    const rpcClient = {
      rpc: async (name: string, args: Record<string, unknown>) => {
        rpcCalls.push({ name, args });
        return {
          data: [{ total_hits: 7, reset_at: "2026-09-10T20:31:00.000Z" }],
          error: null,
        };
      },
    };

    await expect(consumeDistributedRateLimit("api:127.0.0.1", 60, rpcClient))
      .resolves.toEqual({
        totalHits: 7,
        resetTime: new Date("2026-09-10T20:31:00.000Z"),
      });
    expect(rpcCalls).toEqual([{
      name: "consume_api_rate_limit",
      args: { p_key: "api:127.0.0.1", p_window_seconds: 60 },
    }]);
  });

  it("uses a separate prefix and the configured window", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const store = new SupabaseRateLimitStore("upload", {
      rpc: async (_name, args) => {
        calls.push(args);
        return {
          data: [{ total_hits: 1, reset_at: "2026-09-10T20:32:00.000Z" }],
          error: null,
        };
      },
    });
    store.init({ windowMs: 90_001 } as never);

    await store.increment("client");

    expect(calls).toEqual([{
      p_key: "upload:client",
      p_window_seconds: 91,
    }]);
  });

  it("propagates database failures from the raw RPC helper", async () => {
    const rpcClient = {
      rpc: async () => ({
        data: null,
        error: { message: "database unavailable" },
      }),
    };

    await expect(consumeDistributedRateLimit("api:key", 60, rpcClient))
      .rejects.toThrow("database unavailable");
  });

  it("degrades to a local limiter when the shared store is unavailable", async () => {
    const store = new SupabaseRateLimitStore("sensitive", {
      rpc: async () => ({ data: null, error: { message: "database unavailable" } }),
    });
    store.init({ windowMs: 60_000 } as never);

    await expect(store.increment("client")).resolves.toMatchObject({ totalHits: 1 });
    await expect(store.increment("client")).resolves.toMatchObject({ totalHits: 2 });
  });

  it("implements reset against both local and shared stores", async () => {
    const calls: string[] = [];
    const store = new SupabaseRateLimitStore("api", {
      rpc: async (name) => {
        calls.push(name);
        return { data: null, error: null };
      },
    });
    store.init({ windowMs: 60_000 } as never);

    await store.resetKey("client");

    expect(calls).toEqual(["reset_api_rate_limit"]);
  });

  it("allows only one shared recovery probe after the circuit opens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-10T21:00:00.000Z"));
    let rpcCalls = 0;
    let resolveProbe: ((value: {
      data: Array<{ total_hits: number; reset_at: string }>;
      error: null;
    }) => void) | undefined;
    const store = new SupabaseRateLimitStore("api", {
      rpc: async () => {
        rpcCalls += 1;
        if (rpcCalls === 1) return { data: null, error: { message: "database unavailable" } };
        return new Promise((resolve) => {
          resolveProbe = resolve;
        });
      },
    });
    store.init({ windowMs: 60_000 } as never);

    await store.increment("client");
    vi.advanceTimersByTime(10_000);

    const probe = store.increment("client");
    const fallbackRequests = Array.from({ length: 20 }, () => store.increment("client"));
    await Promise.all(fallbackRequests);
    expect(rpcCalls).toBe(2);

    resolveProbe?.({
      data: [{ total_hits: 1, reset_at: "2026-09-10T21:01:10.000Z" }],
      error: null,
    });
    await expect(probe).resolves.toMatchObject({ totalHits: 1 });
    expect(rpcCalls).toBe(2);
  });
});