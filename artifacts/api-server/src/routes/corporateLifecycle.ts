import { Router, type Response } from "express";
import { z } from "zod";
import {
  PreviewCorporateLifecycleBody, PreviewCorporateLifecycleResponse,
  ConfirmCorporateLifecycleBody, ConfirmCorporateLifecycleResponse,
  CancelCorporateLifecycleBody, CancelCorporateLifecycleResponse, GetCorporateLifecycleResponse,
} from "@workspace/api-zod";
import { createSupabaseClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { FoundationError } from "../lib/corporateFoundation.js";

const router=Router(), uuid=z.string().uuid();
const base="/admin/corporate-foundation/contracts/:id/lifecycle";
const db=createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL,config.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}},"write");
const input=PreviewCorporateLifecycleBody.extend({effective_at:z.string().datetime({offset:true}).nullable()}).strict();
// Hash-bound timestamp strings must survive response validation byte-for-byte.
const previewResponse=PreviewCorporateLifecycleResponse.extend({input});
const operations=[
  ["preview",input,previewResponse],
  ["confirm",ConfirmCorporateLifecycleBody.extend({input}).strict(),ConfirmCorporateLifecycleResponse],
  ["cancel",CancelCorporateLifecycleBody.strict(),CancelCorporateLifecycleResponse],
] as const;
function check(error:{code?:string}|null){
  if(error)throw new FoundationError(({"22023":400,"22P02":400,"P0002":404,"42501":403,"40001":409,"23505":409} as Record<string,number>)[error.code??""]??503);
}
function fail(res:Response,error:unknown){
  const status=error instanceof FoundationError?error.status:503;
  res.status(status).json({error:status===409
    ?"O contrato ou a prévia mudou. Atualize. Para suspender, resolva primeiro alterações comerciais pendentes."
    :status===403?"Sem autorização para esta ação.":status===404?"Contrato não encontrado."
    :status===400?"Ação, data ou condições inválidas.":"Não foi possível confirmar o resultado. Reenvie a mesma solicitação e chave."});
}
router.get(base,async(req,res)=>{
  res.setHeader("Cache-Control","private, no-store");
  const actor=await resolveUserId(req,res);
  if(!actor){res.status(401).json({error:"Autenticação necessária."});return;}
  if(!await requireAdminPermission(req,res,actor,"admin.crm_companies")
    ||!await requireAdminPermission(req,res,actor,"finance.read"))return;
  try{
    const id=uuid.safeParse(req.params.id);
    if(!id.success||Object.keys(req.query).length){res.status(400).json({error:"Solicitação inválida."});return;}
    const result=await db.rpc("read_corporate_lifecycle_state",{p_contract_id:id.data});check(result.error);
    res.json(GetCorporateLifecycleResponse.parse(result.data));
  }catch(error){fail(res,error);}
});
for(const [action,bodySchema,responseSchema] of operations){
  router.post(`${base}/${action}`,async(req,res)=>{
    res.setHeader("Cache-Control","private, no-store");
    const actor=await resolveUserId(req,res);
    if(!actor){res.status(401).json({error:"Autenticação necessária."});return;}
    if(!await requireAdminPermission(req,res,actor,"admin.crm_companies")
      ||!await requireAdminPermission(req,res,actor,"finance.manage"))return;
    try{
      const id=uuid.safeParse(req.params.id),body=bodySchema.safeParse(req.body);
      const key=action==="preview"?null:uuid.safeParse(req.get("Idempotency-Key"));
      if(!id.success||!body.success||Object.keys(req.query).length||key&&!key.success){
        res.status(400).json({error:"Solicitação inválida."});return;
      }
      const result=await db.rpc("manage_corporate_lifecycle",{p_actor_id:actor,p_request_id:key?.data??null,
        p_contract_id:id.data,p_action:action,p_payload:body.data});check(result.error);
      res.json(responseSchema.parse(result.data));
    }catch(error){fail(res,error);}
  });
}
export default router;
