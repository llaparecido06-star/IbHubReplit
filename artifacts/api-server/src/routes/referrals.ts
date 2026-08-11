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
  const [profileRes, inviteesRes, rankingRes, plansRes, adminIdsRes] = await Promise.all([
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
    // Fetch admin IDs so they can be excluded from the ranking
    supabaseAdmin.from("profiles").select("id").eq("is_admin", true),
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

  // Exclude admin profiles from the ranking (they own campaign links, not personal referrals)
  const adminIdSet = new Set(
    ((adminIdsRes.data ?? []) as { id: string }[]).map((r) => r.id),
  );
  const counts: Record<string, number> = {};
  for (const row of (rankingRes.data ?? []) as { invited_by_id: string | null }[]) {
    if (row.invited_by_id && !adminIdSet.has(row.invited_by_id)) {
      counts[row.invited_by_id] = (counts[row.invited_by_id] ?? 0) + 1;
    }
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
    .not("username", "ilike", "campanha_%")
    .not("full_name", "ilike", "[Campanha]%")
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
      .not("username", "ilike", "campanha_%")
      .not("full_name", "ilike", "[Campanha]%")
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

// ─── Admin Invite Links ────────────────────────────────────────────────────────

function generateCode(prefix?: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  return prefix ? `${prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)}-${rand}` : rand;
}

// POST /api/referral/apply-code — resolve a referral/campaign code and set invited_by_id
// Called by the web registration flow right after signup. Uses supabaseAdmin so it bypasses
// RLS and can check admin_invite_links even for non-admin callers.
router.post("/apply-code", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { code } = req.body as { code?: string };
  if (!code?.trim()) {
    res.status(400).json({ error: "code obrigatório" });
    return;
  }
  const normalised = code.trim().toUpperCase();

  try {
    // 1. Guard: skip if already has an inviter
    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("invited_by_id")
      .eq("id", userId)
      .maybeSingle();
    if ((existing as any)?.invited_by_id) {
      res.json({ ok: true, skipped: true });
      return;
    }

    // 2. Try admin invite link first (campaign codes like "IDEALBI")
    const { data: link } = await supabaseAdmin
      .from("admin_invite_links")
      .select("owner_profile_id, created_by")
      .eq("code", normalised)
      .maybeSingle();

    let inviterId: string | null = null;

    if (link) {
      inviterId = (link as any).owner_profile_id ?? (link as any).created_by ?? null;
    }

    // 3. Fall back to personal referral code (personal invite codes)
    if (!inviterId) {
      const { data: inviter } = await supabaseAdmin
        .from("profiles")
        .select("id, is_admin")
        .eq("referral_code", normalised)
        .maybeSingle();
      // Don't allow admin/virtual profiles to be personal inviters in this fallback
      if (inviter?.id && !(inviter as any).is_admin) {
        inviterId = inviter.id;
      } else if (inviter?.id) {
        inviterId = inviter.id; // still track even for admin codes found via referral_code
      }
    }

    if (!inviterId || inviterId === userId) {
      res.json({ ok: false, reason: "code_not_found" });
      return;
    }

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ invited_by_id: inviterId })
      .eq("id", userId);

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    res.json({ ok: true, inviterId });
  } catch (e: any) {
    res.status(500).json({ error: e?.message ?? "Erro interno" });
  }
});

// GET /admin/invite-links — list all + signup counts (each link has its own virtual profile)
router.get("/admin/invite-links", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const { data: links, error } = await supabaseAdmin
    .from("admin_invite_links")
    .select("id, code, label, description, is_active, created_by, owner_profile_id, created_at")
    .order("created_at", { ascending: false });

  if (error) { res.status(500).json({ error: error.message }); return; }

  // Collect all owner IDs (virtual profile per link)
  const ownerIds = [...new Set(
    (links ?? [])
      .map((l: any) => (l.owner_profile_id ?? l.created_by) as string)
      .filter(Boolean),
  )];

  let inviteCountByOwner: Record<string, number> = {};
  if (ownerIds.length > 0) {
    const { data: invitees } = await supabaseAdmin
      .from("profiles")
      .select("invited_by_id")
      .in("invited_by_id", ownerIds);
    for (const row of (invitees ?? []) as { invited_by_id: string }[]) {
      inviteCountByOwner[row.invited_by_id] = (inviteCountByOwner[row.invited_by_id] ?? 0) + 1;
    }
  }

  const result = (links ?? []).map((l: any) => {
    const effectiveOwner = l.owner_profile_id ?? l.created_by;
    return { ...l, signups: inviteCountByOwner[effectiveOwner] ?? 0 };
  });

  res.json({ links: result });
});

