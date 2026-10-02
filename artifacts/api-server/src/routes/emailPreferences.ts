import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { logger } from "../lib/logger.js";
import { verifyUnsubscribeToken } from "../lib/emailUnsubscribe.js";
import { hashCrmUnsubscribeToken, verifyCrmUnsubscribeToken } from "../lib/adminCrmEmail.js";

const router: IRouter = Router();

function getSupabaseAdmin() {
  return createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function htmlPage(title: string, message: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#0c0d0f;font-family:'Inter',Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="max-width:480px;padding:40px 32px;text-align:center;">
    <h1 style="color:#c9a84c;font-size:20px;font-weight:800;margin:0 0 16px;">${title}</h1>
    <p style="color:#9aa0a8;font-size:15px;line-height:1.6;">${message}</p>
    <a href="https://www.ibhub.com.br" style="color:#c9a84c;font-size:14px;">Voltar para a ibhub</a>
  </div>
</body>
</html>`;
}

// Unauthenticated by design: the signed token (not a session) is the proof
// of ownership, so a user can unsubscribe straight from their email client.
router.get("/email/unsubscribe", async (req: Request, res: Response) => {
  const uid = typeof req.query.uid === "string" ? req.query.uid : "";
  const token = typeof req.query.token === "string" ? req.query.token : "";

  if (!verifyUnsubscribeToken(uid, token)) {
    res.status(400).send(htmlPage("Link inválido", "Este link de descadastro é inválido ou expirou."));
    return;
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { error } = await supabaseAdmin.from("profiles").update({ notif_email: false }).eq("id", uid);

  if (error) {
    logger.error({ err: error, uid }, "emailPreferences: failed to unsubscribe user");
    res.status(500).send(htmlPage("Erro", "Não foi possível processar seu pedido agora. Tente novamente mais tarde."));
    return;
  }

  logger.info({ uid }, "emailPreferences: user unsubscribed from weekly digest");
  res.status(200).send(
    htmlPage("Você foi descadastrado", "Você não receberá mais o resumo semanal por e-mail. Você pode reativar a qualquer momento em Minha Conta."),
  );
});

// CRM marketing opt-out is deliberately separate from weekly-digest consent.
// The opaque, one-time-issued token is looked up server-side and the response
// never reveals whether an address or account exists.
router.get("/email/crm-unsubscribe", async (req: Request, res: Response): Promise<void> => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/.test(token) || !verifyCrmUnsubscribeToken(token)) {
    res.status(400).send(htmlPage("Link inválido", "Este link de descadastro é inválido."));
    return;
  }
  const db = getSupabaseAdmin();
  const { data: tokenRow, error: lookupError } = await db.from("admin_crm_email_unsubscribe_tokens")
    .select("email_normalized,user_id")
    .eq("token_hash", hashCrmUnsubscribeToken(token))
    .maybeSingle();
  if (lookupError) {
    logger.error({ err: lookupError }, "CRM email opt-out token lookup failed");
    res.status(503).send(htmlPage("Indisponível", "Não foi possível processar seu pedido agora."));
    return;
  }
  if (tokenRow) {
    const { error } = await db.from("admin_crm_email_optouts").upsert({
      email_normalized: tokenRow.email_normalized,
      user_id: tokenRow.user_id,
      source: "crm",
      opted_out_at: new Date().toISOString(),
    }, { onConflict: "email_normalized" });
    if (error) {
      logger.error({ err: error }, "CRM email opt-out write failed");
      res.status(503).send(htmlPage("Indisponível", "Não foi possível processar seu pedido agora."));
      return;
    }
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(htmlPage("Preferência atualizada", "Seu pedido foi processado. Você não receberá novos e-mails manuais do CRM."));
});

export default router;
