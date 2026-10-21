import { z } from "zod";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { PermanentJobError, type ArtifactHandler } from "./artifactQueue.js";
import { getBrevoClient, BREVO_SENDER } from "./brevo.js";
import { directDeliverPushToUser } from "./pushUtils.js";
import { directDeliverWebPushToUser } from "./webPushUtils.js";
import { corporateBenefitCopy, corporateBenefitHtml } from "./corporateBenefitCopy.js";

export const CORPORATE_BENEFIT_JOBS = {
  email:"corporateBenefitEmail",expo:"corporateBenefitExpo",web:"corporateBenefitWeb",
} as const;
const payload = z.object({
  request_id:z.string().uuid(),user_id:z.string().uuid(),event:z.enum(["removed","assigned","balance_changed","commercial_updated","suspended","resumed","ended"]),
}).strict();
const db = createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL,config.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}},"background");
export function corporateBenefitHandler(channel:keyof typeof CORPORATE_BENEFIT_JOBS):ArtifactHandler {
  return async job => {
    const parsed = payload.safeParse(job.payload);
    if (!parsed.success) throw new PermanentJobError("Malformed corporate benefit notice");
    const p = parsed.data;
    // Only an immutable target created in the same transaction as the change
    // may produce a notice. Never trust an address or language in job payloads.
    const notice = await db.from("corporate_benefit_notices").select("request_id,user_id,event")
      .eq("request_id",p.request_id).eq("user_id",p.user_id).eq("event",p.event).maybeSingle();
    if (notice.error) throw new Error("Corporate benefit notice unavailable");
    if (!notice.data) return;
    if (!payload.safeParse(notice.data).success
      || notice.data.request_id!==p.request_id || notice.data.user_id!==p.user_id || notice.data.event!==p.event) {
      throw new Error("Corporate benefit notice invalid");
    }
    const [auth,profile] = await Promise.all([
      db.auth.admin.getUserById(p.user_id),
      db.from("profiles").select("lang").eq("id",p.user_id).maybeSingle(),
    ]);
    if (auth.error?.status===404) return;
    if (auth.error || profile.error) throw new Error("Corporate benefit recipient unavailable");
    const user = auth.data.user;
    if (!user?.email_confirmed_at || !user.email || !profile.data) return;
    const language:unknown = profile.data.lang;
    const copy = corporateBenefitCopy(language,p.event);
    try {
      if (channel==="email") {
        const brevo = getBrevoClient();
        if (!brevo) throw new Error("Email provider unavailable");
        await brevo.transactionalEmails.sendTransacEmail({sender:BREVO_SENDER,to:[{email:user.email}],
          subject:copy.title,htmlContent:corporateBenefitHtml(language,p.event)});
      } else if (channel==="expo") {
        await directDeliverPushToUser(p.user_id,copy.title,copy.body,{type:"corporate_benefit",deepLink:"/subscription"});
      } else {
        await directDeliverWebPushToUser(p.user_id,{title:copy.title,body:copy.body,url:"/minha-conta",
          tag:`corporate-benefit:${p.request_id}:${p.user_id}:${p.event}`,notificationType:"corporate_benefit"});
      }
    } catch {
      throw new Error("Corporate benefit delivery unavailable"); // Never persist provider PII.
    }
  };
}
