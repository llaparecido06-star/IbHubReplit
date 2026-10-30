import { Router, type IRouter, type Request, type Response } from "express";
import { type User } from "@supabase/supabase-js";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { broadcastPushToAllUsers, sendPushToUser } from "../lib/pushUtils.js";
import { enqueueArtifact } from "../lib/artifactQueue.js";
import { ARTIFACT_JOB_TYPES } from "../lib/queueHandlers.js";
import { MARKET_AI_GLOBAL_FLAG } from "../lib/marketAiAccess.js";
import { upsertEventRegistrationContact } from "../lib/brevo.js";
import { requireAdminPermission } from "../lib/planCheck.js";
import { AccessModule, ACCESS_MODULE_PERMISSIONS, getModuleAccessHistory, setAuditedModuleAccess } from "../lib/adminModuleAccessAudit.js";
import { getOrCreateIaCredits } from "../lib/creditUtils.js";
import { providerTimeoutSignal } from "../lib/providerTimeouts.js";
import { logger } from "../lib/logger.js";
import { contactsCsv, crmExportFiltersSchema, loadCrmExportContacts } from "../lib/adminCrmExport.js";
import {
  crmEmailInputSchema, crmEmailSendSchema, crmEmailAdmin, isSendableCrmEmail,
  newCrmUnsubscribeToken, normalizeEmail, isBrevoSuppressed, listBrevoSuppressedEmails,
  CrmSuppressionLookupError, crmCampaignStatusFromCounts,
} from "../lib/adminCrmEmail.js";
import { BREVO_SENDER } from "../lib/brevo.js";
import { config } from "../lib/config.js";
import { getMarketModuleGrants } from "../lib/marketModuleAccess.js";
import { registrationOrigin } from "../lib/eventRegistrationOrigin.js";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const UuidParam  = z.string().uuid("ID inválido");
const BoolBody   = (field: string) => z.object({ [field]: z.boolean({ error: issue => issue.input === undefined ? `${field} é obrigatório` : `${field} deve ser boolean` }) });
const AmountBody = z.object({ amount: z.number({ error: issue => issue.input === undefined ? "amount é obrigatório" : "amount deve ser numérico" }).int("amount deve ser inteiro").refine((v) => v !== 0, "amount não pode ser zero") });

const ResetPasswordBody    = z.object({ userId: UuidParam });
const SetPasswordBody      = z.object({ userId: UuidParam, newPassword: z.string().min(6, "Senha deve ter pelo menos 6 caracteres").max(128) });
const CreateAdminBody      = z.object({ fullName: z.string().min(1).max(200), email: z.string().email("E-mail inválido"), password: z.string().min(6, "Senha deve ter pelo menos 6 caracteres") });
const UserIdBody           = z.object({ userId: UuidParam });
const BanUserBody          = z.object({ userId: UuidParam, ban: z.boolean() });
const ShadowbanBody        = z.object({ userId: UuidParam, shadowban: z.boolean() });
const ChangePlanBody       = z.object({ userId: UuidParam, plan: z.string().min(1), isCourtesy: z.boolean().optional() });
const BroadcastNotifBody   = z.object({ title: z.string().min(1).max(200), body: z.string().min(1).max(1000), segment: z.string().optional() });
const BroadcastPushBody    = z.object({ title: z.string().min(1).max(200), body: z.string().min(1).max(1000), segment: z.string().optional(), deepLink: z.string().optional(), logId: z.string().uuid().optional() });
const PublishedBody        = z.object({ published: z.boolean() });
const DeleteUserBody       = z.object({ userId: UuidParam });
const MarketAccessBody     = z.object({ can_post_market: z.boolean() });
const MarketAiAccessBody   = z.object({ enabled: z.boolean() });
const FeatureFlagsBody     = z.object({ key: z.enum(["enquetes", "stories", "manutencao"]), enabled: z.boolean() });
const PinPostBody          = z.object({ is_pinned: z.boolean() });
const CvSignedUrlBody      = z.object({ path: z.string().min(1).refine((p) => p.startsWith("cvs/"), "Path deve começar com cvs/"), application_id: z.string().uuid().optional() });
const InviteRoleBody       = z.object({ role: z.enum(["editor", "moderador", "visualizador"]) });
const EventReferralCreateBody = z.object({
  eventSlug: z.string().min(1).max(100).default("ibhub-lancamento-outubro-2026"),
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{2,63}$/),
  displayName: z.string().trim().min(2).max(200),
  role: z.enum(["representative", "ambassador"]),
  ownerUserId: z.string().uuid().nullable().optional(),
});
const EventReferralUpdateBody = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{2,63}$/).optional(),
  displayName: z.string().trim().min(2).max(200).optional(),
  role: z.enum(["representative", "ambassador"]).optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  active: z.boolean().optional(),
});

// ─── Helper ───────────────────────────────────────────────────────────────────
function parseBody<T>(schema: z.ZodType<T>, body: unknown, res: Response): T | null {
  const result = schema.safeParse(body);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    res.status(400).json({ error: "Invalid request body", issues });
    return null;
  }
  return result.data;
}

const router: IRouter = Router();
const CURRENT_EVENT_SLUG = "ibhub-lancamento-outubro-2026";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey || !supabaseAnonKey) {
  throw new Error(
    "Missing required environment variables: EXPO_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and/or EXPO_PUBLIC_SUPABASE_ANON_KEY"
  );
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function listAuthUsersUpTo(limit: number): Promise<User[]> {
  const users: User[] = [];
  const perPage = 200;

  for (let page = 1; users.length < limit; page += 1) {
    const remaining = limit - users.length;
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: Math.min(perPage, remaining),
    });
    if (error) throw error;

    users.push(...data.users);
    if (data.users.length < Math.min(perPage, remaining)) break;
  }

  return users;
}

const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

function adminPermissionForPath(path: string): string | null {
  if (path.includes("/settings")) return "admin.settings";
  if (path.includes("event-registrations")) return "admin.event_registrations";
  if (path.includes("event-referrals")) return "admin.event_registrations";
  if (path.includes("market-ai")) return "admin.market_ai";
  if (path.includes("presentation")) return "admin.presentation_slides";
  if (path.includes("broadcast") || path.includes("notification") || path.includes("push")) return "admin.communication";
  if (path.includes("posts")) return "admin.publications";
  if (path.includes("ban") || path.includes("shadowban")) return "admin.moderation";
  if (path.includes("company-pages")) return "admin.companies_feed";
  if (path.includes("ia-credits")) return "admin.market_ai_credits";
  if (path.includes("credits")) return "admin.market";
  if (path.includes("daily-logins")) return "admin.dashboard";
  if (path.includes("brevo-sync")) return "admin.communication";
  if (path.includes("change-plan")) return "admin.plan_builder";
  if (path.includes("user-by-email") || path.includes("/cv/")) return "admin.crm_users";
  if (path.includes("user")) return "admin.crm_users";
  return null;
}

const SUPER_ADMIN_PATHS = [
  "/admin/admin-list",
  "/admin/create-admin",
  "/admin/grant-admin",
  "/admin/revoke-admin",
  "/admin/search-users",
  "/admin/reset-password",
  "/admin/set-password",
  "/admin/delete-user",
];

async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return null;
  }
  const token = authHeader.slice(7);
  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
  if (userError || !userData?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  const userId = userData.user.id;
  const permission = adminPermissionForPath(req.path);
  if (SUPER_ADMIN_PATHS.some((route) => req.path === route) || !permission) {
    const { data: profile } = await supabaseAdmin.from("profiles").select("is_admin").eq("id", userId).maybeSingle();
    if (!profile?.is_admin) {
      res.status(403).json({ error: "Admin access required" });
      return null;
    }
    return userId;
  }
  return await requireAdminPermission(req, res, userId, permission)
    ? userId
    : null;
}

type AdminCreditProfile = {
  id: string;
  user_id?: string | null;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  plan: string | null;
};

async function fetchAdminCreditProfiles(userIds: string[]): Promise<Map<string, AdminCreditProfile>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const profileMap = new Map<string, AdminCreditProfile>();
  const chunkSize = 100;

  for (let offset = 0; offset < ids.length; offset += chunkSize) {
    const chunk = ids.slice(offset, offset + chunkSize);
    const [byId, byAuthUserId] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, user_id, full_name, username, avatar_url, plan")
        .in("id", chunk),
      supabaseAdmin
        .from("profiles")
        .select("id, user_id, full_name, username, avatar_url, plan")
        .in("user_id", chunk),
    ]);

    if (byId.error) throw byId.error;
    if (byAuthUserId.error) throw byAuthUserId.error;

    for (const profile of [...(byId.data ?? []), ...(byAuthUserId.data ?? [])] as AdminCreditProfile[]) {
      profileMap.set(profile.id, profile);
      if (profile.user_id) profileMap.set(profile.user_id, profile);
    }
  }

  return profileMap;
}

router.get("/admin/users/summary", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id, plan, courtesy_until, created_at, is_admin, is_banned, is_shadowbanned, stripe_subscription_status, annual_plan, annual_plan_expires_at")
    .not("username", "ilike", "campanha_%")
    .not("full_name", "ilike", "[Campanha]%")
    .limit(5000);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  const now = new Date();
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const rows = data ?? [];
  const byPlan = new Map<string, number>();
  let contractedPlans = 0;
  let courtesyPlans = 0;

  for (const profile of rows) {
    const plan = String(profile.plan ?? "gratuito");
    byPlan.set(plan, (byPlan.get(plan) ?? 0) + 1);

    const stripeActive = profile.stripe_subscription_status === "active"
      || profile.stripe_subscription_status === "trialing";
    const annualActive = !!profile.annual_plan
      && !!profile.annual_plan_expires_at
      && new Date(profile.annual_plan_expires_at) > now;
    if (stripeActive || annualActive) contractedPlans += 1;

    if (profile.courtesy_until && new Date(profile.courtesy_until) > now) {
      courtesyPlans += 1;
    }
  }

  res.json({
    totalUsers: rows.length,
    contractedPlans,
    courtesyPlans,
    admins: rows.filter((profile) => profile.is_admin).length,
    banned: rows.filter((profile) => profile.is_banned || profile.is_shadowbanned).length,
    newLast30Days: rows.filter((profile) => new Date(profile.created_at) >= thirtyDaysAgo).length,
    plans: Array.from(byPlan, ([plan, count]) => ({ plan, count }))
      .sort((a, b) => b.count - a.count),
  });
});

