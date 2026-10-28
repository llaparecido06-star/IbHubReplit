import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import { multipartErrorHandler } from "./lib/multipartSecurity.js";
import pinoHttp from "pino-http";
import router from "./routes";
import postShareRouter from "./routes/postShare";
import articleShareRouter from "./routes/articleShare";
import revenuecatRouter from "./routes/revenuecat.js";
import { revenuecatWebhookRouter } from "./routes/revenuecatWebhook.js";
import { logger } from "./lib/logger";
import { config, buildAllowedOrigins } from "./lib/config";
import { apiLimiter, sensitiveLimiter, uploadLimiter } from "./middlewares/rateLimit";
import { requireBearerToken } from "./middlewares/requireBearerToken";
import { APEX_HOST, CANONICAL_HOST } from "./lib/canonicalUrl";

const app: Express = express();

// Trust the Replit proxy chain so req.ip / X-Forwarded-For are honored
// (required for accurate rate limiting per real client IP).
app.set("trust proxy", 1);

// Canonical-host redirect: any traffic that hits the API on the bare apex
// `ibhub.com.br` is 301'd to the www variant so the canonical URL matches
// what the app emits in share links and OpenGraph tags. The redirect only
// triggers when the deploy is actually serving these hosts (not in dev).
app.use((req: Request, res: Response, next: NextFunction) => {
  const host = (req.headers.host ?? "").toLowerCase().split(":")[0];
  if (host === APEX_HOST) {
    res.redirect(301, `https://${CANONICAL_HOST}${req.originalUrl}`);
    return;
  }
  next();
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// ─── Security headers ──────────────────────────────────────────────────────
// Helmet sets a sensible baseline of security headers (X-Content-Type-Options,
// X-Frame-Options, Strict-Transport-Security, etc.). We disable the default
// CSP because the API only serves JSON; the web/mobile artifacts manage their
// own CSP. We also disable cross-origin embedder/opener restrictions to keep
// API responses embeddable from the proxied frontends.
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

// ─── CORS ──────────────────────────────────────────────────────────────────
// In production: only the published REPLIT_DOMAINS are allowed.
// In development: also REPLIT_DEV_DOMAIN, REPLIT_EXPO_DEV_DOMAIN, and localhost.
// Server-to-server requests (no Origin header, e.g. cron jobs, webhooks,
// curl/Postman) are always allowed.
const allowed = buildAllowedOrigins();
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowed === true) return callback(null, true);
      const ok = allowed.some((entry) =>
        entry instanceof RegExp ? entry.test(origin) : entry === origin,
      );
      if (ok) return callback(null, true);
      logger.warn({ origin, allowed }, "CORS: rejected origin");
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  }),
);

// Stripe webhook must receive the raw body for signature verification
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }));

// ─── Upload route hardening ─────────────────────────────────────────────────
// Both middlewares are intentionally placed BEFORE any body parsers so that
// unauthenticated or over-rate-limit requests are rejected before Node
// allocates memory for large payloads (prevents memory-exhaustion DoS).
app.use("/api/uploads", uploadLimiter);
app.use("/api/uploads", requireBearerToken);

