import { Router, type Request, type Response } from "express";
import { GetRetailCoverageQueryParams } from "@workspace/api-zod";
import { createSupabaseClient } from "../lib/supabase.js";
import { requireAdminPermission, resolveUserIdOptional } from "../lib/planCheck.js";
import { readRetailCoverage } from "../lib/retailCoverageReader.js";

export function createRetailCoverageRouter(deps: {
  db: any;
  resolveUser: (req: Request) => Promise<string | null>;
  authorize: (req: Request, res: Response, userId: string, permission: string) => Promise<boolean>;
}){
  const router=Router();
  router.get("/market-ai/admin/retail-coverage",async(req,res):Promise<void>=>{
    res.setHeader("Cache-Control","private, no-store");
    res.vary("Authorization");res.vary("Cookie");
    const userId=await deps.resolveUser(req);
    if(!userId){res.status(401).json({error:"Autenticação necessária."});return;}
    if(!await deps.authorize(req,res,userId,"admin.market_ai_audit"))return;
    const parsed=GetRetailCoverageQueryParams.safeParse(req.query);
    if(!parsed.success){res.status(400).json({error:"Fonte ou período inválido."});return;}
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),60_000);timer.unref();
    const abort=()=>controller.abort();
    res.on("close",abort);
    try{
      const report=await readRetailCoverage(deps.db,parsed.data,controller.signal);
      if(!res.destroyed)res.json(report);
    }catch{
      if(!res.destroyed)res.status(503).json({error:"Diagnóstico indisponível. Nenhum dado foi alterado."});
    }finally{
      clearTimeout(timer);res.off("close",abort);
    }
  });
  return router;
}
const db=createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);
export default createRetailCoverageRouter({db,resolveUser:resolveUserIdOptional,authorize:requireAdminPermission});