router.get("/admin/users/export", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  res.setHeader("Cache-Control", "private, no-store");
  const parsed = crmExportFiltersSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Filtros de exportação inválidos." });
    return;
  }
  try {
    const contacts = await loadCrmExportContacts(async args => {
      const { data, error } = await supabaseAdmin.rpc("admin_crm_export_contacts", args);
      return { data, error };
    }, parsed.data);
    const csv = contactsCsv(contacts);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="contatos-crm-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader("X-Export-Count", String(contacts.length));
    res.send(csv);
  } catch (err) {
    logger.error({ err }, "CRM contact export failed");
    res.status(500).json({ error: "Não foi possível exportar os contatos. Nenhum arquivo parcial foi gerado." });
  }
});

router.post("/admin/users/email/preview", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const parsed = crmEmailInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid CRM email preview request" });
    return;
  }

  try {
    const db = crmEmailAdmin();
    let contacts: Array<{ id: string; full_name: string | null; email: string | null }> = [];
    if (parsed.data.scope === "filtered") {
      const exported = await loadCrmExportContacts(async (args) => {
        const { data, error } = await supabaseAdmin.rpc("admin_crm_export_contacts", args);
        return { data, error };
      }, crmExportFiltersSchema.parse(parsed.data.filters ?? {}));
      contacts = exported.map((contact) => ({
        id: contact.id,
        full_name: contact.full_name,
        email: contact.email,
      }));
    } else {
      const chosenId = parsed.data.userId!;
      const { data: directProfile, error: directError } = await supabaseAdmin.from("profiles")
        .select("id,user_id,full_name")
        .eq("id", chosenId)
        .maybeSingle();
      if (directError) throw directError;
      const { data: profile, error } = directProfile
        ? { data: directProfile, error: null }
        : await supabaseAdmin.from("profiles")
          .select("id,user_id,full_name")
          .eq("user_id", chosenId)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
      if (error) throw error;
      if (profile) {
        const authUserId = profile.user_id ?? profile.id;
        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.getUserById(authUserId);
        if (authError) throw authError;
        contacts = [{
          id: profile.id,
          full_name: profile.full_name,
          email: authData.user?.email ?? null,
        }];
      }
    }

    let excludedCount = 0;
    const deduped = new Map<string, typeof contacts[number]>();
    for (const contact of contacts) {
      if (!isSendableCrmEmail(contact.email)) {
        excludedCount += 1;
        continue;
      }
      const normalized = normalizeEmail(contact.email);
      if (deduped.has(normalized)) {
        excludedCount += 1;
        continue;
      }
      deduped.set(normalized, contact);
    }
    const localEmails = [...deduped.keys()];
    const optedOutEmails = new Set<string>();
    for (let offset = 0; offset < localEmails.length; offset += 500) {
      const { data, error } = await db.from("admin_crm_email_optouts")
        .select("email_normalized")
        .in("email_normalized", localEmails.slice(offset, offset + 500));
      if (error) throw error;
      for (const row of data ?? []) optedOutEmails.add(row.email_normalized);
    }

    const candidates = [...deduped.values()].filter((contact) => {
      const optedOut = optedOutEmails.has(normalizeEmail(contact.email!));
      if (optedOut) excludedCount += 1;
      return !optedOut;
    });
    const brevoSuppressedEmails = parsed.data.scope === "filtered"
      ? await listBrevoSuppressedEmails(candidates.map((contact) => normalizeEmail(contact.email!)))
      : new Set<string>();
    const recipients: Array<Record<string, unknown>> = [];
    for (const contact of candidates) {
      const email = normalizeEmail(contact.email!);
      const isSuppressed = parsed.data.scope === "individual"
        ? await isBrevoSuppressed(email)
        : brevoSuppressedEmails.has(email);
      if (isSuppressed) {
        excludedCount += 1;
        continue;
      }
      const token = newCrmUnsubscribeToken();
      recipients.push({
        userId: contact.id,
        email,
        name: contact.full_name,
        unsubscribeToken: token.token,
        tokenHash: token.hash,
      });
    }

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const { data: preview, error } = await db.from("admin_crm_email_previews").insert({
      actor_id: adminId,
      scope: parsed.data.scope,
      subject: parsed.data.subject,
      message: parsed.data.message,
      recipients,
      recipient_count: recipients.length,
      excluded_count: excludedCount,
      expires_at: expiresAt,
    }).select("id").single();
    if (error) throw error;
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      previewId: preview.id,
      recipientCount: recipients.length,
      excludedCount,
      sample: recipients.slice(0, 5).map((recipient) => ({
        name: (recipient.name as string | null) ?? null,
        email: recipient.email as string,
      })),
      expiresAt,
      sender: BREVO_SENDER,
    });
  } catch (error) {
    req.log.error({ err: error }, "CRM email preview failed");
    if (error instanceof CrmSuppressionLookupError) {
      res.status(503).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: "Não foi possível gerar a prévia de e-mail do CRM." });
  }
});

router.post("/admin/users/email/send", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const parsed = crmEmailSendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid CRM email send request" });
    return;
  }
  try {
    // The RPC replays an existing campaign before consulting this flag, so
    // retries remain recoverable even if the current Brevo key is unavailable.
    const providerAvailable = !!config.BREVO_API_KEY;
    const { data, error } = await crmEmailAdmin().rpc("admin_crm_enqueue_email_campaign", {
      p_preview_id: parsed.data.previewId,
      p_actor_id: adminId,
      p_confirmation_count: parsed.data.confirmationCount,
      p_provider_available: providerAvailable,
    });
    if (error) {
      const message = String((error as { message?: unknown }).message ?? "");
      const expired = message.includes("preview_expired");
      const mismatch = message.includes("confirmation_count_mismatch");
      const missing = message.includes("preview_not_found");
      const forbidden = message.includes("preview_forbidden");
      const brevoUnavailable = message.includes("brevo_unavailable");
      res.status(expired || mismatch || missing || forbidden ? 409 : brevoUnavailable ? 503 : 500).json({
        error: expired ? "A prévia expirou; gere uma nova prévia."
          : mismatch ? "A confirmação deve corresponder exatamente ao número revisado."
            : missing ? "Prévia não encontrada para este administrador."
              : forbidden ? "Prévia não encontrada para este administrador."
                : brevoUnavailable ? "Brevo indisponível; nenhum e-mail foi enfileirado."
              : "Não foi possível enfileirar os e-mails.",
        ...(expired || missing ? { safeToRestart: true } : {}),
      });
      return;
    }
    const result = data as { campaignId: string; queuedCount: number; status: string };
    res.json({ campaignId: result.campaignId, queuedCount: result.queuedCount, status: "queued" });
  } catch (error) {
    req.log.error({ err: error }, "CRM email enqueue failed");
    res.status(500).json({ error: "Não foi possível enfileirar os e-mails." });
  }
});

router.get("/admin/users/email/campaigns/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const campaignId = UuidParam.safeParse(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  if (!campaignId.success) {
    res.status(400).json({ error: "ID inválido" });
    return;
  }
  try {
    const db = crmEmailAdmin();
    const { data: campaign, error } = await db.from("admin_crm_email_campaigns")
      .select("id,actor_id,recipient_count")
      .eq("id", campaignId.data)
      .maybeSingle();
    if (error) throw error;
    if (!campaign) {
      res.status(404).json({ error: "Campanha não encontrada" });
      return;
    }
    if (campaign.actor_id !== adminId) {
      const { data: profile, error: profileError } = await db.from("profiles").select("is_admin").eq("id", adminId).maybeSingle();
      if (profileError) throw profileError;
      if (!profile?.is_admin) {
        res.status(403).json({ error: "Acesso negado" });
        return;
      }
    }
    const { data: countData, error: countError } = await db.rpc("admin_crm_email_campaign_counts", {
      p_campaign_id: campaignId.data,
    });
    if (countError) throw countError;
    const counts = countData as {
      recipientCount: number;
      sentCount: number;
      failedCount: number;
      pendingCount: number;
      processingCount: number;
      skippedCount: number;
    } | null;
    if (!counts || counts.recipientCount !== campaign.recipient_count) {
      throw new Error("CRM campaign aggregate is missing or inconsistent");
    }
    const { sentCount, failedCount, pendingCount, skippedCount } = counts;
    const status = crmCampaignStatusFromCounts(counts);
    const genericError = failedCount > 0 ? "Um ou mais e-mails não foram aceitos pelo provedor." : undefined;
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      campaignId: campaign.id,
      status,
      recipientCount: campaign.recipient_count,
      sentCount,
      failedCount,
      pendingCount,
      skippedCount,
      ...(genericError ? { error: genericError } : {}),
    });
  } catch (error) {
    req.log.error({ err: error }, "CRM campaign status lookup failed");
    res.status(500).json({ error: "Não foi possível consultar a campanha." });
  }
});

