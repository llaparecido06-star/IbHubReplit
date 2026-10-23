import { createHash } from "node:crypto";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { corporateInvitationCopy } from "./corporateInvitationCopy.js";

const db = createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }, "write");

/** One personal inbox item per invitation AND verified recipient, including across retries/resends. */
export function corporateInvitationNotificationId(userId: string, invitationId: string): string {
  const h = createHash("sha256").update(`corporate-invitation-notice:${userId}:${invitationId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Internal only: caller must establish recipient ownership via Auth or read_my_corporate_invitations. */
export async function persistCorporateInvitationNotifications(
  userId: string, invitationIds: string[], language?: unknown,
): Promise<void> {
  const ids = [...new Set(invitationIds)];
  if (!ids.length) return;
  if (language === undefined) {
    const profile = await db.from("profiles").select("lang").eq("id", userId).maybeSingle();
    if (profile.error || !profile.data) throw new Error("Corporate invitation notification recipient unavailable");
    language = profile.data.lang;
  }
  const copy = corporateInvitationCopy(language);
  const rows = ids.map(invitationId => ({
    id: corporateInvitationNotificationId(userId, invitationId),
    user_id: userId,
    actor_id: null,
    target_company_id: null,
    type: "corporate_invitation",
    message: copy.body,
    read: false,
    metadata: { invitation_id: invitationId },
  }));
  // Never overwrite read/created_at on a retry or resend. Primary-key conflict also serializes concurrent workers.
  const result = await db.from("notifications").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
  if (result.error) throw new Error("Corporate invitation notification persistence unavailable");
}
