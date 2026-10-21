import { Router, type Response } from "express";
import { z } from "zod";
import { RemoveCorporateBeneficiaryBody, RemoveCorporateBeneficiaryResponse, GetCorporateCreditMovementsResponse } from "@workspace/api-zod";
import { createSupabaseClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { FoundationError } from "../lib/corporateFoundation.js";

const router = Router();
const prefix = "/admin/corporate-foundation/contracts";
const uuid = z.string().uuid();
const seat = z.coerce.number().int().min(1).max(1000);
const db = createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }, "write");
function check(error: {code?: string} | null) {
  if (error) throw new FoundationError(({ "22023":400, "22P02":400, P0002:404, "42501":403,
    "23505":409, "40001":409 } as Record<string,number>)[error.code ?? ""] ?? 503);
}
function failed(res: Response, error: unknown) {
  const status = error instanceof FoundationError ? error.status : 503;
  res.status(status).json({ error: status === 409 ? "Contrato ou licença alterado. Atualize antes de continuar."
    : status === 403 ? "Sem autorização para esta ação."
    : status === 404 ? "Contrato não encontrado."
    : status === 400 ? "Solicitação inválida."
    : "Não foi possível confirmar o resultado. Recupere a mesma solicitação, sem alterar a chave ou os dados." });
}
router.post(`${prefix}/:id/beneficiaries/:seat/remove`, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control","no-store");
  try {
    const actor = await resolveUserId(req,res); if (!actor) return;
    if (!await requireAdminPermission(req,res,actor,"admin.crm_companies")
      || !await requireAdminPermission(req,res,actor,"finance.manage")) return;
    const id = uuid.safeParse(req.params.id), number = seat.safeParse(req.params.seat);
    const key = uuid.safeParse(req.header("Idempotency-Key"));
    const body = RemoveCorporateBeneficiaryBody.strict().safeParse(req.body);
    if (!id.success || !number.success || !key.success || !body.success || Object.keys(req.query).length) {
      res.status(400).json({error:"Solicitação inválida."}); return;
    }
    const result = await db.rpc("remove_corporate_beneficiary", {
      p_actor_id:actor,p_request_id:key.data,p_contract_id:id.data,p_expected_version:body.data.expected_version,p_seat:number.data,
    });
    check(result.error);
    const parsed = RemoveCorporateBeneficiaryResponse.safeParse(result.data);
    if (!parsed.success) throw new FoundationError(503);
    res.json(parsed.data);
  } catch(error) { failed(res,error); }
});
router.get(`${prefix}/:id/credit-movements`, async(req,res): Promise<void> => {
  res.setHeader("Cache-Control","no-store");
  try {
    const actor = await resolveUserId(req,res); if (!actor) return;
    if (!await requireAdminPermission(req,res,actor,"admin.crm_companies")
      || !await requireAdminPermission(req,res,actor,"finance.read")) return;
    const id = uuid.safeParse(req.params.id);
    if (!id.success || Object.keys(req.query).length) { res.status(400).json({error:"Solicitação inválida."}); return; }
    const result = await db.from("corporate_credit_movements")
      .select("id,request_id,actor_id,seat_number,credit_kind,delta,balance_before,balance_after,reason,created_at")
      .eq("contract_id",id.data).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(201);
    check(result.error);
    if (!Array.isArray(result.data)) throw new FoundationError(503);
    const parsed = GetCorporateCreditMovementsResponse.safeParse({movements:result.data.slice(0,200),has_more:result.data.length>200});
    if (!parsed.success) throw new FoundationError(503);
    res.json(parsed.data);
  } catch(error) { failed(res,error); }
});
export default router;