router.get("/admin/users", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const limit = Math.min(Number(req.query.limit ?? 100), 1000);
  const search = String(req.query.search ?? "").trim();
  const plan = String(req.query.plan ?? "").trim();
  const account = String(req.query.account ?? "").trim();
  const status = String(req.query.status ?? "").trim();
  const periodDays = Number(req.query.period ?? 0);

  let ids: string[] = [];
  let profiles: Array<Record<string, unknown>> = [];
  const userMap = new Map<string, string | null>();

  if (search || plan || account || status || periodDays > 0) {
    // Server-side filters must query profiles directly. The default CRM list is
    // capped, so filtering that client-side can disagree with the global summary.
    const safeSearch = search.replace(/[(),]/g, " ").replace(/\s+/g, " ").trim();
    let filteredProfilesQuery = supabaseAdmin
      .from("profiles")
      .select("id, full_name, username, plan, courtesy_until, areas_of_expertise, created_at, is_banned, is_shadowbanned, is_admin")
      .not("username", "ilike", "campanha_%")
      .not("full_name", "ilike", "[Campanha]%")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (safeSearch) {
      filteredProfilesQuery = filteredProfilesQuery.or(`full_name.ilike.%${safeSearch}%,username.ilike.%${safeSearch}%`);
    }
    if (plan) {
      filteredProfilesQuery = filteredProfilesQuery.eq("plan", plan);
    }
    if (account === "admin") {
      filteredProfilesQuery = filteredProfilesQuery.eq("is_admin", true);
    } else if (account === "regular") {
      filteredProfilesQuery = filteredProfilesQuery.eq("is_admin", false);
    }
    if (status === "active") {
      filteredProfilesQuery = filteredProfilesQuery.eq("is_banned", false).eq("is_shadowbanned", false);
    } else if (status === "banned") {
      filteredProfilesQuery = filteredProfilesQuery.eq("is_banned", true);
    } else if (status === "shadowbanned") {
      filteredProfilesQuery = filteredProfilesQuery.eq("is_shadowbanned", true);
    }
    if ([7, 30, 90].includes(periodDays)) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - periodDays);
      filteredProfilesQuery = filteredProfilesQuery.gte("created_at", cutoff.toISOString());
    }
    const { data: searchedProfiles, error: searchErr } = await filteredProfilesQuery;

    if (searchErr) {
      res.status(500).json({ error: searchErr.message });
      return;
    }
    profiles = (searchedProfiles ?? []) as Array<Record<string, unknown>>;
    ids = profiles.map((p) => String(p.id));

    // Keep email search working as well, and enrich name matches with email
    // when the matching auth record is in the returned auth page.
    let authSearch: User[];
    try {
      authSearch = await listAuthUsersUpTo(200);
    } catch (authSearchErr) {
      req.log.warn(
        { err: authSearchErr instanceof Error ? authSearchErr.message : authSearchErr },
        "CRM email enrichment unavailable; returning profile matches without auth emails",
      );
      authSearch = [];
    }
    const emailMatches = search ? authSearch.filter((u) =>
      u.email?.toLowerCase().includes(search.toLowerCase()) && !u.email.endsWith("@ibhub.internal"),
    ) : [];
    for (const user of authSearch) {
      if (!user.email?.endsWith("@ibhub.internal")) userMap.set(user.id, user.email ?? null);
    }
    const missingEmailIds = emailMatches.map((u) => u.id).filter((id) => !ids.includes(id));
    if (missingEmailIds.length > 0) {
      const { data: emailProfiles, error: emailProfilesErr } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, username, plan, courtesy_until, areas_of_expertise, created_at, is_banned, is_shadowbanned, is_admin")
        .in("id", missingEmailIds)
        .not("username", "ilike", "campanha_%")
        .not("full_name", "ilike", "[Campanha]%")
        .order("created_at", { ascending: false });
      if (emailProfilesErr) {
        res.status(500).json({ error: emailProfilesErr.message });
        return;
      }
      profiles = [...profiles, ...((emailProfiles ?? []) as Array<Record<string, unknown>>)];
      ids = profiles.map((p) => String(p.id));
    }
  } else {
    try {
      const authUsers = await listAuthUsersUpTo(limit);
      // Exclude virtual campaign users created by the invite-links system
      const realUsers = authUsers.filter((u) => !u.email?.endsWith("@ibhub.internal"));
      ids = realUsers.map((u) => u.id);
      for (const user of realUsers) userMap.set(user.id, user.email ?? null);

      const { data: initialProfiles, error: profErr } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, username, plan, courtesy_until, areas_of_expertise, created_at, is_banned, is_shadowbanned, is_admin")
        .in("id", ids)
        .not("username", "ilike", "campanha_%")
        .not("full_name", "ilike", "[Campanha]%")
        .order("created_at", { ascending: false });
      if (profErr) {
        res.status(500).json({ error: profErr.message });
        return;
      }
      profiles = (initialProfiles ?? []) as Array<Record<string, unknown>>;
    } catch (authErr) {
      req.log.warn(
        { err: authErr instanceof Error ? authErr.message : authErr },
        "CRM auth user listing unavailable; falling back to profiles",
      );
      const { data: fallbackProfiles, error: fallbackErr } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, username, plan, courtesy_until, areas_of_expertise, created_at, is_banned, is_shadowbanned, is_admin")
        .not("username", "ilike", "campanha_%")
        .not("full_name", "ilike", "[Campanha]%")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (fallbackErr) {
        res.status(500).json({ error: fallbackErr.message });
        return;
      }
      profiles = (fallbackProfiles ?? []) as Array<Record<string, unknown>>;
      ids = profiles.map((profile) => String(profile.id));
    }
  }

  const { data: marketAiGrants, error: grantsErr } = ids.length > 0
    ? await supabaseAdmin
        .from("market_ai_access_grants" as any)
        .select("user_id")
        .in("user_id", ids)
    : { data: [], error: null };

  // Before v156 is applied, preserve the old admin-only behavior. Other
  // database errors are surfaced instead of silently misreporting permissions.
  if (grantsErr && grantsErr.code !== "42P01" && grantsErr.code !== "PGRST205") {
    res.status(500).json({ error: grantsErr.message });
    return;
  }
  const marketAiGrantIds = new Set(
    ((marketAiGrants as Array<{ user_id: string }> | null) ?? []).map((g) => g.user_id),
  );

  const result = ((profiles as Array<Record<string, unknown>>) ?? [])
    .map((p) => ({
      ...p,
      email: userMap.get(p.id as string) ?? null,
      market_ai_access_granted: marketAiGrantIds.has(p.id as string),
      market_ai_access: !!p.is_admin || marketAiGrantIds.has(p.id as string),
    }) as Record<string, unknown> & { email: string | null })
    .filter((p) => {
      if (!search) return true;
      const s = search.toLowerCase();
      return (
        String(p.full_name ?? "").toLowerCase().includes(s) ||
        String(p.username ?? "").toLowerCase().includes(s) ||
        String(p.email ?? "").toLowerCase().includes(s)
      );
    });

  res.json({ users: result });
});

router.get("/admin/users/:id/module-access", async (req: Request, res: Response): Promise<void> => {
  if (!await requireAdmin(req, res)) return;
  const parsed = UuidParam.safeParse(req.params.id);
  if (!parsed.success) { res.status(400).json({ error: "Invalid user ID" }); return; }
  res.setHeader("Cache-Control", "private, no-store");
  try {
    res.json({ grants: await getMarketModuleGrants(parsed.data) });
  } catch {
    res.status(503).json({ error: "Module access unavailable" });
  }
});

router.post("/admin/users/:id/module-access/:module", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const parsed = z.object({
    id: UuidParam, module: z.enum(["market", "presentations"]),
    enabled: z.boolean(),
  }).safeParse({ ...req.params, enabled: req.body?.enabled });
  if (!parsed.success) { res.status(400).json({ error: "Invalid module access request" }); return; }
  const { id, module, enabled } = parsed.data;
  const permission = module === "market" ? "admin.market" : "admin.presentation_slides";
  if (!await requireAdminPermission(req, res, adminId, permission)) return;
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const result = await setAuditedModuleAccess(adminId, id, module, enabled);
    res.json({ granted: result.granted });
  } catch {
    res.status(503).json({ error: "Could not update module access" });
  }
});

router.get("/admin/users/:id/access-history", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  res.setHeader("Cache-Control", "private, no-store");
  const parsed = z.object({
    id: UuidParam, module: AccessModule,
    before: z.coerce.number().int().positive().safe().optional(),
  }).safeParse({ id: req.params.id, module: req.query.module, before: req.query.before });
  if (!parsed.success) { res.status(400).json({ error: "Invalid history request" }); return; }
  const { id, module, before } = parsed.data;
  if (!await requireAdminPermission(req, res, adminId, ACCESS_MODULE_PERMISSIONS[module])) return;
  try { res.json(await getModuleAccessHistory(id, module, before)); }
  catch { res.status(503).json({ error: "Access history unavailable" }); }
});

router.get("/admin/users/:id/registration-email", async (req: Request, res: Response): Promise<void> => {
  if (!await requireAdmin(req, res)) return;
  res.setHeader("Cache-Control", "private, no-store");
  const parsed = UuidParam.safeParse(req.params.id);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user ID" });
    return;
  }
  // Fetch the selected Auth record directly: a bounded list of 200 Auth users
  // cannot establish that an older profile has no registration email.
  try {
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(parsed.data);
    if (error || !data?.user) {
      res.status(error?.status === 404 || !error ? 404 : 502)
        .json({ error: "Registration email unavailable" });
      return;
    }
    const email = data.user.email?.trim() || null;
    res.json({ email: email?.toLowerCase().endsWith("@ibhub.internal") ? null : email });
  } catch {
    res.status(502).json({ error: "Registration email unavailable" });
  }
});

