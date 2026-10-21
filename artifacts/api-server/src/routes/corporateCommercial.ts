import { Router, type Response } from "express";
import { z } from "zod";
import {
  PreviewCorporateCommercialBody, PreviewCorporateCommercialResponse,
  ConfirmCorporateCommercialBody, ConfirmCorporateCommercialResponse,
  CancelCorporateCommercialBody, CancelCorporateCommercialResponse, GetCorporateCommercialResponse,
} from "@workspace/api-zod";
import { createSupabaseClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { FoundationError } from "../lib/corporateFoundation.js";

const router = Router();
const base = "/admin/corporate-foundation/contracts/:id/commercial";
const uuid = z.string().uuid();
const db = createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL,config.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}},"write");
function check(error: {code?: string} | null) {
  const statuses:Record<string,number>={"22023":400,"22P02":400,P0002:404,"42501":403,"23505":409,"40001":409};
  if(error) throw new FoundationError(statuses[error.code ?? ""] ?? 503);
}
function fail(res:Response,error:unknown) {
  const status=error instanceof FoundationError?error.status:503;
  res.status(status).json({error:status===409?"Contrato ou prévia alterado. Atualize e revise os efeitos novamente."
    :status===403?"Sem autorização para esta ação.":status===404?"Contrato não encontrado."
    :status===400?"Condições, data ou licenças inválidas."
    :"Não foi possível confirmar o resultado. Recupere a mesma solicitação sem alterar os dados ou a chave."});
}
router.get(base,async(req,res):Promise<void>=>{
  res.setHeader("Cache-Control","no-store");
  try {
    const actor=await resolveUserId(req,res);if(!actor)return;
    if(!await requireAdminPermission(req,res,actor,"admin.crm_companies")
      ||!await requireAdminPermission(req,res,actor,"finance.read"))return;
    const id=uuid.safeParse(req.params.id);
    if(!id.success||Object.keys(req.query).length){res.status(400).json({error:"Solicitação inválida."});return;}
    const result=await db.rpc("read_corporate_commercial_state",{p_contract_id:id.data});check(result.error);
    const parsed=GetCorporateCommercialResponse.safeParse(result.data);
    if(!parsed.success)throw new FoundationError(503);
    res.json(parsed.data);
  }catch(e){fail(res,e);}
});
const datetime=z.string().datetime({offset:true});
const strictInput=PreviewCorporateCommercialBody.extend({
  terms:PreviewCorporateCommercialBody.shape.terms.extend({starts_at:datetime,ends_at:datetime}).strict(),
  effective_at:datetime.nullable(),
}).strict();
const operations=[
  // Keep exact timestamps in the signed input. The generated date coercion
  // would normalize offsets/truncate microseconds before the client confirms.
  {action:"preview",body:strictInput,response:PreviewCorporateCommercialResponse.extend({input:strictInput})},
  {action:"confirm",body:ConfirmCorporateCommercialBody.extend({input:strictInput}).strict(),response:ConfirmCorporateCommercialResponse},
  {action:"cancel",body:CancelCorporateCommercialBody.strict(),response:CancelCorporateCommercialResponse},
] as const;
for(const operation of operations) {
  router.post(`${base}/${operation.action}`,async(req,res):Promise<void>=>{
    res.setHeader("Cache-Control","no-store");
    try {
      const actor=await resolveUserId(req,res);if(!actor)return;
      if(!await requireAdminPermission(req,res,actor,"admin.crm_companies")
        ||!await requireAdminPermission(req,res,actor,"finance.manage"))return;
      const id=uuid.safeParse(req.params.id),body=operation.body.safeParse(req.body);
      const key=operation.action==="preview"?null:uuid.safeParse(req.header("Idempotency-Key"));
      if(!id.success||!body.success||key&&!key.success||Object.keys(req.query).length){
        res.status(400).json({error:"Solicitação inválida."});return;
      }
      const result=await db.rpc("manage_corporate_commercial",{
        p_actor_id:actor,p_request_id:key?.success?key.data:null,
        p_contract_id:id.data,p_action:operation.action,p_payload:body.data,
      });check(result.error);
      const parsed=operation.response.safeParse(result.data);
      if(!parsed.success)throw new FoundationError(503);
      res.json(parsed.data);
    }catch(e){fail(res,e);}
  });
}
export default router;
