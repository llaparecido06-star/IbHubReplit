import { Router, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import { enqueueArtifact } from "../lib/artifactQueue.js";
import { ARTIFACT_JOB_TYPES } from "../lib/queueHandlers.js";

const router = Router();
const db = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);
const IdParams = z.object({ id: z.string().uuid() });
const MarketplaceUpdate = z.object({ is_active: z.boolean() }).strict();

async function gate(req: Request, res: Response, permission: string): Promise<boolean> {
  const userId = await resolveUserId(req, res);
  return !!userId && await requireAdminPermission(req, res, userId, permission);
}

router.get("/admin/dashboard/stats", async (req, res) => {
  if (!(await gate(req, res, "admin.dashboard"))) return;
  const now = new Date();
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const week = new Date(Date.now() - 7 * 86400000);
  const real = () => db.from("profiles").select("id", { count: "exact", head: true }).not("full_name", "like", "[Campanha]%") as any;
  const [users, posts, stories, subs, todayR, yesterdayR, weekR] = await Promise.all([
    real(), db.from("posts").select("id", { count: "exact", head: true }),
    db.from("stories").select("id", { count: "exact", head: true }).gt("expires_at", now.toISOString()),
    real().neq("plan", "gratuito"), real().gte("created_at", today.toISOString()),
    real().gte("created_at", yesterday.toISOString()).lt("created_at", today.toISOString()),
    real().gte("created_at", week.toISOString()),
  ]);
  res.json({
    totalUsers: users.count ?? 0, totalPosts: posts.count ?? 0, activeStories: stories.count ?? 0,
    activeSubscribers: subs.count ?? 0, todaySignups: todayR.count ?? 0,
    yesterdaySignups: yesterdayR.count ?? 0, weekSignups: weekR.count ?? 0,
  });
});

router.get("/admin/dashboard/growth", async (req, res) => {
  if (!(await gate(req, res, "admin.dashboard"))) return;
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data } = await db.from("profiles").select("created_at").not("full_name", "like", "[Campanha]%").gte("created_at", since).order("created_at");
  const grouped: Record<string, number> = {};
  for (const row of (data ?? []) as Array<{ created_at: string }>) {
    const d = new Date(row.created_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    grouped[key] = (grouped[key] ?? 0) + 1;
  }
  const growth = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.now() - (29 - i) * 86400000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { date: key, count: grouped[key] ?? 0 };
  });
  res.json({ growth });
});

router.get("/admin/dashboard/plans", async (req, res) => {
  if (!(await gate(req, res, "admin.dashboard"))) return;
  const { data } = await db.from("profiles").select("plan");
  const grouped: Record<string, number> = {};
  for (const row of (data ?? []) as Array<{ plan: string | null }>) {
    const plan = row.plan ?? "gratuito"; grouped[plan] = (grouped[plan] ?? 0) + 1;
  }
  res.json({ plans: Object.entries(grouped).map(([plan, count]) => ({ plan, count })).sort((a, b) => b.count - a.count) });
});

router.get("/admin/dashboard/posts-by-type", async (req, res) => {
  if (!(await gate(req, res, "admin.dashboard"))) return;
  const { data } = await db.from("posts").select("image_url, poll");
  let texto = 0, imagem = 0, enquete = 0;
  for (const row of (data ?? []) as Array<{ image_url: string | null; poll: Record<string, unknown> | null }>) {
    if (row.poll && typeof row.poll === "object") enquete++; else if (row.image_url) imagem++; else texto++;
  }
  res.json({ posts: [{ label: "Texto", v: texto }, { label: "Imagem", v: imagem }, { label: "Enquete", v: enquete }] });
});