router.get("/admin/event-registrations", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const eventSlug = String(req.query.eventSlug ?? CURRENT_EVENT_SLUG).trim();
  const search = String(req.query.search ?? "").trim().replace(/[(),]/g, " ").replace(/\s+/g, " ");
  const syncStatus = String(req.query.syncStatus ?? "all");

  let query = supabaseAdmin
    .from("event_registrations")
    .select("id,event_slug,name,email,whatsapp,company,created_at,brevo_synced_at,confirmation_email_sent_at,referral_link_id", { count: "exact" })
    .eq("event_slug", eventSlug)
    .order("created_at", { ascending: false })
    .limit(5000);

  if (search) {
    query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%,company.ilike.%${search}%,whatsapp.ilike.%${search}%`);
  }
  if (syncStatus === "synced") query = query.not("brevo_synced_at", "is", null);
  if (syncStatus === "pending") query = query.is("brevo_synced_at", null);

  const [
    { data, error },
    { count: totalCount, error: totalError },
    { count: syncedCount, error: syncedError },
    { count: confirmationCount, error: confirmationError },
  ] = await Promise.all([
    query,
    supabaseAdmin
      .from("event_registrations")
      .select("id", { count: "exact", head: true })
      .eq("event_slug", eventSlug),
    supabaseAdmin
      .from("event_registrations")
      .select("id", { count: "exact", head: true })
      .eq("event_slug", eventSlug)
      .not("brevo_synced_at", "is", null),
    supabaseAdmin
      .from("event_registrations")
      .select("id", { count: "exact", head: true })
      .eq("event_slug", eventSlug)
      .not("confirmation_email_sent_at", "is", null),
  ]);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  const summaryError = totalError ?? syncedError ?? confirmationError;
  if (summaryError) {
    res.status(500).json({ error: summaryError.message });
    return;
  }

  const rows = data ?? [];
  const linkIds = [...new Set(rows.map(row => row.referral_link_id).filter(Boolean))] as string[];
  const links = new Map<string, { id: string; event_slug: string; code: string; display_name: string }>();
  // Include inactive links: deactivation must not erase the recorded origin.
  // Bound IN filters so large registration lists do not exceed URL limits.
  for (let offset = 0; offset < linkIds.length; offset += 100) {
    const { data: referralLinks, error: referralError } = await supabaseAdmin
      .from("event_referral_links")
      .select("id,event_slug,code,display_name")
      .eq("event_slug", eventSlug)
      .in("id", linkIds.slice(offset, offset + 100));
    if (referralError) {
      res.status(503).json({ error: "Não foi possível consultar a origem das inscrições. Tente novamente." });
      return;
    }
    for (const link of referralLinks ?? []) links.set(link.id, link);
  }
  res.json({
    registrations: rows.map(row => ({ ...row, referral_origin: registrationOrigin(row, links) })),
    summary: {
      total: totalCount ?? 0,
      brevoSynced: syncedCount ?? 0,
      confirmationsSent: confirmationCount ?? 0,
    },
  });
});

router.get("/admin/event-referrals", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const eventSlug = String(req.query.eventSlug ?? CURRENT_EVENT_SLUG).trim();

  const { data: links, error } = await supabaseAdmin
    .from("event_referral_links")
    .select("id,event_slug,code,display_name,role,owner_user_id,active,created_at,updated_at")
    .eq("event_slug", eventSlug)
    .order("created_at", { ascending: false });
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  const linkIds = (links ?? []).map((link) => link.id);
  const ownerIds = [...new Set((links ?? []).map((link) => link.owner_user_id).filter(Boolean))] as string[];
  const [
    { data: visits, error: visitsError },
    { data: registrations, error: registrationsError },
    { data: owners, error: ownersError },
  ] = await Promise.all([
    linkIds.length
      ? supabaseAdmin.from("event_referral_visits").select("referral_link_id").in("referral_link_id", linkIds).limit(100000)
      : Promise.resolve({ data: [], error: null }),
    linkIds.length
      ? supabaseAdmin.from("event_registrations").select("referral_link_id").in("referral_link_id", linkIds).limit(100000)
      : Promise.resolve({ data: [], error: null }),
    ownerIds.length
      ? supabaseAdmin.from("profiles").select("id,full_name,username").in("id", ownerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const relatedError = visitsError ?? registrationsError ?? ownersError;
  if (relatedError) {
    res.status(500).json({ error: relatedError.message });
    return;
  }

  const visitCounts = new Map<string, number>();
  const registrationCounts = new Map<string, number>();
  for (const row of visits ?? []) visitCounts.set(row.referral_link_id, (visitCounts.get(row.referral_link_id) ?? 0) + 1);
  for (const row of registrations ?? []) registrationCounts.set(row.referral_link_id, (registrationCounts.get(row.referral_link_id) ?? 0) + 1);
  const ownerMap = new Map((owners ?? []).map((owner) => [owner.id, owner]));
  const { data: salesRows, error: salesError } = await supabaseAdmin.rpc("launch_sales_summary");
  if (salesError) {
    res.status(503).json({ error: "Não foi possível confirmar os fechamentos. Tente novamente." }); return;
  }
  const salesMap = new Map((salesRows ?? []).map((row: any) => [row.referral_link_id, {
    closings: Number(row.closings), monthly: Number(row.monthly), annual: Number(row.annual),
    renewals: Number(row.renewals), initialPaidCents: Number(row.initial_paid_cents),
    renewalPaidCents: Number(row.renewal_paid_cents), refundedCents: Number(row.refunded_cents),
    netCents: Number(row.net_cents),
  }]));

  const referrals = (links ?? []).map((link) => {
    const visitCount = visitCounts.get(link.id) ?? 0;
    const registrationCount = registrationCounts.get(link.id) ?? 0;
    return {
      ...link,
      owner: link.owner_user_id ? ownerMap.get(link.owner_user_id) ?? null : null,
      visits: visitCount,
      registrations: registrationCount,
      conversionRate: visitCount > 0 ? Math.round((registrationCount / visitCount) * 1000) / 10 : 0,
      url: `https://www.ibhub.com.br/ofuturodomercado/?ref=${encodeURIComponent(link.code)}`,
      salesUrl: `https://www.ibhub.com.br/lancamento?ref=${encodeURIComponent(link.code)}`,
      sales: salesMap.get(link.id) ?? { closings: 0, monthly: 0, annual: 0, renewals: 0, initialPaidCents: 0, renewalPaidCents: 0, refundedCents: 0, netCents: 0 },
    };
  });
  res.json({
    referrals,
    summary: {
      links: referrals.length,
      activeLinks: referrals.filter((item) => item.active).length,
      visits: referrals.reduce((sum, item) => sum + item.visits, 0),
      registrations: referrals.reduce((sum, item) => sum + item.registrations, 0),
    },
  });
});

router.post("/admin/event-referrals", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const body = parseBody(EventReferralCreateBody, req.body, res);
  if (!body) return;

  const { data, error } = await supabaseAdmin.from("event_referral_links").insert({
    event_slug: body.eventSlug,
    code: body.code,
    display_name: body.displayName,
    role: body.role,
    owner_user_id: body.ownerUserId ?? null,
  }).select("*").single();
  if (error) {
    res.status(error.code === "23505" ? 409 : 500).json({
      error: error.code === "23505" ? "Este código já está em uso neste evento." : error.message,
    });
    return;
  }
  res.status(201).json({ referral: data });
});

router.patch("/admin/event-referrals/:id", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const id = UuidParam.safeParse(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "ID inválido" });
    return;
  }
  const body = parseBody(EventReferralUpdateBody, req.body, res);
  if (!body) return;
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.code !== undefined) update.code = body.code;
  if (body.displayName !== undefined) update.display_name = body.displayName;
  if (body.role !== undefined) update.role = body.role;
  if (body.ownerUserId !== undefined) update.owner_user_id = body.ownerUserId;
  if (body.active !== undefined) update.active = body.active;

  const { data, error } = await supabaseAdmin
    .from("event_referral_links")
    .update(update)
    .eq("id", id.data)
    .select("*")
    .maybeSingle();
  if (error) {
    res.status(error.code === "23505" ? 409 : 500).json({ error: error.message });
    return;
  }
  if (!data) {
    res.status(404).json({ error: "Link não encontrado" });
    return;
  }
  res.json({ referral: data });
});

router.post("/admin/event-registrations/sync-brevo", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const eventSlug = String(req.body?.eventSlug ?? CURRENT_EVENT_SLUG).trim();
  const { data, error } = await supabaseAdmin
    .from("event_registrations")
    .select("id,email,name")
    .eq("event_slug", eventSlug)
    .is("brevo_synced_at", null)
    .order("created_at", { ascending: true })
    .limit(5000);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  let synced = 0;
  let failed = 0;
  for (const registration of data ?? []) {
    const ok = await upsertEventRegistrationContact({
      email: registration.email,
      fullName: registration.name,
    });
    if (ok) {
      synced += 1;
      await supabaseAdmin
        .from("event_registrations")
        .update({ brevo_synced_at: new Date().toISOString() })
        .eq("id", registration.id);
    } else {
      failed += 1;
    }
  }

  res.json({ success: failed === 0, total: data?.length ?? 0, synced, failed });
});

// ─── IA de Mercado controlled rollout ────────────────────────────────────────

router.get("/admin/market-ai/settings", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { data, error } = await supabaseAdmin
    .from("feature_flags")
    .select("enabled, updated_at")
    .eq("key", MARKET_AI_GLOBAL_FLAG)
    .maybeSingle();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({
    global_enabled: !!data?.enabled,
    updated_at: data?.updated_at ?? null,
  });
});

router.put("/admin/market-ai/settings", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(MarketAiAccessBody, req.body, res);
  if (!body) return;

  const now = new Date().toISOString();
  const { error } = await supabaseAdmin
    .from("feature_flags")
    .upsert({
      key: MARKET_AI_GLOBAL_FLAG,
      enabled: body.enabled,
      updated_at: now,
      updated_by: adminId,
    }, { onConflict: "key" });

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ success: true, global_enabled: body.enabled, updated_at: now });
});

router.get("/admin/settings/feature-flags", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const { data, error } = await supabaseAdmin.from("feature_flags")
    .select("key, enabled").in("key", ["enquetes", "stories", "manutencao"]);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ flags: data ?? [] });
});

router.put("/admin/settings/feature-flags", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;
  const value = parseBody(FeatureFlagsBody, req.body, res);
  if (!value) return;
  const { data, error } = await supabaseAdmin.from("feature_flags")
    .upsert({ key: value.key, enabled: value.enabled, updated_at: new Date().toISOString(), updated_by: adminId }, { onConflict: "key" })
    .select("key, enabled").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data);
});

router.put("/admin/users/:userId/market-ai-access", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const userIdResult = UuidParam.safeParse(req.params.userId);
  if (!userIdResult.success) {
    res.status(400).json({ error: "ID de usuário inválido" });
    return;
  }
  const body = parseBody(MarketAiAccessBody, req.body, res);
  if (!body) return;

  const userId = userIdResult.data;
  const { data: profile, error: profileErr } = await supabaseAdmin
    .from("profiles")
    .select("id, is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (profileErr) {
    res.status(500).json({ error: profileErr.message });
    return;
  }
  if (!profile) {
    res.status(404).json({ error: "Usuário não encontrado" });
    return;
  }

  res.setHeader("Cache-Control", "private, no-store");
  try { await setAuditedModuleAccess(adminId, userId, "market_ai", body.enabled); }
  catch { res.status(503).json({ error: "Could not update module access" }); return; }
  res.json({
    success: true,
    granted: body.enabled,
    effective_access: !!profile.is_admin || body.enabled,
  });
});

router.post("/admin/reset-password", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(ResetPasswordBody, req.body, res);
  if (!body) return;
  const { userId } = body;

  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email: await (async () => {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(userId);
      return u?.user?.email ?? "";
    })(),
  });

  if (error || !data?.properties?.action_link) {
    res.status(500).json({ error: error?.message ?? "Could not generate reset link" });
    return;
  }

  res.json({ resetLink: data.properties.action_link });
});