// POST /admin/invite-links — create a new invite link with its own virtual tracking profile
router.post("/admin/invite-links", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const { label, code: rawCode, description } = req.body as {
    label?: string;
    code?: string;
    description?: string;
  };

  if (!label?.trim()) {
    res.status(400).json({ error: "label é obrigatório" });
    return;
  }

  const code = rawCode?.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "") || generateCode();

  // Check uniqueness
  const { data: existing } = await supabaseAdmin
    .from("admin_invite_links")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  if (existing) {
    res.status(409).json({ error: `Código "${code}" já está em uso.` });
    return;
  }

  // Create the invite link record first
  const { data: link, error: linkErr } = await supabaseAdmin
    .from("admin_invite_links")
    .insert({ code, label: label.trim(), description: description?.trim() || null, created_by: userId })
    .select()
    .single();
  if (linkErr) { res.status(500).json({ error: linkErr.message }); return; }

  // Create a dedicated virtual auth user for this link so multiple links can
  // be tracked simultaneously without conflict.
  try {
    const virtualEmail = `campaign-${code.toLowerCase()}@ibhub.internal`;
    const { data: authData, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: virtualEmail,
      password: crypto.randomUUID(),
      email_confirm: true,
      user_metadata: { full_name: `[Campanha] ${label.trim()}`, is_campaign_virtual: true },
    });

    if (!authErr && authData?.user?.id) {
      const virtualId = authData.user.id;
      // Brief wait for handle_new_user trigger to create the profile
      await new Promise((r) => setTimeout(r, 600));

      // Update virtual profile: set referral_code = code and mark as virtual/admin
      await supabaseAdmin.from("profiles").upsert({
        id: virtualId,
        referral_code: code,
        is_admin: true, // excluded from ranking
        full_name: `[Campanha] ${label.trim()}`,
        username: `campanha_${code.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
      }, { onConflict: "id" });

      // Link the virtual profile to the invite link record
      await supabaseAdmin.from("admin_invite_links")
        .update({ owner_profile_id: virtualId })
        .eq("id", (link as any).id);

      (link as any).owner_profile_id = virtualId;
    } else {
      req.log?.warn({ authErr }, "invite-links: could not create virtual user, link will count via created_by");
    }
  } catch (e) {
    req.log?.warn({ e }, "invite-links: virtual user creation failed, link will count via created_by");
  }

  res.status(201).json({ link });
});

// DELETE /admin/invite-links/:id — delete a link and its virtual auth user
router.delete("/admin/invite-links/:id", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const { id } = req.params as { id: string };

  // Fetch the link to get the virtual profile ID before deleting
  const { data: link } = await supabaseAdmin
    .from("admin_invite_links")
    .select("owner_profile_id, created_by")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabaseAdmin.from("admin_invite_links").delete().eq("id", id);
  if (error) { res.status(500).json({ error: error.message }); return; }

  // NOTE: we intentionally do NOT delete the virtual auth user / profile here.
  // Deleting the virtual profile would cascade-null the invited_by_id on all users
  // who signed up via this link, permanently losing the historical tracking data.
  // The virtual profile stays as an orphaned record — harmless, excluded from all
  // user lists via the [Campanha] prefix and @ibhub.internal email filters.

  res.json({ ok: true });
});

// GET /admin/invite-links/:code/stats — signup breakdown for one link
router.get("/admin/invite-links/:code/stats", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  if (!(await isAdmin(userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const code = (req.params as { code: string }).code?.toUpperCase();
  if (!code) { res.status(400).json({ error: "code obrigatório" }); return; }

  // Verify link exists
  const { data: link } = await supabaseAdmin
    .from("admin_invite_links")
    .select("id, code, label, description, created_at, created_by, owner_profile_id")
    .eq("code", code)
    .maybeSingle();
  if (!link) { res.status(404).json({ error: "Link não encontrado" }); return; }

  const effectiveOwner = (link as any).owner_profile_id ?? (link as any).created_by;

  // Fetch all users who came via this link — via invited_by_id on the virtual profile
  const { data: users, error } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, avatar_url, username, plan, stripe_subscription_status, courtesy_until, annual_plan_expires_at, created_at")
    .eq("invited_by_id", effectiveOwner)
    .order("created_at", { ascending: false });

  if (error) { res.status(500).json({ error: error.message }); return; }

  const { data: plansData } = await supabaseAdmin.from("plans").select("id, price_cents, name");
  const planMap = new Map<string, { price_cents: number; name: string }>(
    ((plansData ?? []) as { id: string; price_cents: number; name: string }[]).map((p) => [p.id, { price_cents: p.price_cents, name: p.name }]),
  );

  type UserRow = {
    id: string; full_name: string | null; avatar_url: string | null; username: string | null;
    plan: string | null; stripe_subscription_status: string | null; courtesy_until: string | null;
    annual_plan_expires_at: string | null; created_at: string;
  };

  const now = new Date();
  const enriched = ((users ?? []) as UserRow[]).map((u) => {
    const isAnnualActive = !!(u.annual_plan_expires_at && new Date(u.annual_plan_expires_at) > now);
    const status = computeStatusLabel(u.plan, u.stripe_subscription_status, u.courtesy_until, u.annual_plan_expires_at);
    const annualKey = isAnnualActive && u.plan ? `${u.plan}_annual` : null;
    const planInfo = (annualKey ? planMap.get(annualKey) : undefined) ?? planMap.get(u.plan ?? "gratuito");
    let plan_name = planInfo?.name ?? u.plan ?? "Gratuito";
    if (isAnnualActive && planInfo && !planMap.has(annualKey ?? "")) plan_name = `${plan_name} (Anual)`;
    return { id: u.id, full_name: u.full_name, avatar_url: u.avatar_url, username: u.username, plan_name, status, created_at: u.created_at };
  });

  const total   = enriched.length;
  const free    = enriched.filter((u) => u.status === "gratuito").length;
  const active  = enriched.filter((u) => u.status === "ativo").length;
  const trial   = enriched.filter((u) => u.status === "trial").length;
  const churn   = enriched.filter((u) => ["cancelado", "vencido", "em_atraso"].includes(u.status)).length;

  res.json({ link, total, free, active, trial, churn, users: enriched });
});


export default router;
