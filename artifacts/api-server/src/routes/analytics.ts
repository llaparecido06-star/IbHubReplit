/**
 * Analytics — public visit-logging endpoint.
 *
 * POST /analytics/visit
 *   Body: { utm_source, utm_medium, utm_campaign, utm_term, utm_content,
 *           ref_page, session_id }
 *
 * Requires NO auth — called fire-and-forget from the web app whenever a UTM
 * link is opened. session_id (from sessionStorage) deduplicates page reloads
 * within the same browser session (30-min window).
 *
 * All data is stored via service-role so RLS never blocks the write.
 * Reading is intentionally restricted: only the admin panel (also via
 * service-role) queries this table.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { requireAdminPermission, resolveUserId, resolveUserIdOptional } from "../lib/planCheck.js";
import { analyticsIngestLimiter } from "../middlewares/rateLimit.js";

const supabaseUrl            = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const router: IRouter = Router();

const MAX = { path: 512, sessionId: 128, appVersion: 64 };
const PLATFORMS = new Set(["web", "ios", "android"]);
const KNOWN_SEGMENTS = new Set([
  "app", "admin", "auth", "callback", "login", "cadastro", "register", "forgot-password", "reset-password",
  "recuperar-senha", "redefinir-senha", "completar-perfil", "manutencao", "maintenance", "analytics",
  "eventos", "events", "event", "new-event", "meus-eventos", "my-events", "grupos", "groups", "grupo",
  "new-group", "group-chat", "group-settings", "mensagens", "messages", "new-message", "chat",
  "oportunidades", "opportunities", "opportunity", "new-opportunity", "job", "vagas", "adega", "wine-cellar",
  "vinhos", "wine", "add-wine", "ranking-vinho", "wine-ranking", "mercado", "mercado-ia", "market-ai",
  "market-ai-public", "market-ai-history", "market-ai-credits", "market-item", "credit-shop", "artigos",
  "artigo", "novo", "meus", "editar", "posts", "post", "create-post", "story", "story-viewer",
  "profile", "perfil", "edit-profile", "usuario", "u", "p", "empresa", "create-company", "criar-empresa",
  "manage-business-page", "my-companies", "minhas-empresas", "conexoes", "network", "notificacoes",
  "notifications", "notification-settings", "busca", "search", "salvos", "blocked-users", "bloqueados",
  "certifications", "settings", "configuracoes", "privacy-policy", "privacy-security", "politica-de-privacidade",
  "terms-of-use", "termos-de-uso", "contact", "contato", "report-bug", "reportar-bug", "subscription",
  "assinar", "sucesso", "cancelado", "referral-dashboard", "referral-ranking", "my-reports", "create-momento",
  "social-complete", "minha-conta", "comunidade-exclusiva", "excluir-conta", "not-found",
  "admins", "ai-audit", "ai-credits", "ai-feedback", "comunicacao", "crm", "financeiro", "logs",
  "marketplace", "moderacao", "momentos", "plan-builder", "presentation-slides", "slides-mercado",
  "wine-import", "campanhas", "analytics-pages", "publicacoes", "inscricoes-evento", "empresas-crm",
]);
function validString(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value);
}
function validInternalPath(value: unknown, max: number): value is string {
  return validString(value, max)
    && value.startsWith("/")
    && !value.startsWith("//")
    && !value.includes("\\")
    && !value.includes("?")
    && !value.includes("#");
}
export function normalizePageRoute(path: string): string {
  if (path === "/") return "/";
  const segments = path.split("/").filter(Boolean).slice(0, 8);
  const normalized = segments.map(segment => KNOWN_SEGMENTS.has(segment.toLowerCase()) ? segment.toLowerCase() : ":id");
  return `/${normalized.join("/")}`;
}
export function validatePageView(body: unknown): { ok: true; value: Record<string, string | null> } | { ok: false } {
  if (!body || typeof body !== "object") return { ok: false };
  const b = body as Record<string, unknown>;
  const path = b.path;
  if (!validInternalPath(path, MAX.path)) return { ok: false };
  if (!PLATFORMS.has(b.platform as string) || !validString(b.sessionId, MAX.sessionId)) return { ok: false };
  const optional: Array<[string, number]> = [["appVersion", MAX.appVersion]];
  for (const [key, max] of optional) if (b[key] !== undefined && b[key] !== null && !validString(b[key], max)) return { ok: false };
  return { ok: true, value: {
    routePattern: normalizePageRoute(b.path as string), platform: b.platform as string,
    sessionId: b.sessionId as string, appVersion: (b.appVersion as string | undefined) ?? null,
  }};
}

router.post("/analytics/page-view", analyticsIngestLimiter, async (req: Request, res: Response) => {
  // Tracking is deliberately best-effort, including malformed optional auth.
  try {
    const parsed = validatePageView(req.body);
    if (!parsed.ok) return res.status(202).json({ ok: false });
    const userId = await resolveUserIdOptional(req);
    const v = parsed.value;
    const { error } = await supabaseAdmin.from("page_views").insert({
      route_pattern: v.routePattern, platform: v.platform, session_id: v.sessionId,
      user_id: userId, app_version: v.appVersion,
    });
    if (error) req.log?.warn?.({ err: error }, "page view ingestion failed");
  } catch (err) {
    req.log?.warn?.({ err }, "page view ingestion error");
  }
  return res.status(202).json({ ok: true });
});

function dateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

router.get("/analytics/page-views", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId || !(await requireAdminPermission(req, res, userId, "admin.campaigns"))) return;
  const from = req.query.from;
  const to = req.query.to;
  if ((from !== undefined && !dateOnly(from)) || (to !== undefined && !dateOnly(to))) return res.status(400).json({ error: "Invalid date" });
  const end = (to as string | undefined) ?? new Date().toISOString().slice(0, 10);
  const start = (from as string | undefined) ?? new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const startMs = Date.parse(`${start}T00:00:00Z`), endMs = Date.parse(`${end}T00:00:00Z`);
  if (startMs > endMs || endMs - startMs > 365 * 86400000) return res.status(400).json({ error: "Date range must be at most 366 days" });
  try {
    const { data, error } = await supabaseAdmin.rpc("get_page_view_analytics", {
      p_from: start,
      p_to: end,
      p_timezone: "America/Sao_Paulo",
    });
    if (error) throw error;
    return res.json(data ?? { summary: { views: 0, visitors: 0 }, daily: [], pages: [], platforms: [] });
  } catch (err) {
    req.log?.error?.({ err }, "page view report failed");
    return res.status(500).json({ error: "internal" });
  }
});

router.post("/analytics/visit", async (req: Request, res: Response) => {
  try {
    const {
      utm_source, utm_medium, utm_campaign,
      utm_term, utm_content, ref_page, session_id,
    } = req.body ?? {};

    // Need at least one UTM param to be worth storing.
    if (!utm_source && !utm_medium && !utm_campaign) {
      return res.status(400).json({ error: "no utm params" });
    }

    // Deduplicate: if the same session already logged a visit in the last
    // 30 minutes, skip the insert to avoid counting page reloads.
    if (session_id) {
      const windowStart = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: existing } = await supabaseAdmin
        .from("campaign_visits")
        .select("id")
        .eq("session_id", session_id)
        .gte("created_at", windowStart)
        .limit(1);
      if (existing && existing.length > 0) {
        return res.json({ ok: true, deduped: true });
      }
    }

    await supabaseAdmin.from("campaign_visits").insert({
      utm_source:   utm_source   || null,
      utm_medium:   utm_medium   || null,
      utm_campaign: utm_campaign || null,
      utm_term:     utm_term     || null,
      utm_content:  utm_content  || null,
      ref_page:     ref_page     || null,
      session_id:   session_id   || null,
    });

    return res.json({ ok: true });
  } catch (err) {
    // Best-effort — never block the user on an analytics failure.
    console.error("[analytics/visit] error:", err);
    return res.json({ ok: false });
  }
});

/**
 * GET /analytics/campaign-visits
 * Admin-only: returns aggregated visit counts per source+campaign.
 * Auth is enforced by the global requireBearerToken middleware upstream.
 */
router.get("/analytics/campaign-visits", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId || !(await requireAdminPermission(req, res, userId, "admin.campaigns"))) return;
  try {
    const { data, error } = await supabaseAdmin
      .from("campaign_visits")
      .select("utm_source, utm_medium, utm_campaign, ref_page, created_at")
      .order("created_at", { ascending: false })
      .limit(10000);

    if (error) throw error;
    return res.json(data ?? []);
  } catch (err) {
    console.error("[analytics/campaign-visits] error:", err);
    return res.status(500).json({ error: "internal" });
  }
});

export default router;