router.post("/admin/set-password", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(SetPasswordBody, req.body, res);
  if (!body) return;
  const { userId, newPassword } = body;

  // Set both in one provider update: never report success for a password whose
  // mandatory-change flag failed in a separate, later request.
  const { error: passErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: newPassword,
    user_metadata: { must_change_password: true },
  });
  if (passErr) {
    res.status(502).json({ error: "Não foi possível confirmar a alteração da senha." });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ success: true });
});

router.get("/admin/user-by-email", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const email = String(req.query.email ?? "").trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: "email query param is required" });
    return;
  }

  const { data: authUsers, error: authErr } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
  if (authErr) {
    res.status(500).json({ error: authErr.message });
    return;
  }

  const found = authUsers.users.find((u) => (u.email ?? "").toLowerCase() === email);
  if (!found) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, plan, courtesy_until")
    .eq("id", found.id)
    .maybeSingle();

  res.json({ user: { ...profile, email: found.email } });
});

router.get("/admin/admin-list", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { data: profiles, error: profErr } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, avatar_url")
    .eq("is_admin", true)
    .order("full_name", { ascending: true });

  if (profErr) {
    res.status(500).json({ error: profErr.message });
    return;
  }

  const adminProfiles = (profiles ?? []) as Array<{
    id: string;
    full_name: string | null;
    username: string | null;
    avatar_url: string | null;
  }>;

  const emailMap = new Map<string, string | null>();
  let page = 1;
  let hasMore = true;
  while (hasMore) {
    const { data: authPage, error: authErr } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000, page });
    if (authErr) {
      res.status(500).json({ error: authErr.message });
      return;
    }
    for (const u of authPage.users) emailMap.set(u.id, u.email ?? null);
    hasMore = authPage.users.length === 1000;
    page += 1;
  }

  const result = adminProfiles
    .map((p) => ({ ...p, email: emailMap.get(p.id) ?? null }))
    .filter((p) => !p.email?.endsWith("@ibhub.internal")); // exclude virtual campaign profiles

  res.json({ admins: result });
});

router.post("/admin/create-admin", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(CreateAdminBody, req.body, res);
  if (!body) return;
  const { fullName, email, password } = body;

  const { data: createData, error: createErr } = await supabaseAdmin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName.trim() },
  });

  if (createErr || !createData?.user) {
    res.status(500).json({ error: createErr?.message ?? "Failed to create user" });
    return;
  }

  const newUserId = createData.user.id;

  const { error: profileErr } = await supabaseAdmin
    .from("profiles")
    .upsert({ id: newUserId, full_name: fullName.trim(), is_admin: true }, { onConflict: "id" });

  if (profileErr) {
    await supabaseAdmin.auth.admin.deleteUser(newUserId);
    res.status(500).json({ error: "Failed to set admin flag; user creation rolled back: " + profileErr.message });
    return;
  }

  res.json({ success: true, userId: newUserId });
});

// Search existing users by email or name (for admin promotion)
router.get("/admin/search-users", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const query = String(req.query.q ?? "").trim().toLowerCase();
  if (!query || query.length < 2) {
    res.json({ users: [] });
    return;
  }

  const { data: profiles, error } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, avatar_url, is_admin")
    .or(`full_name.ilike.%${query}%,username.ilike.%${query}%`)
    .not("username", "ilike", "campanha_%")
    .not("full_name", "ilike", "[Campanha]%")
    .limit(10);

  if (error) { res.status(500).json({ error: error.message }); return; }

  // Enrich with email from auth.users
  const ids = (profiles ?? []).map((p: any) => p.id);
  const emailMap = new Map<string, string>();
  if (ids.length > 0) {
    const { data: authUsers } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
    for (const u of authUsers?.users ?? []) emailMap.set(u.id, u.email ?? "");
  }

  // Try email-based search as well (by looking up auth users)
  let extraProfile: any | null = null;
  if (query.includes("@")) {
    const { data: authUsers } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
    const matched = authUsers?.users.find((u) => u.email?.toLowerCase().includes(query));
    if (matched && !ids.includes(matched.id)) {
      const { data: p } = await supabaseAdmin.from("profiles").select("id, full_name, username, avatar_url, is_admin").eq("id", matched.id).maybeSingle();
      if (p) extraProfile = { ...p, email: matched.email ?? null };
    }
  }

  const result = (profiles ?? []).map((p: any) => ({
    ...p,
    email: emailMap.get(p.id) ?? null,
  }));
  if (extraProfile) result.push(extraProfile);

  res.json({ users: result });
});

// Grant admin access to an existing user
router.post("/admin/grant-admin", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(UserIdBody, req.body, res);
  if (!body) return;
  const { userId } = body;

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ is_admin: true })
    .eq("id", userId);

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ success: true });
});

// Revoke admin access from a user
router.post("/admin/revoke-admin", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(UserIdBody, req.body, res);
  if (!body) return;
  const { userId } = body;
  if (userId === adminId) { res.status(400).json({ error: "Você não pode revogar o seu próprio acesso." }); return; }

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ is_admin: false })
    .eq("id", userId);

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ success: true });
});

// Ban or unban a user
router.post("/admin/ban-user", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(BanUserBody, req.body, res);
  if (!body) return;
  const { userId, ban } = body;

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ is_banned: ban })
    .eq("id", userId);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  // Revoke all active sessions for the user via Supabase Auth
  const banDuration = ban ? "876600h" : "none";
  const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(userId, { ban_duration: banDuration });
  if (authErr) {
    res.status(500).json({ error: `Auth session revocation failed: ${authErr.message}` });
    return;
  }

  res.json({ success: true });
});

// Shadowban or un-shadowban a user
router.post("/admin/shadowban-user", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(ShadowbanBody, req.body, res);
  if (!body) return;
  const { userId, shadowban } = body;

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ is_shadowbanned: shadowban })
    .eq("id", userId);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ success: true });
});

// Change a user's plan
router.post("/admin/change-plan", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(ChangePlanBody, req.body, res);
  if (!body) return;
  const { userId, plan, isCourtesy } = body;

  const { data: planRows } = await supabaseAdmin
    .from("plans")
    .select("id")
    .eq("id", plan)
    .maybeSingle();
  if (!planRows) {
    res.status(400).json({ error: `Plano "${plan}" não encontrado. Verifique os planos cadastrados no Plan Builder.` });
    return;
  }

  const update: Record<string, unknown> = { plan };

  if (isCourtesy === true) {
    // Grant courtesy access for 10 years (effectively permanent until admin revokes)
    const courtesyUntil = new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000).toISOString();
    update.courtesy_until = courtesyUntil;
  } else if (isCourtesy === false) {
    update.courtesy_until = null;
  }

  const { error } = await supabaseAdmin
    .from("profiles")
    .update(update)
    .eq("id", userId);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ success: true });
});

// Delete a post (content moderation)
router.delete("/admin/posts/:postId", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { postId } = req.params as { postId: string };
  if (!postId) {
    res.status(400).json({ error: "postId is required" });
    return;
  }

  const { error } = await supabaseAdmin.from("posts").delete().eq("id", postId);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ success: true });
});

// Toggle pin on a post
router.patch("/admin/posts/:postId/pin", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { postId } = req.params as { postId: string };
  const parsed = parseBody(PinPostBody, req.body, res);
  if (!parsed) return;

  const { error } = await supabaseAdmin.from("posts").update({ is_pinned: parsed.is_pinned }).eq("id", postId);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ success: true, is_pinned: parsed.is_pinned });
});

// List recent posts for moderation
router.get("/admin/posts", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const limit = Math.min(Number(req.query.limit ?? 100), 500);
  const search = String(req.query.search ?? "").trim().toLowerCase();

  const { data, error } = await supabaseAdmin
    .from("posts")
    .select("id, content, image_url, created_at, user_id, is_pinned")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  type RawPost = { id: string; content: string | null; image_url: string | null; created_at: string; user_id: string };
  const posts = (data ?? []) as RawPost[];
  const userIds = [...new Set(posts.map((p) => p.user_id))];
  const { data: profiles } = await supabaseAdmin.from("profiles").select("id, full_name").in("id", userIds);
  type RawProfile = { id: string; full_name: string | null };
  const nameMap = new Map(((profiles ?? []) as RawProfile[]).map((p) => [p.id, p.full_name]));

  const result = posts.map((p) => ({ ...p, author_name: nameMap.get(p.user_id) ?? null }));
  const filtered = search
    ? result.filter((p) =>
        (p.content ?? "").toLowerCase().includes(search) ||
        (p.author_name ?? "").toLowerCase().includes(search)
      )
    : result;

  res.json({ posts: filtered });
});

// Generate a short-lived signed URL for a private CV in Supabase Storage.
// Caller must be authenticated (any user). RLS on the 'cvs' bucket ensures
// only the file owner or service role can sign — here we use service role
// on behalf of the caller (caller proves identity via JWT).
router.post("/cv/signed-url", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return;
  }
  const token = authHeader.slice(7);
  const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
  if (userError || !userData?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  const parsed = parseBody(CvSignedUrlBody, req.body, res);
  if (!parsed) return;
  const { path, application_id } = parsed;

  const userId = userData.user.id;
  const expectedPrefix = `cvs/${userId}/`;
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  const isAdmin = !!(profile as { is_admin?: boolean } | null)?.is_admin;

  let authorized = path.startsWith(expectedPrefix) || isAdmin;

  // Recruiter access: caller is opportunity owner or company-page admin
  // for the application that holds this cv_url.
  if (!authorized && application_id) {
    const { data: app } = await supabaseAdmin
      .from("opportunity_applications")
      .select("opportunity_id, cv_url")
      .eq("id", application_id)
      .maybeSingle();
    const appRow = app as { opportunity_id?: string; cv_url?: string | null } | null;
    if (appRow?.opportunity_id) {
      // Confirm the requested path matches the stored cv_url for this application.
      const stored = appRow.cv_url ?? "";
      const storedPath = stored.startsWith("cvs://") ? stored.slice("cvs://".length) : null;
      if (storedPath === path) {
        const { data: opp } = await supabaseAdmin
          .from("opportunities")
          .select("created_by, company_page_id")
          .eq("id", appRow.opportunity_id)
          .maybeSingle();
        const oppRow = opp as { created_by?: string; company_page_id?: string | null } | null;
        if (oppRow?.created_by === userId) {
          authorized = true;
        } else if (oppRow?.company_page_id) {
          const { data: pageOwner } = await supabaseAdmin
            .from("company_pages")
            .select("owner_id")
            .eq("id", oppRow.company_page_id)
            .maybeSingle();
          if ((pageOwner as { owner_id?: string } | null)?.owner_id === userId) {
            authorized = true;
          } else {
            const { data: adminRow } = await supabaseAdmin
              .from("company_page_admins")
              .select("user_id")
              .eq("company_page_id", oppRow.company_page_id)
              .eq("user_id", userId)
              .maybeSingle();
            if (adminRow) authorized = true;
          }
        }
      }
    }
  }

  if (!authorized) {
    res.status(403).json({ error: "Access denied: you cannot access this CV" });
    return;
  }

  const { data, error } = await supabaseAdmin.storage.from("cvs").createSignedUrl(path, 3600);
  if (error || !data) {
    res.status(500).json({ error: "Failed to generate signed URL" });
    return;
  }

  res.json({ signedUrl: data.signedUrl, expiresIn: 3600 });
});

