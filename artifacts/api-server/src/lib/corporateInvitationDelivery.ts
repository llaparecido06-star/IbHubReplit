import { z } from "zod";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { PermanentJobError, type ArtifactHandler } from "./artifactQueue.js";
import { getBrevoClient, BREVO_SENDER } from "./brevo.js";
import { directDeliverPushToUser } from "./pushUtils.js";
import { directDeliverWebPushToUser } from "./webPushUtils.js";
import { corporateInvitationCopy, corporateInvitationHtml } from "./corporateInvitationCopy.js";
import { persistCorporateInvitationNotifications } from "./corporateInvitationNotifications.js";

export const CORPORATE_INVITATION_JOBS = {
  email: "corporateInvitationEmail", expo: "corporateInvitationExpo", web: "corporateInvitationWeb",
} as const;
const payload = z.object({ invitation_id: z.string().uuid(), version: z.number().int().positive() }).strict();
const db = createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }, "background");
const invitationSchema = z.object({
  id: z.string().uuid(), contract_id: z.string().uuid(), state: z.string(), version: z.number().int().positive(),
  email: z.string().email(), recipient_user_id: z.string().uuid().nullable(), expires_at: z.string().datetime({ offset: true }),
});
async function current(p: z.infer<typeof payload>) {
  const invitation = await db.from("corporate_invitations")
    .select("id,contract_id,state,version,email,recipient_user_id,expires_at").eq("id", p.invitation_id).maybeSingle();
  if (invitation.error) throw new Error("Corporate invitation state unavailable");
  if (!invitation.data) return null;
  const i = invitationSchema.safeParse(invitation.data);
  if (!i.success) throw new Error("Corporate invitation state invalid");
  if (i.data.state !== "pending" || i.data.version !== p.version || Date.parse(i.data.expires_at) <= Date.now()) return null;
  const contract = await db.from("corporate_contracts").select("state,current_version").eq("id", i.data.contract_id).maybeSingle();
  if (contract.error) throw new Error("Corporate contract state unavailable");
  if (!contract.data || !["draft", "active"].includes(contract.data.state)) return null;
  const revision = await db.from("corporate_contract_revisions").select("terms")
    .eq("contract_id", i.data.contract_id).eq("version", contract.data.current_version).maybeSingle();
  if (revision.error || !revision.data || !Number.isFinite(Date.parse(revision.data.terms?.ends_at))) {
    throw new Error("Corporate contract period unavailable");
  }
  if (Date.parse(revision.data.terms.ends_at) <= Date.now()) return null;
  return i.data;
}
export function corporateInvitationHandler(channel: keyof typeof CORPORATE_INVITATION_JOBS): ArtifactHandler {
  return async job => {
    const parsed = payload.safeParse(job.payload);
    if (!parsed.success) throw new PermanentJobError("Malformed corporate invitation payload");
    const p = parsed.data, i = await current(p);
    if (!i) return; // Cancelled, accepted, expired, superseded or no longer a draft.
    let language: unknown = "pt";
    let pushRecipient: string | null = null;
    if (i.recipient_user_id) {
      const [auth, profile] = await Promise.all([
        db.auth.admin.getUserById(i.recipient_user_id),
        db.from("profiles").select("lang").eq("id", i.recipient_user_id).maybeSingle(),
      ]);
      if (auth.error || profile.error) throw new Error("Corporate recipient verification unavailable");
      if (auth.data.user?.email_confirmed_at && auth.data.user.email?.trim().toLowerCase() === i.email && profile.data) {
        language = profile.data.lang; pushRecipient = i.recipient_user_id;
      }
    }
    const copy = corporateInvitationCopy(language);
    try {
      if (pushRecipient) {
        const latest = await current(p);
        if (!latest || latest.recipient_user_id !== pushRecipient) return;
        // Independent of device/browser permissions. All three workers may attempt this safely.
        await persistCorporateInvitationNotifications(pushRecipient, [i.id], language);
      }
      if (channel === "email") {
        const brevo = getBrevoClient();
        if (!brevo) throw new Error("Email provider unavailable");
        const latest = await current(p);
        if (!latest || latest.email !== i.email) return;
        // Authorized CRM invite may target someone not yet registered. The
        // mailbox is immutable for this invitation; acceptance requires Auth proof.
        await brevo.transactionalEmails.sendTransacEmail({ sender: BREVO_SENDER, to: [{ email: i.email }],
          subject: copy.title, htmlContent: corporateInvitationHtml(language) });
      } else if (pushRecipient) {
        const latest = await current(p);
        if (!latest || latest.recipient_user_id !== pushRecipient) return;
        // Push tokens are owned by the recipient, never the administrator.
        if (channel === "expo") await directDeliverPushToUser(pushRecipient, copy.title, copy.body,
          // Older app versions know /subscription, not the new invitation route.
          // Updated clients recognize the type and open the dedicated screen.
          { type: "corporate_invitation", deepLink: "/subscription" });
        else await directDeliverWebPushToUser(pushRecipient, {
          title: copy.title, body: copy.body, url: "/convites-corporativos",
          tag: `corporate-invitation:${i.id}:${i.version}`, notificationType: "corporate_invitation",
        });
      }
    } catch {
      // SDK errors may contain destination mailboxes; never persist them in queue logs.
      throw new Error("Corporate invitation delivery unavailable");
    }
  };
}
