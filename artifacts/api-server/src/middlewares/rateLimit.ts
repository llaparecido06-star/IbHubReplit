import rateLimit from "express-rate-limit";
import { SupabaseRateLimitStore } from "../lib/distributedRateLimit.js";

/**
 * Layered rate limits.
 *
 * Two strategies:
 * 1. `apiLimiter` — broad protection on every /api/* request to soak DoS-like
 *    bursts. Generous (300/minute/IP) so legitimate dashboards that fan out
 *    many parallel reads are not affected.
 * 2. `sensitiveLimiter` — tight cap (60/minute/IP) for write/admin/billing
 *    surfaces where brute force or abuse would hurt the most.
 *
 * Counters live in PostgreSQL so all API instances enforce one shared quota.
 *
 * `keyGenerator` falls back to req.ip (which respects `app.set("trust proxy")`
 * already implied by Express 5 + the Replit proxy chain).
 */

const COMMON = {
  standardHeaders: true as const,
  legacyHeaders: false as const,
  message: { error: "Muitas requisições. Aguarde alguns instantes e tente novamente." },
};

export const apiLimiter = rateLimit({
  ...COMMON,
  windowMs: 60 * 1000,
  limit: 300,
  store: new SupabaseRateLimitStore("api"),
});

export const sensitiveLimiter = rateLimit({
  ...COMMON,
  windowMs: 60 * 1000,
  limit: 60,
  store: new SupabaseRateLimitStore("sensitive"),
});

export const analyticsIngestLimiter = rateLimit({
  ...COMMON,
  windowMs: 60 * 1000,
  limit: 120,
  store: new SupabaseRateLimitStore("analytics-ingest"),
});

/**
 * Tight limit for upload endpoints. Each request can consume tens or hundreds
 * of megabytes of memory, so even a handful of concurrent requests from one IP
 * should trigger this limiter. 20 upload requests per minute per IP is more
 * than enough for any legitimate client.
 */
export const uploadLimiter = rateLimit({
  ...COMMON,
  windowMs: 60 * 1000,
  limit: 20,
  store: new SupabaseRateLimitStore("upload"),
});