// Broadcast notification (in-app) to segments
router.post("/admin/broadcast-notification", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const parsed = parseBody(BroadcastNotifBody, req.body, res);
  if (!parsed) return;
  const { title, body, segment } = parsed;

  const VALID_SEGMENTS = ["all", "gratuito", "comunidade_ideal_bi", "profissional", "basico", "empresa", "executivo"];
  const seg = segment ?? "all";
  if (!VALID_SEGMENTS.includes(seg)) {
    res.status(400).json({ error: `Invalid segment. Valid values: ${VALID_SEGMENTS.join(", ")}` });
    return;
  }

  let query = supabaseAdmin.from("profiles").select("id");
  if (seg !== "all") {
    query = query.eq("plan", seg);
  }

  const { data: recipients, error: recipError } = await query;
  if (recipError || !recipients) {
    res.status(500).json({ error: "Failed to fetch recipients" });
    return;
  }

  const count = recipients.length;
  type Recipient = { id: string };
  const notifs = (recipients as Recipient[]).map((r) => ({
    user_id: r.id,
    type: "broadcast",
    message: `${title}: ${body}`,
    read: false,
  }));

  const BATCH_SIZE = 500;
  const batchErrors: string[] = [];
  for (let i = 0; i < notifs.length; i += BATCH_SIZE) {
    const { error: batchErr } = await supabaseAdmin
      .from("notifications")
      .insert(notifs.slice(i, i + BATCH_SIZE));
    if (batchErr) batchErrors.push(batchErr.message);
  }

  if (batchErrors.length > 0) {
    res.status(500).json({ error: "Failed to insert some notifications", details: batchErrors });
    return;
  }

  const { error: logErr } = await supabaseAdmin.from("notification_broadcasts").insert({
    title,
    body,
    segment: seg,
    sent_at: new Date().toISOString(),
    sent_count: count,
  });

  if (logErr) {
    res.status(500).json({ error: "Notifications sent but failed to log broadcast", details: logErr.message });
    return;
  }

  res.json({ success: true, count, message: `Notificação enviada para ${count} usuário(s).` });
});

// Broadcast push notification to a segment of users
router.post("/admin/broadcast-push", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const parsed = parseBody(BroadcastPushBody, req.body, res);
  if (!parsed) return;
  const { title, body, segment, deepLink, logId } = parsed;

  // Build query for push tokens based on segment
  let tokenQuery = supabaseAdmin
    .from("push_tokens")
    .select("token, user_id, profiles!inner(plan)")
    .not("token", "is", null);

  // Filter by plan — clients pass either "all" / "Todos os usuários" or a specific plan value.
  // Both English plan keys and Portuguese display labels are accepted; unknown values → 400.
  const planMap: Record<string, string> = {
    "gratuito": "gratuito",
    "basico": "basico",
    "profissional": "profissional",
    "empresarial": "empresarial",
    "premium": "premium",
    // Portuguese display label equivalents (mobile admin screen)
    "Gratuito": "gratuito",
    "Básico": "basico",
    "Profissional": "profissional",
    "Empresarial": "empresarial",
    "Premium": "premium",
  };
  const broadcastAll = !segment || segment === "all" || segment === "Todos os usuários";
  if (!broadcastAll) {
    const planValue = planMap[segment];
    if (!planValue) {
      res.status(400).json({
        error: `Invalid segment "${segment}". Valid values: all, ${Object.keys(planMap).join(", ")}.`,
      });
      return;
    }
    tokenQuery = tokenQuery.eq("profiles.plan", planValue);
  }

  const { data: tokenRows, error: tokenErr } = await tokenQuery;
  if (tokenErr) {
    res.status(500).json({ error: "Failed to fetch push tokens: " + tokenErr.message });
    return;
  }

  const tokens = (tokenRows ?? []).map((r: any) => r.token as string).filter(Boolean);

  if (tokens.length === 0) {
    res.json({ success: true, sent: 0, message: "No tokens found for this segment" });
    return;
  }

  // Send in batches of 100 via Expo push API
  const chunks: string[][] = [];
  for (let i = 0; i < tokens.length; i += 100) {
    chunks.push(tokens.slice(i, i + 100));
  }

  let sent = 0;
  for (const chunk of chunks) {
    const messages = chunk.map((token) => ({
      to: token,
      title,
      body,
      sound: "default" as const,
      data: deepLink ? { deepLink } : {},
    }));
    try {
      const pushRes = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages),
        signal: providerTimeoutSignal("expoPush"),
      });
      if (pushRes.ok) sent += chunk.length;
    } catch {}
  }

  // Mark log entry as sent if logId provided
  if (logId) {
    try {
      await supabaseAdmin
        .from("push_notification_logs")
        .update({ sent_at: new Date().toISOString(), recipients_count: sent })
        .eq("id", logId);
    } catch (_) { /* ignore log update errors */ }
  }

  res.json({ success: true, sent, total: tokens.length });
});

// ─── PUT /admin/presentations/:id/published ───────────────────────────────────
/**
 * Toggles the `published` flag on a market_presentation.
 * When publishing (draft → published), broadcasts a push to all users.
 * Admin-only.
 *
 * Body: { published: boolean }
 */
router.put("/admin/presentations/:id/published", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(PublishedBody, req.body, res);
  if (!body) return;
  const { published } = body;

  const presentationId = req.params.id;

  // Fetch current status to detect the draft → published transition
  const { data: current } = await supabaseAdmin
    .from("market_presentations")
    .select("id, title, published")
    .eq("id", presentationId)
    .maybeSingle() as { data: { id: string; title: string; published: boolean } | null };

  if (!current) {
    res.status(404).json({ error: "Apresentação não encontrada." });
    return;
  }

  const wasPublished = current.published;

  const { error: updateErr } = await supabaseAdmin
    .from("market_presentations")
    .update({ published, updated_at: new Date().toISOString() })
    .eq("id", presentationId);

  if (updateErr) {
    res.status(500).json({ error: updateErr.message });
    return;
  }

  // Broadcast push only on the draft → published transition
  if (!wasPublished && published) {
    const titleLabel = current.title.length > 60 ? current.title.slice(0, 60) + "…" : current.title;
    void broadcastPushToAllUsers({
      title: "🎬 Nova apresentação disponível!",
      body: titleLabel,
      data: {
        type: "new_presentation",
        presentationId,
        deepLink: "/(tabs)/mercado",
      },
    }).catch((err) => logger.error({ err }, "admin: failed to enqueue broadcast push"));
  }

  res.json({ ok: true, published });
});

// ─── GET /admin/users/:id/credits ─────────────────────────────────────────────
/** Returns the current AI search credits state for a user. Admin-only. */
router.get("/admin/users/:id/credits", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { data } = await supabaseAdmin
    .from("ai_search_credits")
    .select("credits_remaining, credits_total")
    .eq("user_id", req.params.id)
    .maybeSingle() as { data: { credits_remaining: number; credits_total: number } | null };

  res.json({ credits_remaining: data?.credits_remaining ?? 0, credits_total: data?.credits_total ?? 0 });
});

// ─── POST /admin/users/:id/credits ────────────────────────────────────────────
/**
 * Manually grants extra AI search credits to a user.
 * Body: { amount: number }  — positive integer, added on top of current remaining.
 * credits_total is also bumped by the same amount so the UI shows the correct quota.
 * Admin-only.
 */
router.post("/admin/users/:id/credits", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(AmountBody, req.body, res);
  if (!body) return;
  const { amount } = body;

  const targetId = req.params.id as string;

  const { data, error } = await supabaseAdmin.rpc("admin_adjust_shared_ai_credits" as any, {
    p_user_id: targetId,
    p_amount: amount,
  });
  if (error) { res.status(500).json({ error: error.message }); return; }
  const { credits_remaining, credits_total } = data as { credits_remaining: number; credits_total: number };

  // Notify the user about the manual grant
  if (amount > 0) {
    void sendPushToUser({
      userId: targetId,
      title: "🎁 Créditos de IA adicionados!",
      body: `+${amount} crédito${amount === 1 ? "" : "s"} de busca IA adicionado${amount === 1 ? "" : "s"} à sua conta. Total disponível: ${credits_remaining}.`,
      data: { type: "credits_granted", deepLink: "/(tabs)/mercado" },
    }).catch((err) => logger.error({ err, userId: targetId }, "admin: failed to enqueue credit push"));
  }

  res.json({ ok: true, credits_remaining, credits_total });
});

// ─── GET /admin/users/:id/reveal-credits ──────────────────────────────────────
/** Returns the current reveal (financial data) credits for a user. Admin-only. */
router.get("/admin/users/:id/reveal-credits", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { data } = await supabaseAdmin
    .from("bi_reveal_credits")
    .select("credits_remaining, credits_total")
    .eq("user_id", req.params.id)
    .maybeSingle() as { data: { credits_remaining: number; credits_total: number } | null };

  res.json({ credits_remaining: data?.credits_remaining ?? 0, credits_total: data?.credits_total ?? 0 });
});

// ─── POST /admin/users/:id/reveal-credits ─────────────────────────────────────
/**
 * Manually adjusts reveal (financial data) credits for a user.
 * Body: { amount: number } — positive = grant, negative = deduct.
 * Admin-only.
 */
