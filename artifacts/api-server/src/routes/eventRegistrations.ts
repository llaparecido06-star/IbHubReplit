import { Router } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { logger } from "../lib/logger.js";
import { config } from "../lib/config.js";
import { escapeHtml } from "../lib/emailTemplates.js";

const router = Router();

const supabase = createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const EVENT_SLUG = "ibhub-lancamento-outubro-2026";
const WEBINAR_URL = "https://us06web.zoom.us/j/86123624156";

const registrationSchema = z.object({
  name: z.string().min(2).max(200).transform((s) => s.trim()),
  email: z.string().email().max(320).transform((s) => s.toLowerCase().trim()),
  whatsapp: z.string().min(8).max(30).transform((s) => s.trim()),
  company: z.string().max(200).transform((s) => s.trim()).optional().nullable(),
  referralCode: z.string().regex(/^[a-z0-9][a-z0-9-]{2,63}$/).optional().nullable(),
});

const referralVisitSchema = z.object({
  code: z.string().regex(/^[a-z0-9][a-z0-9-]{2,63}$/),
  sessionId: z.string().min(16).max(100),
});

router.post("/event-referrals/visit", async (req, res) => {
  const parsed = referralVisitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "INVALID_REFERRAL_VISIT" });
    return;
  }

  try {
    const { data: link, error: linkError } = await supabase
      .from("event_referral_links")
      .select("id")
      .eq("event_slug", EVENT_SLUG)
      .ilike("code", parsed.data.code)
      .eq("active", true)
      .maybeSingle();
    if (linkError) throw linkError;
    if (!link) {
      res.status(202).json({ accepted: true, valid: false });
      return;
    }

    const { error } = await supabase
      .from("event_referral_visits")
      .upsert(
        { referral_link_id: link.id, session_id: parsed.data.sessionId },
        { onConflict: "referral_link_id,session_id", ignoreDuplicates: true },
      );
    if (error) throw error;
    res.status(202).json({ accepted: true, valid: true });
  } catch (err) {
    req.log.warn({ err }, "event referral visit could not be recorded");
    res.status(202).json({ accepted: false });
  }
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

    const { name, email, whatsapp, company, referralCode } = parsed.data;

    const { data, error: dbError } = await supabase.rpc("create_event_registration_with_email_v2", {
      p_name: name,
      p_email: email,
      p_whatsapp: whatsapp,
      p_company: company || null,
      p_event_slug: EVENT_SLUG,
      p_email_payload: {
        kind: "eventRegistration",
        registrationId: "",
        email,
        name,
        subject: "Inscrição confirmada, seu link de acesso ao webinar do IBHub",
        html: buildConfirmationEmail(name),
        contact: { email, fullName: name },
      },
      p_referral_code: referralCode || null,
    });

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

    res.status(201).json({ success: true, id: data.id });
  } catch (err) {
    logger.error({ err }, "Unhandled error in event registration");
    res.status(500).json({ error: "INTERNAL_ERROR" });
  }
});

