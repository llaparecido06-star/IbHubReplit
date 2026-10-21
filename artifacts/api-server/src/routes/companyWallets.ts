import { Router, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { resolveUserIdOptional } from "../lib/planCheck.js";
import { getIndividualGuestStatus, refreshGuestWalletIfPresent } from "../lib/individualGuest.js";
import { readCorporateAccess, selectedCorporateAccess } from "../lib/corporateAccess.js";

const router = Router();
const db = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export class CompanyWalletUnavailableError extends Error {
  constructor() {
    super("Não foi possível validar a carteira empresarial. Tente novamente ou escolha a carteira pessoal.");
    this.name = "CompanyWalletUnavailableError";
  }
}

/** Resolve the wallet owner at request time. Never trust a client supplied owner id. */
export async function resolveCompanyWalletOwner(req: Request, actorId: string): Promise<string> {
  const companyId = req.header("X-Company-Wallet-Id")?.trim();
  if (!companyId) return actorId;
  if (await selectedCorporateAccess(req, actorId)) return actorId;
  await refreshGuestWalletIfPresent(actorId, companyId);
  const { data, error } = await db.rpc("resolve_company_ai_wallet" as any, {
    p_actor_id: actorId,
    p_company_id: companyId,
  });
  if (error || !data || typeof data !== "string") throw new CompanyWalletUnavailableError();
  return data;
}

router.get("/company-wallets/options", async (req: Request, res: Response) => {
  const userId = await resolveUserIdOptional(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const { data: personal, error: personalError } = await db
    .from("ai_search_credits").select("credits_remaining,credits_total").eq("user_id", userId).maybeSingle();
  if (personalError) { res.status(500).json({ error: `Unable to load wallet: ${personalError.message}` }); return; }
  const { data: wallets, error } = await db.rpc("list_company_ai_wallets" as any, { p_actor_id: userId });
  if (error) { res.status(500).json({ error: `Unable to load company wallets: ${error.message}` }); return; }
  const guestStatus = await getIndividualGuestStatus(userId);
  const corporate = await readCorporateAccess(userId);
  const corporateWallets = corporate ? [{
    company_id: corporate.contract_id, company_name: corporate.company_name, owner_id: userId,
    credits_remaining: corporate.ai.credits_remaining, credits_total: corporate.ai.credits_total,
    enabled: true, is_owner: false, can_spend: true, kind: "corporate",
  }] : [];
  let guestWallets: unknown[] = [];
  if (guestStatus.shared) {
    const { data: owner, error: ownerError } = await db.rpc("resolve_individual_guest_wallet" as any, {
      p_actor_id: userId, p_agreement_id: guestStatus.shared.id,
    });
    if (ownerError || typeof owner !== "string") { res.status(503).json({ code: "GUEST_UNAVAILABLE" }); return; }
    const balance = await db.from("ai_ia_credits").select("credits_remaining,credits_total").eq("user_id", owner).maybeSingle();
    if (balance.error) { res.status(503).json({ code: "GUEST_UNAVAILABLE" }); return; }
    guestWallets = [{ company_id: guestStatus.shared.id, company_name: "Plano compartilhado", owner_id: owner,
      credits_remaining: Number(balance.data?.credits_remaining ?? 0), credits_total: Number(balance.data?.credits_total ?? 0),
      enabled: true, is_owner: false, can_spend: true, kind: "individual_guest" }];
  }
  res.json({
    wallets: [...(wallets ?? []).map((w: any) => ({
      company_id: w.company_id, company_name: w.company_name, owner_id: w.owner_id,
      credits_remaining: Number(w.credits_remaining ?? 0), credits_total: Number(w.credits_total ?? 0),
      enabled: Boolean(w.enabled), is_owner: Boolean(w.is_owner), can_spend: Boolean(w.can_spend),
    })), ...guestWallets, ...corporateWallets],
    personal: { credits_remaining: Number(personal?.credits_remaining ?? 0), credits_total: Number(personal?.credits_total ?? 0) },
  });
});

router.put("/company-wallets/:companyId/sharing", async (req: Request, res: Response) => {
  const userId = await resolveUserIdOptional(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (typeof req.body?.enabled !== "boolean") { res.status(400).json({ error: "enabled must be boolean" }); return; }
  const { data, error } = await db.rpc("set_company_ai_wallet_sharing" as any, {
    p_actor_id: userId, p_company_id: req.params.companyId, p_enabled: req.body.enabled,
  });
  if (error) {
    const status = /owner|subscription|already sharing|not found/i.test(error.message) ? 403 : 500;
    res.status(status).json({ error: error.message }); return;
  }
  res.json({ company_id: req.params.companyId, enabled: Boolean(data) });
});

export default router;