router.post("/admin/users/:id/reveal-credits", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(AmountBody, req.body, res);
  if (!body) return;
  const { amount } = body;

  const targetId = req.params.id as string;
  const now = new Date().toISOString();
  const period = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-01`;

  const { data: existing } = await supabaseAdmin
    .from("bi_reveal_credits")
    .select("credits_remaining, credits_total")
    .eq("user_id", targetId)
    .maybeSingle() as { data: { credits_remaining: number; credits_total: number } | null };

  let credits_remaining: number;
  let credits_total: number;

  if (!existing) {
    credits_remaining = Math.max(0, amount);
    credits_total     = Math.max(0, amount);
    await supabaseAdmin.from("bi_reveal_credits").insert({
      user_id: targetId, credits_remaining, credits_total, period_start: period,
    });
  } else {
    credits_remaining = Math.max(0, existing.credits_remaining + amount);
    credits_total     = Math.max(0, existing.credits_total + amount);
    await supabaseAdmin.from("bi_reveal_credits")
      .update({ credits_remaining, credits_total, updated_at: now })
      .eq("user_id", targetId);
  }

  if (amount > 0) {
    void sendPushToUser({
      userId: targetId,
      title: "🎁 Consultas especiais adicionadas!",
      body: `+${amount} consulta${amount === 1 ? "" : "s"} especial${amount === 1 ? "" : "is"} adicionada${amount === 1 ? "" : "s"} à sua conta.`,
      data: { type: "credits_granted", deepLink: "/(tabs)/mercado" },
    }).catch((err) => logger.error({ err, userId: targetId }, "admin: failed to enqueue credit push"));
  }

  res.json({ ok: true, credits_remaining, credits_total });
});

/**
 * DELETE /admin/delete-user
 * Permanently deletes a user account and all associated data.
 * Body: { userId: string }
 * Admin-only. Cannot delete your own account via this endpoint.
 */
router.delete("/admin/delete-user", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(DeleteUserBody, req.body, res);
  if (!body) return;
  const { userId } = body;

  if (userId === adminId) {
    res.status(400).json({ error: "Não é possível deletar sua própria conta pelo painel admin." });
    return;
  }

  const storageWarnings: string[] = [];

  const STORAGE_TARGETS: Array<{ bucket: string; prefix: string }> = [
    { bucket: "avatars",          prefix: userId },
    { bucket: "post-images",      prefix: userId },
    { bucket: "post-videos",      prefix: userId },
    { bucket: "stories",          prefix: userId },
    { bucket: "chat-attachments", prefix: `chat/${userId}` },
    { bucket: "chat-attachments", prefix: `portfolio/${userId}` },
    { bucket: "cvs",              prefix: `cvs/${userId}` },
  ];

  const BUCKET_NOT_FOUND_PATTERNS = ["not found", "does not exist", "The resource was not found"];
  const isBucketMissing = (msg: string) =>
    BUCKET_NOT_FOUND_PATTERNS.some((p) => msg.toLowerCase().includes(p.toLowerCase()));

  async function deleteStoragePrefix(bucket: string, prefix: string): Promise<void> {
    const PAGE = 1000;
    for (;;) {
      const { data: files, error: listErr } = await supabaseAdmin.storage
        .from(bucket).list(prefix, { limit: PAGE, offset: 0 });
      if (listErr) {
        if (isBucketMissing(listErr.message)) break;
        storageWarnings.push(`list ${bucket}/${prefix}: ${listErr.message}`);
        break;
      }
      if (!files || files.length === 0) break;
      const paths = files.map((f: { name: string }) => `${prefix}/${f.name}`);
      const { error: removeErr } = await supabaseAdmin.storage.from(bucket).remove(paths);
      if (removeErr) { storageWarnings.push(`remove ${bucket}/${prefix}: ${removeErr.message}`); break; }
      if (files.length < PAGE) break;
    }
  }

  await Promise.all(
    STORAGE_TARGETS.map(async ({ bucket, prefix }) => {
      try { await deleteStoragePrefix(bucket, prefix); }
      catch (e: unknown) { storageWarnings.push(`${bucket}/${prefix}: ${e instanceof Error ? e.message : String(e)}`); }
    })
  );

  async function deleteTable(table: string, query: () => PromiseLike<{ error: { message: string } | null }>): Promise<string | null> {
    try {
      const { error } = await query();
      return error ? `delete ${table}: ${error.message}` : null;
    } catch (e: unknown) {
      return `delete ${table}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  const dbResults = await Promise.all([
    deleteTable("comment_likes",  () => supabaseAdmin.from("comment_likes").delete().eq("user_id", userId)),
    deleteTable("likes",          () => supabaseAdmin.from("likes").delete().eq("user_id", userId)),
    deleteTable("bookmarks",      () => supabaseAdmin.from("bookmarks").delete().eq("user_id", userId)),
    deleteTable("wine_cellar",    () => supabaseAdmin.from("wine_cellar").delete().eq("user_id", userId)),
    deleteTable("post_hidden",    () => supabaseAdmin.from("post_hidden").delete().eq("user_id", userId)),
    deleteTable("user_blocks",    () => supabaseAdmin.from("user_blocks").delete().or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)),
    deleteTable("comments",       () => supabaseAdmin.from("comments").delete().eq("user_id", userId)),
    deleteTable("stories",        () => supabaseAdmin.from("stories").delete().eq("user_id", userId)),
    deleteTable("posts",          () => supabaseAdmin.from("posts").delete().eq("user_id", userId)),
    deleteTable("bi_reveal_credits", () => supabaseAdmin.from("bi_reveal_credits").delete().eq("user_id", userId)),
    deleteTable("push_tokens",    () => supabaseAdmin.from("push_tokens").delete().eq("user_id", userId)),
    deleteTable("follows",        () => supabaseAdmin.from("follows").delete().or(`follower_id.eq.${userId},following_id.eq.${userId}`)),
    deleteTable("connections",    () => supabaseAdmin.from("connections").delete().or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)),
    deleteTable("company_pages",  () => supabaseAdmin.from("company_pages").delete().eq("owner_id", userId)),
  ]);
  const dbWarnings = dbResults.filter((w): w is string => w !== null);

  // Delete profile row (must happen before auth deletion to avoid FK violations)
  const { error: profileDelErr } = await supabaseAdmin.from("profiles").delete().eq("id", userId);
  if (profileDelErr) {
    req.log.warn({ err: profileDelErr, targetUserId: userId }, "[admin/deleteUser] profile delete warning (non-fatal)");
  }

  const allWarnings = [...storageWarnings, ...dbWarnings];
  if (allWarnings.length > 0) {
    req.log.error({ warnings: allWarnings, targetUserId: userId }, "[admin/deleteUser] cleanup failures, aborting");
    res.status(500).json({ error: "Falha ao limpar dados do usuário. Tente novamente.", warnings: allWarnings });
    return;
  }

  const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (deleteError) {
    req.log.error({ err: deleteError, targetUserId: userId }, "[admin/deleteUser] auth deletion failed");
    res.status(500).json({ error: deleteError.message ?? "Falha ao deletar usuário." });
    return;
  }

  req.log.info({ targetUserId: userId, adminId }, "[admin/deleteUser] user deleted");
  res.status(200).json({ success: true });
});

/* ─── Company Pages — Market Feed Access ────────────────────────────────── */

/**
 * GET /admin/company-pages
 * Returns all company pages with their can_post_market flag. ADMIN ONLY.
 */
router.get("/admin/company-pages", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  let query = supabaseAdmin
    .from("company_pages")
    .select("id, name, avatar_url, can_post_market, created_at")
    .order("name", { ascending: true });

  if (q) {
    query = query.ilike("name", `%${q}%`);
  }

  const { data, error } = await query;
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ companies: data ?? [] });
});

/**
 * PATCH /admin/company-pages/:id/market-access
 * Toggle the can_post_market flag for a company page. ADMIN ONLY.
 * Body: { can_post_market: boolean }
 */
router.patch("/admin/company-pages/:id/market-access", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(MarketAccessBody, req.body, res);
  if (!body) return;
  const { can_post_market } = body;

  const { data, error } = await supabaseAdmin
    .from("company_pages")
    .update({ can_post_market })
    .eq("id", req.params.id)
    .select("id, name, can_post_market")
    .maybeSingle();

  if (error) { res.status(500).json({ error: error.message }); return; }
  if (!data) { res.status(404).json({ error: "Empresa não encontrada" }); return; }
  res.json(data);
});

/**
 * GET /admin/credits/daily?days=30
 * Returns daily credit usage (ai_search + bi_reveal) for the last N days.
 */
router.get("/admin/credits/daily", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const days = Math.min(parseInt((req.query.days as string) || "30", 10), 90);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from("ai_credit_usage_log")
    .select("credit_type, created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: true });

  if (error) { res.status(500).json({ error: error.message }); return; }

  const dayMap: Record<string, { ai_search: number; bi_reveal: number; market_ia: number }> = {};
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    dayMap[d] = { ai_search: 0, bi_reveal: 0, market_ia: 0 };
  }

  for (const row of (data ?? []) as { credit_type: string; created_at: string }[]) {
    const day = row.created_at.slice(0, 10);
    if (dayMap[day]) {
      if (row.credit_type === "ai_search") dayMap[day].ai_search++;
      else if (row.credit_type === "bi_reveal") dayMap[day].bi_reveal++;
      else if (row.credit_type === "market_ia") dayMap[day].market_ia++;
    }
  }

  const daily = Object.entries(dayMap).map(([date, counts]) => ({
    date,
    ai_search: counts.ai_search,
    bi_reveal: counts.bi_reveal,
    market_ia: counts.market_ia,
    total: counts.ai_search + counts.bi_reveal + counts.market_ia,
  }));

  res.json({ daily });
});

/**
 * GET /admin/credits/top-users?days=30&limit=20
 * Returns top users by credit consumption in the given period.
 */
