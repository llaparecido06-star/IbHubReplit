import { Router } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { logger } from "../lib/logger.js";
import { config } from "../lib/config.js";
import { getBrevoClient, upsertEventRegistrationContact } from "../lib/brevo.js";
import { escapeHtml } from "../lib/emailTemplates.js";

const router = Router();

const supabase = createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// This landing page has its own event-specific branding, distinct from the
// shared BREVO_SENDER used for ibhub product emails (welcome/digest).
const EVENT_SENDER = { name: "ibhub | IDEAL.BI", email: "contato@ibhub.com.br" };
const EVENT_SLUG = "ibhub-lancamento-outubro-2026";

const registrationSchema = z.object({
  name: z.string().min(2).max(200).transform((s) => s.trim()),
  email: z.string().email().max(320).transform((s) => s.toLowerCase().trim()),
  whatsapp: z.string().min(8).max(30).transform((s) => s.trim()),
  company: z.string().max(200).transform((s) => s.trim()).optional().nullable(),
});

router.post("/event-registrations", async (req, res) => {
  try {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      }));
      res.status(400).json({ error: "VALIDATION_ERROR", issues });
      return;
    }

    const { name, email, whatsapp, company } = parsed.data;

    let { data, error: dbError } = await supabase
      .from("event_registrations")
      .insert({ name, email, whatsapp, company: company || null, event_slug: EVENT_SLUG })
      .select("id")
      .single();

    // Compatibilidade durante o intervalo entre a publicação da API e a
    // aplicação da migração que separa inscrições por evento.
    if (dbError?.code === "PGRST204" && dbError.message?.includes("event_slug")) {
      const legacyInsert = await supabase
        .from("event_registrations")
        .insert({ name, email, whatsapp, company: company || null })
        .select("id")
        .single();
      data = legacyInsert.data;
      dbError = legacyInsert.error;
    }

    if (dbError) {
      if (dbError.code === "23505") {
        res.status(409).json({ error: "ALREADY_REGISTERED", message: "Este e-mail já está inscrito." });
        return;
      }
      logger.error({ dbError }, "Failed to insert event registration");
      res.status(500).json({ error: "DB_ERROR" });
      return;
    }

    if (!data) {
      logger.error("Event registration insert returned no row");
      res.status(500).json({ error: "DB_ERROR" });
      return;
    }

    const brevoSynced = await upsertEventRegistrationContact({ email, fullName: name });
    if (brevoSynced) {
      await supabase
        .from("event_registrations")
        .update({ brevo_synced_at: new Date().toISOString() })
        .eq("id", data.id);
    }

    const brevo = getBrevoClient();
    if (brevo) {
      try {
        await brevo.transactionalEmails.sendTransacEmail({
          sender: EVENT_SENDER,
          to: [{ email, name }],
          subject: "Inscrição confirmada — Lançamento oficial do IBHub",
          htmlContent: buildConfirmationEmail(name),
        });
        await supabase
          .from("event_registrations")
          .update({ confirmation_email_sent_at: new Date().toISOString() })
          .eq("id", data.id);
        logger.info({ email }, "Confirmation email sent via Brevo");
      } catch (emailErr) {
        const e = emailErr as Record<string, unknown>;
        logger.error({
          brevoStatus:  e.statusCode,
          brevoBody:    e.body,
          brevoMessage: e.message ?? String(emailErr),
        }, "Failed to send confirmation email via Brevo");
      }
    }

    res.status(201).json({ success: true, id: data.id });
  } catch (err) {
    logger.error({ err }, "Unhandled error in event registration");
    res.status(500).json({ error: "INTERNAL_ERROR" });
  }
});

function buildConfirmationEmail(rawName: string): string {
  const name = escapeHtml(rawName);
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#0c0d0f;font-family:'Inter',Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:40px 32px;">
    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="color:#c9a84c;font-size:24px;font-weight:800;margin:0 0 8px;text-transform:uppercase;letter-spacing:0.04em;">
        Inscrição Confirmada!
      </h1>
      <div style="width:60px;height:3px;background:#c9a84c;margin:0 auto 24px;border-radius:2px;"></div>
    </div>

    <p style="color:#ffffff;font-size:16px;line-height:1.6;margin:0 0 16px;">
      Olá <strong>${name}</strong>,
    </p>
    <p style="color:#9aa0a8;font-size:15px;line-height:1.7;margin:0 0 16px;">
      Sua inscrição para o <strong style="color:#ffffff;">lançamento oficial do IBHub</strong> foi realizada com sucesso!
    </p>

    <div style="background:#111318;border:1px solid #2a2f3a;border-radius:8px;padding:24px;margin:24px 0;">
      <p style="color:#c9a84c;font-size:13px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 16px;">
        Detalhes do Evento
      </p>
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="color:#5a6270;font-size:13px;padding:4px 0;">Data</td>
          <td style="color:#ffffff;font-size:14px;font-weight:600;padding:4px 0;text-align:right;">01 de outubro de 2026</td>
        </tr>
        <tr>
          <td style="color:#5a6270;font-size:13px;padding:4px 0;">Formato</td>
          <td style="color:#ffffff;font-size:14px;font-weight:600;padding:4px 0;text-align:right;">100% online</td>
        </tr>
        <tr>
          <td style="color:#5a6270;font-size:13px;padding:4px 0;">Inscrição</td>
          <td style="color:#ffffff;font-size:14px;font-weight:600;padding:4px 0;text-align:right;">Gratuita</td>
        </tr>
      </table>
    </div>

    <p style="color:#9aa0a8;font-size:14px;line-height:1.7;margin:0 0 8px;">
      Os detalhes de acesso ao evento serão enviados para este e-mail.
    </p>
    <p style="color:#9aa0a8;font-size:14px;line-height:1.7;margin:0 0 24px;">
      Fique atento à sua caixa de entrada e, se necessário, verifique também a pasta de spam.
    </p>

    <div style="border-top:1px solid #2a2f3a;padding-top:24px;text-align:center;">
      <p style="color:#5a6270;font-size:12px;margin:0;">
        ibhub | IDEAL.BI — Inteligência Estratégica para o Mercado de Vinhos
      </p>
      <p style="color:#5a6270;font-size:12px;margin:4px 0 0;">
        contato@ibhub.com.br
      </p>
    </div>
  </div>
</body>
</html>`;
}

export default router;
