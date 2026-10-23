import { z } from "zod";
import {
  GetCorporateBeneficiariesResponse, ManageCorporateInvitationResponse,
  ListMyCorporateInvitationsResponse,
} from "@workspace/api-zod";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { FoundationError, readCorporateDraft } from "./corporateFoundation.js";
import { persistCorporateInvitationNotifications } from "./corporateInvitationNotifications.js";
import { logger } from "./logger.js";

const db = createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }, "write");
function check(error: { code?: string } | null) {
  if (!error) return;
  const status: Record<string, number> = {
    "22023": 400, "22P02": 400, P0002: 404, "42501": 403, "23505": 409, "40001": 409,
  };
  throw new FoundationError(status[error.code ?? ""] ?? 503);
}
const liveInvitation = z.object({
  id: z.string().uuid(), contract_id: z.string().uuid(), seat_number: z.number().int().min(1).max(1000),
  email: z.string().email(), state: z.enum(["pending", "accepted"]), version: z.number().int().positive(),
  expires_at: z.string().datetime({ offset: true }),
  replaces_user_id: z.string().uuid().nullable().optional(),
});
export async function readCorporateBeneficiaries(id: string) {
  const detail = await readCorporateDraft(id);
  const { data, error } = await db.from("corporate_invitations")
    .select("id,contract_id,seat_number,email,state,version,expires_at,replaces_user_id").eq("contract_id", id)
    .in("state", ["pending", "accepted"]).limit(1000);
  check(error);
  const parsed = z.array(liveInvitation).safeParse(data);
  if (!parsed.success) throw new FoundationError(503);
  const invitations = new Map(parsed.data.map(i => [i.seat_number, i]));
  if (invitations.size !== parsed.data.length || parsed.data.some(i => i.contract_id !== id
    || !detail.seats.some(s => s.seat_number === i.seat_number)
    || i.state === "pending" && detail.seats.some(s => s.seat_number === i.seat_number
      && s.assigned_user_id && s.assigned_user_id !== i.replaces_user_id))) {
    throw new FoundationError(503);
  }
  let labels: Record<string, string | null> = {};
  if (detail.seats.some(s => s.assigned_user_id)) {
    const result = await db.rpc("read_corporate_seat_labels", { p_contract_id: id });
    check(result.error);
    const parsedLabels = z.record(z.string(), z.string().email().nullable()).safeParse(result.data);
    if (!parsedLabels.success) throw new FoundationError(503);
    labels = parsedLabels.data;
  }
  // An accept/revision between the reads must not make an occupied seat look vacant.
  const latest = await db.from("corporate_contracts").select("current_version").eq("id", id).maybeSingle();
  check(latest.error);
  if (latest.data?.current_version !== detail.contract.current_version) throw new FoundationError(409);
  return GetCorporateBeneficiariesResponse.parse({
    contract_version: detail.contract.current_version,
    seats: detail.seats.map(s => {
      const i = invitations.get(s.seat_number);
      return { seat_number: s.seat_number, assigned_user_id: s.assigned_user_id,
        assigned_email: labels[String(s.seat_number)] ?? null,
        invitation: i ? { id: i.id, email: i.email, state: i.state, version: i.version,
          expires_at: i.expires_at, replaces_user_id: i.replaces_user_id ?? null } : null };
    }),
  });
}
export async function mutateCorporateInvitation(input: {
  actorId: string; requestId: string; action: "invite" | "replace" | "resend" | "cancel" | "accept";
  contractId: string | null; invitationId: string | null; expectedVersion: number; payload: unknown;
}) {
  const { data, error } = await db.rpc("manage_corporate_invitation", {
    p_actor_id: input.actorId, p_request_id: input.requestId, p_action: input.action,
    p_contract_id: input.contractId, p_invitation_id: input.invitationId,
    p_expected_version: input.expectedVersion, p_payload: input.payload,
  });
  check(error);
  const parsed = ManageCorporateInvitationResponse.safeParse(data);
  if (!parsed.success) throw new FoundationError(503);
  return parsed.data;
}
export async function readMyCorporateInvitations(actorId: string) {
  const { data, error } = await db.rpc("read_my_corporate_invitations", { p_user_id: actorId });
  check(error);
  const parsed = ListMyCorporateInvitationsResponse.safeParse(data);
  if (!parsed.success) throw new FoundationError(503);
  try {
    // RPC already verifies pending/current state and ownership of the confirmed Auth email.
    // Reconcile old invitations without resending emails/pushes or changing business state.
    await persistCorporateInvitationNotifications(actorId, parsed.data.map(invitation => invitation.id));
  } catch {
    // Keep acceptance available during an inbox outage; a later read retries idempotently.
    logger.warn("Corporate invitation inbox reconciliation unavailable");
  }
  return parsed.data;
}
