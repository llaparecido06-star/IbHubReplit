import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { logger } from "../lib/logger.js";
import { buildWeeklyDigestHtml, type DigestOpportunity, type DigestPost } from "../lib/emailTemplates.js";
import { buildUnsubscribeUrl } from "../lib/emailUnsubscribe.js";
import { enqueueTransactionalEmail } from "../lib/emailQueue.js";

function getSupabaseAdmin() {
  return createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  }, "background");
}

interface DigestRecipientRow {
  id: string;
  email: string;
  full_name: string | null;
  username: string | null;
  plan: string | null;
  created_at: string | null;
  brevo_contact_synced_at: string | null;
}

const SEND_CHUNK = 10;

/**
 * Weekly digest: personal activity summary + platform highlights +
 * opportunities. Sent to every user with notif_email = true (opt-out model),
 * with an unsubscribe link in every email.
 */
export async function weeklyDigestJob(scheduleWindow?: string): Promise<void> {
  const supabaseAdmin = getSupabaseAdmin();
  const requestedWindow = scheduleWindow ? new Date(scheduleWindow) : new Date();
  if (Number.isNaN(requestedWindow.getTime())) throw new Error(`Invalid weekly digest schedule window: ${scheduleWindow}`);
  const weekStart = new Date(Date.UTC(
    requestedWindow.getUTCFullYear(),
    requestedWindow.getUTCMonth(),
    requestedWindow.getUTCDate() - ((requestedWindow.getUTCDay() + 6) % 7),
  ));
  const since = new Date(weekStart.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = new Date().toISOString();

  const { data: recipients, error: recipientsErr } = await supabaseAdmin.rpc("get_digest_recipients");
  if (recipientsErr) {
    logger.error({ err: recipientsErr }, "weeklyDigestJob: failed to fetch recipients");
    throw recipientsErr;
  }

  const rows = (recipients ?? []) as DigestRecipientRow[];
  if (rows.length === 0) {
    logger.info("weeklyDigestJob: no opted-in recipients");
    return;
  }

  // ── Platform-wide sections (computed once, reused for every recipient) ──
  const [trendingRes, newMembersRes, jobsRes, eventsRes] = await Promise.all([
    supabaseAdmin
      .from("posts")
      .select("content, likes_count, comments_count")
      .gte("created_at", since)
      .order("likes_count", { ascending: false })
      .limit(3),
    supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", since),
    supabaseAdmin
      .from("opportunities")
      .select("title, company, location")
      .eq("is_active", true)
      .eq("type", "vaga")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5),
    supabaseAdmin
      .from("events")
      .select("title, start_date, location")
      .eq("is_active", true)
      .eq("visibility", "publico")
      .gte("start_date", nowIso)
      .order("start_date", { ascending: true })
      .limit(5),
  ]);
  const sourceErrors = [trendingRes.error, newMembersRes.error, jobsRes.error, eventsRes.error].filter(Boolean);
  if (sourceErrors.length) throw new AggregateError(sourceErrors, "weeklyDigestJob: failed to load digest data");

  const trendingPosts: DigestPost[] = (trendingRes.data ?? []).map((p) => ({
    content: p.content ?? "",
    likesCount: p.likes_count ?? 0,
    commentsCount: p.comments_count ?? 0,
  }));
  const newMembersCount = newMembersRes.count ?? 0;
  const jobs: DigestOpportunity[] = (jobsRes.data ?? []).map((j) => ({
    title: j.title ?? "Vaga",
    detail: [j.company, j.location].filter(Boolean).join(" · ") || "Detalhes na plataforma",
  }));
  const events: DigestOpportunity[] = (eventsRes.data ?? []).map((e) => ({
    title: e.title ?? "Evento",
    detail: [
      e.start_date ? new Date(e.start_date).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" }) : null,
      e.location,
    ]
      .filter(Boolean)
      .join(" · ") || "Detalhes na plataforma",
  }));

  // ── Per-user aggregates (bulk-fetched, no N+1) ──
  const [connectionsRes, likesRes, commentsRes] = await Promise.all([
    supabaseAdmin.from("connections").select("requester_id, receiver_id").eq("status", "accepted").gte("created_at", since),
    supabaseAdmin.from("likes").select("post_id, created_at").gte("created_at", since),
    supabaseAdmin.from("comments").select("post_id, created_at").gte("created_at", since),
  ]);
  const aggregateErrors = [connectionsRes.error, likesRes.error, commentsRes.error].filter(Boolean);
  if (aggregateErrors.length) throw new AggregateError(aggregateErrors, "weeklyDigestJob: failed to load user activity");

  const connectionsCountByUser = new Map<string, number>();
  for (const c of connectionsRes.data ?? []) {
    connectionsCountByUser.set(c.requester_id, (connectionsCountByUser.get(c.requester_id) ?? 0) + 1);
    connectionsCountByUser.set(c.receiver_id, (connectionsCountByUser.get(c.receiver_id) ?? 0) + 1);
  }

  const likePostIds = Array.from(new Set((likesRes.data ?? []).map((l) => l.post_id).filter(Boolean)));
  const commentPostIds = Array.from(new Set((commentsRes.data ?? []).map((c) => c.post_id).filter(Boolean)));
  const allPostIds = Array.from(new Set([...likePostIds, ...commentPostIds]));

  const postOwnerById = new Map<string, string>();
  if (allPostIds.length > 0) {
    const { data: postsData, error: postsErr } = await supabaseAdmin.from("posts").select("id, user_id").in("id", allPostIds);
    if (postsErr) throw postsErr;
    for (const p of postsData ?? []) {
      if (p.id && p.user_id) postOwnerById.set(p.id, p.user_id);
    }
  }

  const likesCountByUser = new Map<string, number>();
  for (const l of likesRes.data ?? []) {
    const owner = l.post_id ? postOwnerById.get(l.post_id) : undefined;
    if (owner) likesCountByUser.set(owner, (likesCountByUser.get(owner) ?? 0) + 1);
  }

  const commentsCountByUser = new Map<string, number>();
  for (const c of commentsRes.data ?? []) {
    const owner = c.post_id ? postOwnerById.get(c.post_id) : undefined;
    if (owner) commentsCountByUser.set(owner, (commentsCountByUser.get(owner) ?? 0) + 1);
  }

  logger.info({ recipients: rows.length }, "weeklyDigestJob: sending weekly digests");

  let sent = 0;
  let failed = 0;
  const enqueueErrors: unknown[] = [];

  for (let i = 0; i < rows.length; i += SEND_CHUNK) {
    const batch = rows.slice(i, i + SEND_CHUNK);
    const results = await Promise.allSettled(
      batch.map(async (row) => {
        if (!row.email) return;

        const html = buildWeeklyDigestHtml({
          name: row.full_name ?? row.username ?? "membro da ibhub",
          stats: {
            newConnections: connectionsCountByUser.get(row.id) ?? 0,
            likesReceived: likesCountByUser.get(row.id) ?? 0,
            commentsReceived: commentsCountByUser.get(row.id) ?? 0,
          },
          newMembersCount,
          trendingPosts,
          jobs,
          events,
          unsubscribeUrl: buildUnsubscribeUrl(row.id),
        });

        await enqueueTransactionalEmail({
          kind: "weeklyDigest",
          email: row.email,
          name: row.full_name ?? row.email,
          subject: "Seu resumo semanal na ibhub",
          html,
          ...(!row.brevo_contact_synced_at ? {
            contact: {
              email: row.email,
              fullName: row.full_name,
              username: row.username,
              plan: row.plan,
              signupDate: row.created_at,
            },
            contactProfileId: row.id,
          } : {}),
        }, `weeklyDigest:${since.slice(0, 10)}:${row.id}`);
      }),
    );

    for (const r of results) {
      if (r.status === "fulfilled") sent++;
      else {
        failed++;
        enqueueErrors.push(r.reason);
        logger.error({ err: r.reason }, "weeklyDigestJob: failed to send digest to a recipient");
      }
    }
  }

  logger.info({ sent, failed }, "weeklyDigestJob: done");
  if (failed > 0) throw new AggregateError(enqueueErrors, `weeklyDigestJob: failed to enqueue ${failed} recipient email(s)`);
}
