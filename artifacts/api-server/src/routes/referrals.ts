import { Router, type IRouter, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";

const router: IRouter = Router();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function resolveUserId(req: Request, res: Response): Promise<string | null> {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing Authorization header" });
    return null;
  }
  const { data, error } = await supabaseAnon.auth.getUser(auth.slice(7));
  if (error || !data?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  return data.user.id;
}

async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  return !!(data as { is_admin?: boolean } | null)?.is_admin;
}

async function hasRepresentativeRole(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("user_badges")
    .select("id")
    .eq("user_id", userId)
    .in("badge_key", ["representante", "embaixador"])
    .limit(1)
    .maybeSingle();
  return !!data;
}

type StatusLabel = "gratuito" | "ativo" | "trial" | "cancelado" | "vencido" | "em_atraso";

function computeStatusLabel(
  plan: string | null,
  stripeStatus: string | null,
  courtesyUntil: string | null,
  annualPlanExpiresAt: string | null,
): StatusLabel {
  const now = new Date();

  if (annualPlanExpiresAt && new Date(annualPlanExpiresAt) > now) return "ativo";
  if (courtesyUntil && new Date(courtesyUntil) > now) return "ativo";

  const p = (plan ?? "gratuito").toLowerCase();
  if (p === "gratuito" || p === "free") return "gratuito";

  if (stripeStatus === "active") return "ativo";
  if (stripeStatus === "trialing") return "trial";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid") return "em_atraso";
  if (stripeStatus === "canceled") return "cancelado";

  return "vencido";
}

interface ReferreeRow {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  plan: string | null;
  stripe_subscription_status: string | null;
  courtesy_until: string | null;
  annual_plan_expires_at: string | null;
}

async function buildDashboard(representativeId: string) {
  const [profileRes, inviteesRes, rankingRes, plansRes] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("referral_code, full_name, avatar_url, username")
      .eq("id", representativeId)
      .maybeSingle(),
    supabaseAdmin
      .from("profiles")
      .select("id, full_name, avatar_url, created_at, plan, stripe_subscription_status, courtesy_until, annual_plan_expires_at")
      .eq("invited_by_id", representativeId)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("profiles")
      .select("invited_by_id")
      .not("invited_by_id", "is", null),
    supabaseAdmin.from("plans").select("id, price_cents, name"),
  ]);

  const profile = profileRes.data as {
    referral_code: string | null;
    full_name: string | null;
    avatar_url: string | null;
    username: string | null;
  } | null;

  const invitees = (inviteesRes.data ?? []) as ReferreeRow[];
  const planMap = new Map<string, { price_cents: number; name: string }>(
    ((plansRes.data ?? []) as { id: string; price_cents: number; name: string }[]).map((p) => [
      p.id,
      { price_cents: p.price_cents, name: p.name },
    ]),
  );

  const now = new Date();
  const referredList = invitees.map((inv) => {
    const isAnnualActive = !!(inv.annual_plan_expires_at && new Date(inv.annual_plan_expires_at) > now);
    const status = computeStatusLabel(
      inv.plan,
      inv.stripe_subscription_status,
      inv.courtesy_until,
      inv.annual_plan_expires_at,
    );

    // For annual-plan users, prefer the annual variant entry in the plans table
    // (e.g. "premium_annual"), falling back to the base plan entry.
    const annualKey = isAnnualActive && inv.plan ? `${inv.plan}_annual` : null;
    const foundViaAnnualKey = annualKey ? planMap.has(annualKey) : false;
    const planInfo = (annualKey ? planMap.get(annualKey) : undefined) ?? planMap.get(inv.plan ?? "gratuito");

    let planName = planInfo?.name ?? inv.plan ?? "Gratuito";
    if (isAnnualActive && !foundViaAnnualKey && planInfo) {
      // Resolved via base key (e.g. "premium") — append "(Anual)" suffix.
      planName = `${planName} (Anual)`;
    } else if (isAnnualActive && !planInfo) {
      planName = `${inv.plan ?? "Premium"} (Anual)`;
    }

    return {
      id: inv.id,
      full_name: inv.full_name,
      avatar_url: inv.avatar_url,
      created_at: inv.created_at,
      plan_id: inv.plan ?? "gratuito",
      plan_name: planName,
      price_cents: planInfo?.price_cents ?? 0,
      status,
    };
  });

  const totalSignups = referredList.length;
  const totalPaidActive = referredList.filter((r) => r.status === "ativo").length;
  const totalTrial = referredList.filter((r) => r.status === "trial").length;
  const totalActiveToday = totalPaidActive + totalTrial;

  const counts: Record<string, number> = {};
  for (const row of (rankingRes.data ?? []) as { invited_by_id: string | null }[]) {
    if (row.invited_by_id) counts[row.invited_by_id] = (counts[row.invited_by_id] ?? 0) + 1;
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const rankIndex = sorted.findIndex(([id]) => id === representativeId);
  const rankPosition = rankIndex >= 0 ? rankIndex + 1 : null;

  return {
    representative_id: representativeId,
    referral_code: profile?.referral_code ?? null,
    full_name: profile?.full_name ?? null,
    avatar_url: profile?.avatar_url ?? null,
    username: profile?.username ?? null,
    rank_position: rankPosition,
    total_signups: totalSignups,
    total_active: totalActiveToday,
    total_paid: totalPaidActive,
    referrals: referredList,
  };
}

