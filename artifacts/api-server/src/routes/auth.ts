import { Router, type IRouter, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { logger } from "../lib/logger.js";
import { getBrevoClient, BREVO_SENDER } from "../lib/brevo.js";
import { buildPasswordResetHtml } from "../lib/emailTemplates.js";

const router: IRouter = Router();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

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
  const { email } = req.body as { email?: string };
  if (!email || typeof email !== "string" || !email.includes("@")) {
    res.status(400).json({ error: "E-mail inválido." });
    return;
  }

  try {
    // Generate the recovery link. The redirectTo must match a scheme the
    // app can intercept: ibhub://reset-password (defined in app.json scheme).
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: email.trim().toLowerCase(),
      options: { redirectTo: "ibhub://reset-password" },
    });

    if (error || !data?.properties?.action_link) {
      // Email not found or other Supabase error — log internally but return
      // a generic 200 to avoid user enumeration.
      logger.info({ email, supabaseError: error?.message }, "auth/reset-password: no recovery link generated (user not found or Supabase error)");
      res.json({ success: true });
      return;
    }

    const resetUrl = data.properties.action_link;

    const brevo = getBrevoClient();
    if (!brevo) {
      logger.warn({ email }, "auth/reset-password: Brevo not configured, falling back to Supabase email");
      // Fallback: let Supabase send the email (may hit rate limits)
      await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email: email.trim().toLowerCase(),
      });
      res.json({ success: true });
      return;
    }

    await brevo.transactionalEmails.sendTransacEmail({
      sender: BREVO_SENDER,
      to: [{ email: email.trim().toLowerCase() }],
      subject: "Redefinição de senha — ibhub",
      htmlContent: buildPasswordResetHtml({ resetUrl }),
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