router.get("/admin/dashboard/credits/daily", async (req, res) => {
  if (!(await gate(req, res, "admin.dashboard"))) return;
  const days = Math.min(Math.max(parseInt(String(req.query.days ?? "30"), 10) || 30, 1), 90);
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const { data, error } = await db.from("ai_credit_usage_log").select("credit_type,created_at").gte("created_at", since).order("created_at");
  if (error) { res.status(500).json({ error: error.message }); return; }
  const map: Record<string, { ai_search: number; bi_reveal: number; market_ia: number }> = {};
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    map[date] = { ai_search: 0, bi_reveal: 0, market_ia: 0 };
  }
  for (const row of (data ?? []) as Array<{ credit_type: string; created_at: string }>) {
    const counts = map[row.created_at.slice(0, 10)]; if (!counts) continue;
    if (row.credit_type === "ai_search") counts.ai_search++; else if (row.credit_type === "bi_reveal") counts.bi_reveal++; else if (row.credit_type === "market_ia") counts.market_ia++;
  }
  res.json({ daily: Object.entries(map).map(([date, c]) => ({ date, ...c, total: c.ai_search + c.bi_reveal + c.market_ia })) });
});

router.post("/admin/dashboard/brevo-sync", async (req, res) => {
  if (!(await gate(req, res, "admin.dashboard"))) return;
  try {
    const job = await enqueueArtifact({
      type: ARTIFACT_JOB_TYPES.brevoSync,
      payload: { source: "legacy-admin" },
      idempotencyKey: `manual:${ARTIFACT_JOB_TYPES.brevoSync}:legacy:${Date.now()}`,
    });
    res.status(202).json({ ok: true, queued: true, jobId: job.id });
  } catch (e: any) {
    res.status(503).json({ error: "Falha ao agendar sincronização", detail: e?.message });
  }
});

router.get("/admin/momentos", async (req, res) => {
  if (!(await gate(req, res, "admin.momentos"))) return;
  const [stories, views, likes] = await Promise.all([
    db.from("stories").select("id,user_id,image_url,expires_at,created_at,profile:profiles!stories_user_id_fkey(full_name,username)").order("created_at", { ascending: false }),
    db.from("story_views").select("id", { count: "exact", head: true }),
    db.from("story_likes").select("id", { count: "exact", head: true }),
  ]);
  res.json({ stories: stories.data ?? [], viewsCount: views.count ?? 0, likesCount: likes.count ?? 0 });
});

router.delete("/admin/momentos/:id", async (req, res) => {
  if (!(await gate(req, res, "admin.momentos"))) return;
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ error: "Invalid id" }); return; }
  const { error } = await db.from("stories").delete().eq("id", parsed.data.id);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ ok: true });
});

router.get("/admin/eventos", async (req, res) => {
  if (!(await gate(req, res, "admin.eventos"))) return;
  const [events, attendances] = await Promise.all([
    db.from("events").select("id,user_id,title,description,start_date,end_date,location,location_type,entry_type,image_url,capacity,attendees_count,created_at").order("start_date", { ascending: false }),
    db.from("event_attendees").select("id", { count: "exact", head: true }).eq("status", "confirmed"),
  ]);
  res.json({ events: events.data ?? [], totalAttendances: attendances.count ?? 0 });
});

router.get("/admin/marketplace", async (req, res) => {
  if (!(await gate(req, res, "admin.marketplace"))) return;
  const [opportunities, applications] = await Promise.all([
    db.from("opportunities").select("id,title,description,type,is_active,created_at,user_id,price_cents").order("created_at", { ascending: false }),
    db.from("opportunity_applications").select("id", { count: "exact", head: true }),
  ]);
  res.json({ opportunities: opportunities.data ?? [], applicationsCount: applications.count ?? 0 });
});

router.patch("/admin/marketplace/:id", async (req, res) => {
  if (!(await gate(req, res, "admin.marketplace"))) return;
  const params = IdParams.safeParse(req.params);
  const body = MarketplaceUpdate.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Invalid request" }); return; }
  const { error } = await db.from("opportunities").update({ is_active: body.data.is_active }).eq("id", params.data.id);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ ok: true });
});

export { router as legacyAdminRouter };
export default router;