// ─── GET /referrals/dashboard ─────────────────────────────────────────────────
// Returns the authenticated user's own representative dashboard.
// Requires the user to have 'representante' or 'embaixador' badge.
router.get("/referrals/dashboard", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const admin = await isAdmin(userId);
  if (!admin) {
    const hasRole = await hasRepresentativeRole(userId);
    if (!hasRole) {
      res.status(403).json({ error: "Acesso restrito a representantes e embaixadores." });
      return;
    }
  }

  try {
    const dashboard = await buildDashboard(userId);
    res.json(dashboard);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro interno";
    req.log.error({ err }, "referrals/dashboard error");
    res.status(500).json({ error: msg });
  }
});

// ─── GET /admin/referrals/dashboard ──────────────────────────────────────────
// Admin-only: returns the dashboard for any representative by ID.
router.get("/admin/referrals/dashboard", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const representativeId = String(req.query.representativeId ?? "").trim();
  if (!representativeId) {
    res.status(400).json({ error: "representativeId é obrigatório" });
    return;
  }

  try {
    const dashboard = await buildDashboard(representativeId);
    res.json(dashboard);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro interno";
    req.log.error({ err }, "admin/referrals/dashboard error");
    res.status(500).json({ error: msg });
  }
});

// ─── GET /admin/representatives ───────────────────────────────────────────────
// List all users with representante or embaixador badge.
router.get("/admin/representatives", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const { data: badges, error } = await supabaseAdmin
    .from("user_badges")
    .select("user_id, badge_key, created_at")
    .in("badge_key", ["representante", "embaixador"]);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  const userIds = [...new Set((badges ?? []).map((b) => (b as { user_id: string }).user_id))];
  if (userIds.length === 0) {
    res.json({ representatives: [] });
    return;
  }

  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, avatar_url, referral_code")
    .in("id", userIds);

  const profileMap = new Map(
    ((profiles ?? []) as { id: string; full_name: string | null; username: string | null; avatar_url: string | null; referral_code: string | null }[]).map(
      (p) => [p.id, p],
    ),
  );

  const badgesTyped = (badges ?? []) as { user_id: string; badge_key: string; created_at: string }[];
  const grouped: Record<string, { badge_keys: string[]; granted_at: string }> = {};
  for (const b of badgesTyped) {
    if (!grouped[b.user_id]) grouped[b.user_id] = { badge_keys: [], granted_at: b.created_at };
    grouped[b.user_id].badge_keys.push(b.badge_key);
  }

  const representatives = Object.entries(grouped).map(([uid, info]) => ({
    id: uid,
    ...profileMap.get(uid),
    badge_keys: info.badge_keys,
    granted_at: info.granted_at,
  }));

  res.json({ representatives });
});

