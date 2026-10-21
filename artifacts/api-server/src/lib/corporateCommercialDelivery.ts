import { z } from "zod";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { PermanentJobError, type ArtifactHandler } from "./artifactQueue.js";
const payload=z.object({contract_id:z.string().uuid()}).strict();
const db=createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL,config.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}},"background");
/** Durable queue leases/retries are shared with the existing artifact worker. */
export const applyCorporateCommercialJob:ArtifactHandler=async(job)=>{
  const parsed=payload.safeParse(job.payload);
  if(!parsed.success)throw new PermanentJobError("Invalid corporate commercial job");
  const result=await db.rpc("apply_corporate_commercial_due",{p_contract_id:parsed.data.contract_id});
  if(result.error) {
    if(result.error.code==="P0002")throw new PermanentJobError("Corporate contract missing");
    throw new Error("Corporate commercial application unavailable");
  }
};