export function buildConfirmationEmail(rawName: string): string {
  const name = escapeHtml(rawName);
  const eventUrl = "https://www.ibhub.com.br/ofuturodomercado";
  // Keep a versioned filename: email clients such as Gmail cache remote images
  // aggressively and may continue serving an older asset at the same URL.
  const heroUrl = `${eventUrl}/confirmation-email-hero-v2.png`;
  const ibhubLogoUrl = `${eventUrl}/ibhub-logo-white-transparent.png`;
  const calendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=Lan%C3%A7amento%20oficial%20do%20IBHub&dates=20261028%2F20261029&details=O%20futuro%20do%20mercado%20de%20vinhos.%20Evento%20online%20e%20gratuito.%20Acesse%3A%20${encodeURIComponent(WEBINAR_URL)}&location=${encodeURIComponent(WEBINAR_URL)}`;
  return `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Inscrição confirmada — IBHub</title>
</head>
<body style="margin:0;padding:0;background:#080a0b;font-family:Arial,'Helvetica Neue',sans-serif;color:#ffffff;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Inscrição confirmada! Seu link do Zoom para participar do webinar está neste e-mail.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#080a0b;">
    <tr>
      <td align="center" style="padding:14px 12px 36px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;">
          <tr>
            <td style="padding:0 8px 12px;color:#9b9b9b;font-size:11px;line-height:16px;">
              Sua inscrição foi confirmada!
            </td>
            <td align="right" style="padding:0 8px 12px;color:#9b9b9b;font-size:11px;line-height:16px;">
              Caso não visualize este e-mail, <a href="${eventUrl}/confirmacao" style="color:#d7d7d7;text-decoration:underline;">clique aqui</a>.
            </td>
          </tr>
          <tr>
            <td colspan="2" style="padding:0;">
              <img src="${heroUrl}" width="600" alt="Sua vaga está garantida — O futuro do mercado de vinhos" style="display:block;width:100%;max-width:600px;height:auto;border:0;">
            </td>
          </tr>
          <tr>
            <td colspan="2" style="padding:28px 38px 0;">
              <p style="margin:0 0 18px;color:#ffffff;font-size:17px;line-height:26px;">
                Olá, <strong>${name}</strong>,
              </p>
              <p style="margin:0 0 14px;color:#f2f2f2;font-size:16px;line-height:24px;">
                Sua inscrição para o lançamento oficial do <strong>IBHub</strong> foi confirmada com sucesso!
              </p>
              <p style="margin:0 0 22px;color:#d5d5d5;font-size:16px;line-height:24px;">
                No dia <strong style="color:#ffffff;">28 de outubro</strong>, você vai conhecer um novo ecossistema criado para conectar pessoas, empresas, dados, inteligência e oportunidades do mercado de vinhos.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border:1px solid #55472d;border-radius:10px;background:#101113;">
                <tr>
                  <td width="33.33%" align="center" style="padding:22px 8px;border-right:1px solid #40392b;">
                    <div style="color:#D1A859;font-size:25px;line-height:28px;">▣</div>
                    <div style="margin-top:9px;color:#ffffff;font-size:12px;font-weight:700;line-height:17px;">28 DE OUTUBRO<br>DE 2026</div>
                  </td>
                  <td width="33.33%" align="center" style="padding:22px 8px;border-right:1px solid #40392b;">
                    <div style="color:#D1A859;font-size:28px;line-height:28px;">▭</div>
                    <div style="margin-top:9px;color:#ffffff;font-size:12px;font-weight:700;line-height:17px;">100% ONLINE</div>
                  </td>
                  <td width="33.33%" align="center" style="padding:22px 8px;">
                    <div style="color:#D1A859;font-size:27px;line-height:28px;">◎</div>
                    <div style="margin-top:9px;color:#ffffff;font-size:12px;font-weight:700;line-height:17px;">GRATUITO</div>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:16px 0 18px;">
                <tr>
                  <td align="center">
                    <a href="${WEBINAR_URL}" target="_blank" rel="noopener noreferrer" style="display:block;border-radius:9px;background:#D1A859;color:#111111;font-size:16px;font-weight:800;line-height:20px;padding:17px 18px;text-align:center;text-decoration:none;">
                      ACESSAR O WEBINAR NO ZOOM
                    </a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding-top:12px;">
                    <a href="${calendarUrl}" target="_blank" style="display:block;border-radius:9px;background:#D1A859;color:#111111;font-size:16px;font-weight:800;line-height:20px;padding:17px 18px;text-align:center;text-decoration:none;">
                      ＋&nbsp;&nbsp; ADICIONAR À MINHA AGENDA &nbsp;›
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;color:#b8b8b8;font-size:13px;line-height:20px;">
                Seu acesso ao webinar já está disponível no botão acima.<br>
                Se preferir, copie e cole este link no navegador:<br>
                <a href="${WEBINAR_URL}" style="color:#D1A859;text-decoration:underline;word-break:break-all;">${WEBINAR_URL}</a>
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:24px 0 0;border-top:1px solid #2c2d2f;">
                <tr>
                  <td width="60" style="padding:20px 0 0;">
                    <div style="width:48px;height:48px;border-radius:8px;background:#151617;color:#D1A859;font-size:25px;line-height:48px;text-align:center;">✉</div>
                  </td>
                  <td style="padding:20px 0 0 12px;color:#d0d0d0;font-size:13px;line-height:19px;">
                    Para garantir que nossas mensagens cheguem até você,<br>
                    adicione <a href="mailto:contato@ibhub.com.br" style="color:#ffffff;font-weight:700;text-decoration:none;">contato@ibhub.com.br</a> aos seus contatos.
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:22px 0 0;">
                <tr>
                  <td style="width:20%;border-top:1px solid #8c7139;"></td>
                  <td align="center" style="padding:0 12px;color:#D1A859;font-size:11px;line-height:16px;letter-spacing:2px;white-space:nowrap;">DADOS REAIS. PESSOAS REAIS. OPORTUNIDADES REAIS.</td>
                  <td style="width:20%;border-top:1px solid #8c7139;"></td>
                </tr>
              </table>

              <p style="margin:22px 0 0;text-align:center;color:#f0f0f0;font-size:16px;line-height:32px;">
                Nos vemos no lançamento do
                <img src="${ibhubLogoUrl}" width="64" height="32" alt="IBHub" style="display:inline-block;width:64px;height:32px;margin:0 0 -10px 5px;border:0;vertical-align:middle;">.
              </p>
              <p style="margin:24px 0 3px;color:#ffffff;font-size:13px;font-weight:700;">Equipe IBHub</p>
              <p style="margin:0;color:#a7a7a7;font-size:12px;line-height:18px;">Juntos por um mercado de vinhos mais inteligente e conectado.</p>

              <div style="height:1px;background:#2c2d2f;margin:24px 0 18px;"></div>
              <p style="margin:0;text-align:center;color:#7f7f7f;font-size:11px;line-height:18px;">
                © 2026 IBHub. Todos os direitos reservados.<br>
                <a href="https://www.ibhub.com.br/politica-de-privacidade" style="color:#8f8f8f;text-decoration:underline;">Política de Privacidade</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export default router;