router.get("/admin/credits/top-users", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const days  = Math.min(parseInt((req.query.days as string)  || "30", 10), 90);
  const limit = Math.min(parseInt((req.query.limit as string) || "20", 10), 50);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data: logs, error } = await supabaseAdmin
    .from("ai_credit_usage_log")
    .select("user_id, credit_type, created_at")
    .gte("created_at", since);

  if (error) { res.status(500).json({ error: error.message }); return; }

  const userMap: Record<string, { ai_search: number; bi_reveal: number; market_ia: number; last_used: string }> = {};
  for (const row of (logs ?? []) as { user_id: string; credit_type: string; created_at: string }[]) {
    if (!userMap[row.user_id]) userMap[row.user_id] = { ai_search: 0, bi_reveal: 0, market_ia: 0, last_used: row.created_at };
    if (row.credit_type === "ai_search") userMap[row.user_id].ai_search++;
    else if (row.credit_type === "bi_reveal") userMap[row.user_id].bi_reveal++;
    else if (row.credit_type === "market_ia") userMap[row.user_id].market_ia++;
    if (row.created_at > userMap[row.user_id].last_used) userMap[row.user_id].last_used = row.created_at;
  }

  const topUsers = Object.entries(userMap)
    .map(([uid, c]) => ({ uid, ...c, total: c.ai_search + c.bi_reveal + c.market_ia }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);

  if (topUsers.length === 0) { res.json({ users: [] }); return; }

  // Credit logs store the auth user id. Legacy profiles may store that id in
  // profiles.user_id while newer rows use profiles.id as the auth id.
  const pm = await fetchAdminCreditProfiles(topUsers.map((u) => u.uid));

  res.json({
    users: topUsers.map((u) => ({
      user_id:    u.uid,
      full_name:  pm.get(u.uid)?.full_name  ?? null,
      username:   pm.get(u.uid)?.username   ?? null,
      avatar_url: pm.get(u.uid)?.avatar_url ?? null,
      plan:       pm.get(u.uid)?.plan       ?? null,
      ai_search:  u.ai_search,
      bi_reveal:  u.bi_reveal,
      market_ia:  u.market_ia,
      total:      u.total,
      last_used:  u.last_used,
    })),
  });
});

// ─── GET /admin/daily-logins ──────────────────────────────────────────────────
/** Returns today's login count, users active in the last 30 min, and a list
 *  of recent logins (sorted by last_sign_in_at desc). Admin-only. */
router.get("/admin/daily-logins", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  // Fetch all auth users (paginated)
  const allUsers: Array<{ id: string; email?: string; last_sign_in_at: string | null }> = [];
  let page = 1;
  while (true) {
    const { data: authPage, error: authPageErr } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000, page });
    if (authPageErr || !authPage?.users?.length) break;
    allUsers.push(...authPage.users.map((u) => ({ id: u.id, email: u.email, last_sign_in_at: u.last_sign_in_at ?? null })));
    if (authPage.users.length < 1000) break;
    page++;
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const thirtyMinAgo = new Date(now.getTime() - 30 * 60 * 1000).toISOString();

  const todayUsers   = allUsers.filter((u) => u.last_sign_in_at && u.last_sign_in_at >= todayStart);
  const recentUsers  = allUsers.filter((u) => u.last_sign_in_at && u.last_sign_in_at >= thirtyMinAgo);

  // Enrich today's logins with profile names
  const todayIds = todayUsers.map((u) => u.id);
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, avatar_url")
    .in("id", todayIds) as { data: Array<{ id: string; full_name: string | null; avatar_url: string | null }> | null };

  const pm = new Map((profiles ?? []).map((p) => [p.id, p]));

  const recentLogins = todayUsers
    .sort((a, b) => (b.last_sign_in_at ?? "").localeCompare(a.last_sign_in_at ?? ""))
    .slice(0, 50)
    .map((u) => ({
      id: u.id,
      full_name: pm.get(u.id)?.full_name ?? u.email ?? "Usuário",
      avatar_url: pm.get(u.id)?.avatar_url ?? null,
      last_sign_in_at: u.last_sign_in_at,
    }));

  res.json({
    todayCount:   todayUsers.length,
    recentCount:  recentUsers.length,
    recentLogins,
  });
});

// ─── IA de Mercado credit routes ──────────────────────────────────────────────

/** GET /admin/users/:id/ia-credits — IA de Mercado credit balance for a user */
router.get("/admin/users/:id/ia-credits", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  try {
    const userId = String(req.params.id);
    const credits = await getOrCreateIaCredits(userId);
    res.json(credits);
  } catch (error) {
    req.log.error({ err: error, userId: req.params.id }, "Failed to load IA de Mercado credits");
    res.status(500).json({ error: error instanceof Error ? error.message : "Falha ao carregar créditos da IA de Mercado" });
  }
});

/** POST /admin/users/:id/ia-credits — Manually adjust IA credits for a user. Body: { amount: number } */
router.post("/admin/users/:id/ia-credits", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const body = parseBody(AmountBody, req.body, res);
  if (!body) return;
  const { amount } = body;
  const targetId = req.params.id as string;
  const { data, error } = await supabaseAdmin.rpc("admin_adjust_shared_ai_credits" as any, {
    p_user_id: targetId,
    p_amount: amount,
  });
  if (error) { res.status(500).json({ error: error.message }); return; }
  const { credits_remaining, credits_total } = data as { credits_remaining: number; credits_total: number };

  if (amount > 0) {
    void sendPushToUser({
      userId: targetId,
      title: "🧠 Créditos IA de Mercado adicionados!",
      body: `+${amount} crédito${amount === 1 ? "" : "s"} IA adicionado${amount === 1 ? "" : "s"}. Total disponível: ${credits_remaining}.`,
      data: { type: "credits_granted", deepLink: "/(tabs)/market-ai" },
    }).catch((err) => logger.error({ err, userId: targetId }, "admin: failed to enqueue credit push"));
  }

  res.json({ ok: true, credits_remaining, credits_total });
});

/** GET /admin/ia-credits/users — All users with IA credit balances + profile info */
router.get("/admin/ia-credits/users", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { data: rows, error } = await supabaseAdmin
    .from("ai_search_credits" as any)
    .select("user_id, credits_remaining, credits_total, updated_at")
    .order("updated_at", { ascending: false }) as { data: any[] | null; error: any };

  if (error) {
    // Table not deployed yet → explicit signal (not an empty list)
    if (error.code === "42P01" || /does not exist/i.test(error.message ?? "")) {
      res.json({ users: [], schema_missing: true });
      return;
    }
    res.status(500).json({ error: error.message });
    return;
  }
  const list = rows ?? [];
  if (list.length === 0) { res.json({ users: [] }); return; }

  // The shared AI wallet references auth.users. Resolve both profile
  // identity conventions in bounded batches so large user lists do not exceed
  // PostgREST URL limits.
  const pm = await fetchAdminCreditProfiles(list.map((r) => r.user_id));

  res.json({
    users: list.map((r) => {
      const p = pm.get(r.user_id);
      return {
        user_id:           r.user_id,
        full_name:         p?.full_name ?? null,
        username:          p?.username ?? null,
        avatar_url:        p?.avatar_url ?? null,
        plan:              p?.plan ?? null,
        credits_remaining: r.credits_remaining ?? 0,
        credits_total:     r.credits_total ?? 0,
        updated_at:        r.updated_at ?? null,
      };
    }),
  });
});

/** GET /admin/ia-credits/overview — Aggregate stats for IA de Mercado credits */
router.get("/admin/ia-credits/overview", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const [creditsRes, packagesRes] = await Promise.all([
    supabaseAdmin.from("ai_search_credits" as any).select("credits_remaining, credits_total"),
    supabaseAdmin.from("credit_packages").select("*").order("sort_order"),
  ]);

  const rows = (creditsRes.data ?? []) as any[];
  const total_users    = rows.length;
  const zero_credits   = rows.filter(r => r.credits_remaining === 0).length;
  const low_credits    = rows.filter(r => r.credits_remaining > 0 && r.credits_remaining <= 5).length;
  const medium_credits = rows.filter(r => r.credits_remaining > 5 && r.credits_remaining <= 20).length;
  const high_credits   = rows.filter(r => r.credits_remaining > 20).length;
  const total_remaining = rows.reduce((s, r) => s + (r.credits_remaining ?? 0), 0);

  // Normalize credit_packages rows to the shape the admin UI expects
  const packages = ((packagesRes.data ?? []) as any[]).map((p) => ({
    id:              p.id,
    code:            p.id,
    label:           p.label,
    credits:         p.ia_credits ?? 0,
    price_brl:       p.price_brl,
    stripe_price_id: p.stripe_price_id ?? null,
    sort_order:      p.sort_order ?? 0,
    active:          p.active ?? false,
  }));

  res.json({
    total_users,
    total_remaining,
    distribution: { zero: zero_credits, low: low_credits, medium: medium_credits, high: high_credits },
    packages,
  });
});

/** POST /admin/ia-credits/packages — Create a new IA credit package */
router.post("/admin/ia-credits/packages", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const { code, label, credits, price_brl, sort_order, stripe_price_id } = req.body as any;
  if (!code || !label || !credits || !price_brl) {
    res.status(400).json({ error: "Campos obrigatórios: code, label, credits, price_brl" });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from("credit_packages")
    .insert({
      id: code,
      label,
      ia_credits: credits,
      ai_credits: 0,
      revelation_credits: 0,
      price_brl,
      sort_order: sort_order ?? 99,
      active: true,
      ...(stripe_price_id ? { stripe_price_id } : {}),
    } as any)
    .select()
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.status(201).json(data);
});

/** PATCH /admin/ia-credits/packages/:id — Update an IA credit package */
router.patch("/admin/ia-credits/packages/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  const allowed = ["label", "credits", "price_brl", "sort_order", "active", "stripe_price_id"];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      // Front-end field "credits" maps to credit_packages.ia_credits
      updates[key === "credits" ? "ia_credits" : key] = req.body[key];
    }
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "Nenhum campo válido para atualizar." });
    return;
  }

  const { data, error } = await supabaseAdmin
    .from("credit_packages")
    .update(updates as any)
    .eq("id", req.params.id)
    .select()
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data);
});

// ─── Brevo contact sync ───────────────────────────────────────────────────────
router.post("/admin/brevo-sync", async (req: Request, res: Response) => {
  const adminId = await requireAdmin(req, res);
  if (!adminId) return;

  try {
    const job = await enqueueArtifact({
      type: ARTIFACT_JOB_TYPES.brevoSync,
      payload: { requestedBy: adminId, source: "admin" },
      idempotencyKey: `manual:${ARTIFACT_JOB_TYPES.brevoSync}:${adminId}:${Date.now()}`,
    });
    res.status(202).json({ ok: true, queued: true, jobId: job.id });
  } catch (e: any) {
    res.status(503).json({ error: "Falha ao agendar sincronização", detail: e?.message });
  }
});

export default router;