// ─── POST /admin/roles ────────────────────────────────────────────────────────
// Grant or revoke 'representante' or 'embaixador' badge for a user.
// Body: { targetUserId: string, badgeKey: "representante"|"embaixador", action: "grant"|"revoke" }
router.post("/admin/roles", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const { targetUserId, badgeKey, action } = req.body as {
    targetUserId?: string;
    badgeKey?: string;
    action?: string;
  };

  if (!targetUserId || !badgeKey || !action) {
    res.status(400).json({ error: "targetUserId, badgeKey e action são obrigatórios" });
    return;
  }
  if (!["representante", "embaixador"].includes(badgeKey)) {
    res.status(400).json({ error: "badgeKey deve ser 'representante' ou 'embaixador'" });
    return;
  }
  if (!["grant", "revoke"].includes(action)) {
    res.status(400).json({ error: "action deve ser 'grant' ou 'revoke'" });
    return;
  }

  const { data: target } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name")
    .eq("id", targetUserId)
    .maybeSingle();

  if (!target) {
    res.status(404).json({ error: "Usuário não encontrado" });
    return;
  }

  if (action === "grant") {
    const { error } = await supabaseAdmin.from("user_badges").upsert(
      { user_id: targetUserId, badge_key: badgeKey, granted_by: userId },
      { onConflict: "user_id,badge_key", ignoreDuplicates: true },
    );
    if (error) {
      req.log.error({ error }, "roles grant error");
      res.status(500).json({ error: error.message });
      return;
    }
    req.log.info({ userId, targetUserId, badgeKey }, "Role granted");
    res.json({ ok: true, action: "granted", badgeKey, targetUserId });
  } else {
    const { error } = await supabaseAdmin
      .from("user_badges")
      .delete()
      .eq("user_id", targetUserId)
      .eq("badge_key", badgeKey);
    if (error) {
      req.log.error({ error }, "roles revoke error");
      res.status(500).json({ error: error.message });
      return;
    }
    req.log.info({ userId, targetUserId, badgeKey }, "Role revoked");
    res.json({ ok: true, action: "revoked", badgeKey, targetUserId });
  }
});

// ─── GET /admin/roles/search ──────────────────────────────────────────────────
// Search users by name/username for role management.
router.get("/admin/roles/search", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const q = String(req.query.q ?? "").trim();
  if (q.length < 2) {
    res.status(400).json({ error: "Mínimo 2 caracteres" });
    return;
  }

  // Search profiles by name / username
  const profileSearchPromise = supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, avatar_url, referral_code")
    .or(`full_name.ilike.%${q}%,username.ilike.%${q}%`)
    .limit(15);

  // Search auth.users by email (list a large page and filter client-side)
  const authSearchPromise = supabaseAdmin.auth.admin.listUsers({ perPage: 1000, page: 1 });

  const [{ data: profiles, error }, { data: authData }] = await Promise.all([
    profileSearchPromise,
    authSearchPromise,
  ]);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  // Profiles matched by email
  const lq = q.toLowerCase();
  const authUsers = authData?.users ?? [];
  const emailMatchedIds = authUsers
    .filter((u) => ((u as { email?: string | null }).email ?? "").toLowerCase().includes(lq))
    .map((u) => u.id);

  const emailUserMap = new Map<string, string | null>(
    authUsers.map((u) => [u.id, (u as { email?: string | null }).email ?? null]),
  );

  let extraProfiles: { id: string; full_name: string | null; username: string | null; avatar_url: string | null; referral_code: string | null }[] = [];
  if (emailMatchedIds.length > 0) {
    const { data: ep } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, username, avatar_url, referral_code")
      .in("id", emailMatchedIds)
      .limit(15);
    extraProfiles = (ep ?? []) as typeof extraProfiles;
  }

  // Merge: deduplicate by id, name/username results first
  const profileMap = new Map<string, { id: string; full_name: string | null; username: string | null; avatar_url: string | null; referral_code: string | null }>();
  for (const p of ([...(profiles ?? []), ...(extraProfiles ?? [])] as { id: string; full_name: string | null; username: string | null; avatar_url: string | null; referral_code: string | null }[])) {
    if (!profileMap.has(p.id)) profileMap.set(p.id, p);
  }
  const mergedProfiles = [...profileMap.values()].slice(0, 20);

  const ids = mergedProfiles.map((p) => p.id);
  const { data: badges } = await supabaseAdmin
    .from("user_badges")
    .select("user_id, badge_key")
    .in("user_id", ids)
    .in("badge_key", ["representante", "embaixador"]);

  const badgesByUser: Record<string, string[]> = {};
  for (const b of (badges ?? []) as { user_id: string; badge_key: string }[]) {
    if (!badgesByUser[b.user_id]) badgesByUser[b.user_id] = [];
    badgesByUser[b.user_id].push(b.badge_key);
  }

  const result = mergedProfiles.map((p) => ({
    ...p,
    email: emailUserMap.get(p.id) ?? null,
    badge_keys: badgesByUser[p.id] ?? [],
  }));

  res.json({ users: result });
});

export default router;
