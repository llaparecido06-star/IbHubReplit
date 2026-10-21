import { z } from "zod";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { PermanentJobError, type ArtifactHandler } from "./artifactQueue.js";
import { directDeliverPushToUser } from "./pushUtils.js";
import { directDeliverWebPushToUser } from "./webPushUtils.js";
import { getBrevoClient, BREVO_SENDER } from "./brevo.js";
import { guestInvitationCopy, guestInvitationHtml } from "./guestInvitationCopy.js";

export const GUEST_INVITATION_JOBS={
  email:"guestInvitationEmail",expo:"guestInvitationExpo",web:"guestInvitationWeb",
} as const;
const payload=z.object({agreement_id:z.string().uuid(),guest_user_id:z.string().uuid(),version:z.number().int().positive()}).strict();
const db=createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL,config.SUPABASE_SERVICE_ROLE_KEY,
  {auth:{autoRefreshToken:false,persistSession:false}},"background");

async function isCurrent(p:z.infer<typeof payload>) {
  const [agreement,program]=await Promise.all([
    db.from("individual_guest_agreements").select("state,guest_user_id,version,invitation_expires_at,access_until").eq("id",p.agreement_id).maybeSingle(),
    db.from("individual_guest_program").select("enabled").eq("singleton",true).single(),
  ]);
  if(agreement.error||program.error) throw new Error("Invitation availability check failed");
  const a=agreement.data;
  return !!program.data?.enabled && !!a && a.state==="pending" && a.guest_user_id===p.guest_user_id
    && a.version===p.version && Date.parse(a.invitation_expires_at)>Date.now() && Date.parse(a.access_until)>Date.now();
}

export function guestInvitationHandler(channel:keyof typeof GUEST_INVITATION_JOBS):ArtifactHandler {
  return async job=>{
    const parsed=payload.safeParse(job.payload);
    if(!parsed.success) throw new PermanentJobError("Malformed guest invitation payload");
    const p=parsed.data;
    if(!await isCurrent(p)) return; // Answered, revoked, expired, replaced or paused: suppress.
    const profile=await db.from("profiles").select("lang").eq("id",p.guest_user_id).maybeSingle();
    if(profile.error) throw new Error("Invitation recipient lookup failed");
    if(!profile.data) return;
    const copy=guestInvitationCopy(profile.data.lang);
    if(channel==="email") {
      const auth=await db.auth.admin.getUserById(p.guest_user_id);
      if(auth.error) throw new Error("Invitation mailbox lookup failed");
      const user=auth.data.user;
      // Only the current, verified Auth mailbox, never a caller-supplied address.
      if(!user?.email || !user.email_confirmed_at) return;
      const brevo=getBrevoClient();
      if(!brevo) throw new Error("Invitation email provider unavailable");
      if(!await isCurrent(p)) return;
      await brevo.transactionalEmails.sendTransacEmail({sender:BREVO_SENDER,to:[{email:user.email}],
        subject:copy.title,htmlContent:guestInvitationHtml(profile.data.lang)});
    } else if(channel==="expo") {
      if(!await isCurrent(p)) return;
      await directDeliverPushToUser(p.guest_user_id,copy.title,copy.body,{
        type:"individual_guest_invitation",deepLink:"/subscription",agreementId:p.agreement_id,
      });
    } else {
      if(!await isCurrent(p)) return;
      await directDeliverWebPushToUser(p.guest_user_id,{title:copy.title,body:copy.body,
        url:"/minha-conta",tag:`guest-invitation:${p.agreement_id}:${p.version}`,notificationType:"individual_guest_invitation"});
    }
  };
}
