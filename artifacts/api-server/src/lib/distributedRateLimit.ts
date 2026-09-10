import { MemoryStore, type Options, type Store } from "express-rate-limit";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { logger } from "./logger.js";

type RateLimitRpcClient = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message?: string } | null;
  }>;
};

type RateLimitRow = {
  total_hits: number;
  reset_at: string;
};

const client = createSupabaseClient(
  config.EXPO_PUBLIC_SUPABASE_URL,
  config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
  "fast",
);

function parseRow(data: unknown): RateLimitRow {
  const row = Array.isArray(data) ? data[0] : data;
  if (
    !row
    || typeof row !== "object"
    || typeof (row as RateLimitRow).total_hits !== "number"
    || typeof (row as RateLimitRow).reset_at !== "string"
  ) {
    throw new Error("Invalid consume_api_rate_limit response");
  }
  return row as RateLimitRow;
}

export async function consumeDistributedRateLimit(
  key: string,
  windowSeconds: number,
  rpcClient: RateLimitRpcClient = client,
): Promise<{ totalHits: number; resetTime: Date }> {
  const { data, error } = await rpcClient.rpc("consume_api_rate_limit", {
    p_key: key,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new Error(error.message ?? "Distributed rate-limit RPC failed");
  const row = parseRow(data);
  return { totalHits: row.total_hits, resetTime: new Date(row.reset_at) };
}

export class SupabaseRateLimitStore implements Store {
  readonly localKeys = false;
  readonly prefix: string;
  private windowSeconds = 60;
  private readonly fallback = new MemoryStore();
  private unavailableUntil = 0;
  private recoveryProbe: Promise<{ totalHits: number; resetTime: Date }> | undefined;

  constructor(prefix: string, private readonly rpcClient: RateLimitRpcClient = client) {
    this.prefix = `${prefix}:`;
  }

  init(options: Options): void {
    this.windowSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
    this.fallback.init(options);
  }

  async increment(key: string) {
    if (this.unavailableUntil > 0) {
      if (Date.now() < this.unavailableUntil || this.recoveryProbe) {
        return this.fallback.increment(key);
      }
      this.recoveryProbe = consumeDistributedRateLimit(
        `${this.prefix}${key}`,
        this.windowSeconds,
        this.rpcClient,
      );
      try {
        const result = await this.recoveryProbe;
        this.unavailableUntil = 0;
        return result;
      } catch (err) {
        this.unavailableUntil = Date.now() + 10_000;
        logger.error({ err, prefix: this.prefix }, "distributed rate limit recovery probe failed");
        return this.fallback.increment(key);
      } finally {
        this.recoveryProbe = undefined;
      }
    }
    try {
      return await consumeDistributedRateLimit(`${this.prefix}${key}`, this.windowSeconds, this.rpcClient);
    } catch (err) {
      this.unavailableUntil = Date.now() + 10_000;
      logger.error({ err, prefix: this.prefix }, "distributed rate limit unavailable; using local fallback");
      return this.fallback.increment(key);
    }
  }

  async decrement(key: string): Promise<void> {
    await this.fallback.decrement(key);
    const { error } = await this.rpcClient.rpc("decrement_api_rate_limit", {
      p_key: `${this.prefix}${key}`,
    });
    if (error) throw new Error(error.message ?? "Distributed rate-limit decrement failed");
  }

  async resetKey(key: string): Promise<void> {
    await this.fallback.resetKey(key);
    const { error } = await this.rpcClient.rpc("reset_api_rate_limit", {
      p_key: `${this.prefix}${key}`,
    });
    if (error) throw new Error(error.message ?? "Distributed rate-limit reset failed");
  }
}

export async function cleanupDistributedRateLimits(limit = 1000): Promise<number> {
  const { data, error } = await client.rpc("cleanup_api_rate_limit_buckets", { p_limit: limit });
  if (error) throw new Error(error.message ?? "Distributed rate-limit cleanup failed");
  if (typeof data !== "number") throw new Error("Invalid cleanup_api_rate_limit_buckets response");
  return data;
}
