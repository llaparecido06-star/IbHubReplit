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
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";

const supabaseUrl            = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const router: IRouter = Router();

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
