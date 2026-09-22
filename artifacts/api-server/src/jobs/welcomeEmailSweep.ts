import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { logger } from "../lib/logger.js";
import { buildWelcomeEmailHtml } from "../lib/emailTemplates.js";
import { localizeEmailSubject } from "../lib/emailLocalization.js";

function getSupabaseAdmin() {
  return createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  }, "background");
}

interface WelcomePendingRow {
  id: string;
  email: string;
  full_name: string | null;
  username: string | null;
  plan: string | null;
  created_at: string | null;
  lang?: string | null;
}

/**
 * Sends a one-time branded welcome email (via Brevo) to every user whose
 * account has just been confirmed, without touching Supabase Auth's own
 * confirmation email. Runs as a periodic cron sweep so it works identically
 * regardless of which client (mobile or web) the user confirmed from.
 *
 * Exactly-once delivery: claim the row atomically (`welcome_email_sent_at`
 * set only if still NULL) before sending; if the send fails, the claim is
 * reverted so the next sweep retries.
 */
export async function welcomeEmailSweepJob(): Promise<void> {
  const supabaseAdmin = getSupabaseAdmin();

  const { data: pending, error } = await supabaseAdmin.rpc("get_welcome_pending", { p_limit: 100 });

  if (error) {
    logger.error({ err: error }, "welcomeEmailSweepJob: failed to fetch pending users");
    throw error;
  }

  const rows = (pending ?? []) as WelcomePendingRow[];
  if (rows.length === 0) return;

  logger.info({ count: rows.length }, "welcomeEmailSweepJob: sending welcome emails");

  let sent = 0;
  let failed = 0;
  const enqueueErrors: unknown[] = [];

  for (const row of rows) {
    if (!row.email) continue;

    const { data: claimed, error: claimErr } = await supabaseAdmin.rpc("claim_welcome_email", {
      p_profile_id: row.id,
      p_email_payload: {
        kind: "welcome",
        email: row.email,
        name: row.full_name ?? row.username ?? "membro da ibhub",
         subject: localizeEmailSubject("welcome", row.lang),
         html: buildWelcomeEmailHtml({ name: row.full_name ?? row.username ?? "membro da ibhub", lang: row.lang }),
        contact: {
          email: row.email,
          fullName: row.full_name,
          username: row.username,
          plan: row.plan,
          signupDate: row.created_at,
        },
        contactProfileId: row.id,
      },
      p_idempotency_key: `welcome:${row.id}`,
    });

    if (claimErr) {
      failed++;
      enqueueErrors.push(claimErr);
      logger.error({ userId: row.id, err: claimErr }, "welcomeEmailSweepJob: failed to claim/enqueue welcome email");
      continue;
    }
    if (claimed) {
      sent++;
    }
  }

  logger.info({ sent, failed }, "welcomeEmailSweepJob: done");
  if (failed > 0) {
    throw new AggregateError(enqueueErrors, `welcomeEmailSweepJob: failed to enqueue ${failed} recipient email(s)`);
  }
}