// Legacy base64 upload endpoints still need a larger JSON parser. Multipart
// chat/video routes stream through temporary files and do not use this parser.
app.use("/api/uploads", express.json({ limit: "75mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "75mb" }));

// ─── Rate limiting ─────────────────────────────────────────────────────────
// Tight cap on the highest-risk surfaces (admin actions, billing/checkout,
// chat sends, push notifications), then a broad cap on the rest of the API.
// Webhooks and the unauthenticated health probes are exempted so external
// services and monitors aren't throttled.
app.use("/api/healthz", (_req, _res, next) => next());
app.use("/api/readyz", (_req, _res, next) => next());
app.use((req, _res, next) => {
  if (
    req.path === "/api/stripe/webhook"
    || req.path === "/api/revenuecat/webhook"
    || req.path === "/api/healthz"
    || req.path === "/api/readyz"
  ) return next();
  return apiLimiter(req as Request, _res, next);
});
app.use("/api/admin", sensitiveLimiter);
app.use("/api/individual-guest", sensitiveLimiter);
app.use("/api/corporate-invitations", sensitiveLimiter);
app.use("/api/email/crm-unsubscribe", sensitiveLimiter);
app.use("/api/stripe", sensitiveLimiter);
app.use("/api/messages", sensitiveLimiter);
app.use("/api/push", sensitiveLimiter);

// Provider authentication is performed by this exact server-to-server route,
// before the app-user JWT gate. No other RevenueCat route bypasses that gate.
app.use("/api/revenuecat", revenuecatWebhookRouter);
app.use("/api/revenuecat", requireBearerToken);
app.use("/api/revenuecat", sensitiveLimiter);
app.use("/api/revenuecat", revenuecatRouter);

// ─── Global auth gate ──────────────────────────────────────────────────────
// Every /api route now requires a valid Bearer token by default.
// Paths that are legitimately public are explicitly whitelisted below so that
// a new route cannot accidentally be reachable without auth.
//
// Skip-list (no token required):
//   • /auth/*          — login, reset-password and other auth flows
//   • /healthz         — uptime monitoring probes
//   • /readyz          — dependency readiness monitoring
//   • /stripe/webhook  — Stripe signature-verified webhook
//   • /email/unsubscribe — signed unsubscribe link
//   • /crash           — explicitly unauthenticated crash reporter
//   • POST /event-registrations — public event signup from the landing page
//   • POST /event-referrals/visit — privacy-safe referral attribution
//   • GET /wines/*     — public wine catalogue (read-only, no PII)
//
// /uploads and /revenuecat already have their own requireBearerToken calls
// above; we skip them here to avoid double-validating the JWT on every
// upload or IAP request.
const UNAUTHED_EXACT_PATHS = new Set([
  "/healthz",
  "/readyz",
  "/stripe/webhook",
  "/stripe/sales-catalog",
  "/email/unsubscribe",
  "/email/crm-unsubscribe",
  "/crash",
  "/event-registrations",
  "/event-referrals/visit",
  // IA de Mercado — metadados públicos (sem PII): opções de filtro e perfil
  // das bases (o chat em si continua exigindo token + gate de admin).
  "/market-ai/filters",
  "/market-ai/base-info",
]);

app.use("/api", (req: Request, res: Response, next: NextFunction) => {
  // Already gated individually — skip double validation
  if (req.path.startsWith("/uploads") || req.path.startsWith("/revenuecat")) return next();
  // Auth flows are public by definition
  if (req.path.startsWith("/auth/") || req.path === "/auth") return next();
  // Exact-path whitelist
  if (UNAUTHED_EXACT_PATHS.has(req.path)) return next();
  // Public wine catalogue: allow GET requests without a token so
  // unauthenticated share previews and search-engine crawlers can read wines.
  // All mutations (POST /wines, POST /wines/:id/reviews, etc.) still require auth.
  if (req.method === "GET" && req.path.startsWith("/wines")) return next();
  // Public article reads: GET /articles/** is allowed without auth so share links
  // work for non-members (content gate is enforced on the frontend). Endpoints
  // that expose user-specific data (/mine, /my-identities) still require auth.
  if (
    req.method === "GET" &&
    req.path.startsWith("/articles") &&
    !req.path.startsWith("/articles/mine") &&
    !req.path.startsWith("/articles/my-identities")
  ) return next();
  // Campaign visit logging — fire-and-forget from the web/mobile app.
  // No PII is stored; deduplication is handled in the route handler.
  if (req.method === "POST" && req.path === "/analytics/visit") return next();
  // First-party page analytics is public and best-effort; the handler
  // optionally resolves (but never requires) a Bearer token.
  if (req.method === "POST" && req.path === "/analytics/page-view") return next();
  // Public market teaser — 4 recent posts shown on the unauthenticated /mercado page.
  if (req.method === "GET" && req.path === "/market/preview") return next();
  return requireBearerToken(req, res, next);
});

app.use("/api", router);

// ─── Public share previews ─────────────────────────────────────────────────
// `/post/:id` — per-post OG meta injection (WhatsApp/Twitter/etc. unfurling).
// `/app/artigos/:slug` — per-article OG meta injection (same pattern).
// Both intercept the path before the static-file handler so bots see enriched
// <head> tags while real users still get the React SPA hydrating as normal.
app.use("/", postShareRouter);
app.use("/", articleShareRouter);

// ─── Error handlers ────────────────────────────────────────────────────────
// Convert CORS rejections (and other Error()s from middlewares) into clean
// JSON responses instead of letting Express render its default HTML error
// page (which can leak stack traces in development).
app.use(multipartErrorHandler);
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes("not allowed by CORS")) {
    res.status(403).json({ error: "CORS_REJECTED", message });
    return;
  }
  const code = (err as { code?: string })?.code;
  const explicitStatus = Number((err as { statusCode?: number })?.statusCode);
  if (code === "LIMIT_FILE_SIZE") {
    res.status(413).json({ error: "Arquivo excede o tamanho máximo permitido." });
    return;
  }
  if (explicitStatus >= 400 && explicitStatus < 500) {
    res.status(explicitStatus).json({ error: message });
    return;
  }
  logger.error({ err }, "Unhandled error");
  res.status(500).json({ error: "INTERNAL_ERROR" });
});

// Surface the boot configuration so an operator can sanity-check what's loaded.
logger.info(
  {
    nodeEnv: config.NODE_ENV,
    corsAllowed: allowed === true ? "ALL (dev fallback)" : allowed,
  },
  "API server configured",
);

export default app;
