import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { logger } from "../lib/logger.js";
import { getBrevoClient, BREVO_SENDER } from "../lib/brevo.js";
import { buildPasswordResetHtml } from "../lib/emailTemplates.js";
import { localizeEmailSubject } from "../lib/emailLocalization.js";

const router: IRouter = Router();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEFAULT_RECOVERY_REDIRECT = "ibhub://reset-password";
const ALLOWED_WEB_RECOVERY_HOSTS = new Set([
  "ibhub.com.br",
  "www.ibhub.com.br",
  "localhost",
  "127.0.0.1",
]);

/**
 * Only allow recovery links to return to ibhub. The endpoint is public, so
 * accepting an arbitrary redirectTo would turn the email sender into an open
 * redirector.
 */
export function sanitizeRecoveryRedirect(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return DEFAULT_RECOVERY_REDIRECT;

  const candidate = value.trim();
  if (candidate === DEFAULT_RECOVERY_REDIRECT) return candidate;

  try {
    const url = new URL(candidate);
    const isAllowedWebHost =
      (url.protocol === "https:" && ALLOWED_WEB_RECOVERY_HOSTS.has(url.hostname)) ||
      (url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"));
    const isAllowedDeepLink =
      url.protocol === "ibhub:" && url.hostname === "" && url.pathname === "/reset-password";

    if ((isAllowedWebHost || isAllowedDeepLink) && url.pathname.endsWith("/auth/callback")) {
      return url.toString();
    }
  } catch {
    // Invalid or unsupported destinations use the safe mobile default below.
  }

  return DEFAULT_RECOVERY_REDIRECT;
}

/**
 * POST /auth/reset-password
 *
 * Public endpoint (no auth token required — the user is logged out).
 * Generates a Supabase recovery link via the admin SDK and sends it through
 * Brevo instead of relying on Supabase's built-in email service, which has
 * a hard rate limit of 2-3 emails/hour across the entire project and causes
 * password-reset emails to silently disappear under normal usage.
 *
 * Body: { email: string }
 *
 * Always responds 200 { success: true } — we never reveal whether the email
 * address exists in the system (prevents user enumeration).
 */
router.post("/auth/reset-password", async (req: Request, res: Response): Promise<void> => {
  const { email, redirectTo } = req.body as { email?: string; redirectTo?: string };
  if (!email || typeof email !== "string" || !email.includes("@")) {
    res.status(400).json({ error: "E-mail inválido." });
    return;
  }

  try {
    const safeRedirectTo = sanitizeRecoveryRedirect(redirectTo);
    // Generate the recovery link. The redirectTo must match a scheme the
    // app can intercept: ibhub://reset-password or the web auth callback.
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: email.trim().toLowerCase(),
      options: { redirectTo: safeRedirectTo },
    });

    if (error || !data?.properties?.action_link) {
      // Email not found or other Supabase error — log internally but return
      // a generic 200 to avoid user enumeration.
      logger.info({ email, supabaseError: error?.message }, "auth/reset-password: no recovery link generated (user not found or Supabase error)");
      res.json({ success: true });
      return;
    }

    const resetUrl = data.properties.action_link;
    // Language is read only after a valid recovery link exists; failures retain
    // the same generic response and timing/behavior as the anti-enumeration path.
    const recoveryUserId = data.user?.id;
    const { data: recoveryProfile } = recoveryUserId
      ? await supabaseAdmin.from("profiles").select("lang").eq("id", recoveryUserId).maybeSingle()
      : { data: null };

    const brevo = getBrevoClient();
    if (!brevo) {
      logger.warn({ email }, "auth/reset-password: Brevo not configured, falling back to Supabase email");
      // Preserve delivery while the branded sender is being configured. This
      // intentionally uses Supabase's template as a temporary fallback.
      await supabaseAdmin.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: safeRedirectTo,
      });
      res.json({ success: true });
      return;
    }

    await brevo.transactionalEmails.sendTransacEmail({
      sender: BREVO_SENDER,
      to: [{ email: email.trim().toLowerCase() }],
       subject: localizeEmailSubject("reset", recoveryProfile?.lang),
       htmlContent: buildPasswordResetHtml({ resetUrl, lang: recoveryProfile?.lang }),
    });

    logger.info({ email }, "auth/reset-password: recovery email sent via Brevo");
    res.json({ success: true });
  } catch (err) {
    logger.error({ email, err }, "auth/reset-password: unexpected error");
    // Still return 200 to avoid revealing internal errors to anonymous callers.
    res.json({ success: true });
  }
});

export default router;
