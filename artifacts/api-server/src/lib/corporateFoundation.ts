import { z } from "zod";
import { createSupabaseClient } from "./supabase.js";
import {
  AuditRow, ContractRow, FoundationMutationResult, GuestRow, RevisionRow, SeatRow, WalletRow,
} from "./corporateFoundationSchemas.js";

const db = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }, "write");

export class FoundationError extends Error {
  constructor(readonly status: number) { super("Corporate foundation operation unavailable"); }
}

function checkError(error: { code?: string } | null) {
  if (!error) return;
  const statuses: Record<string, number> = {
    "22023": 400, "22P02": 400, "23503": 400, "P0002": 404, "23505": 409,
    "40001": 409, "42501": 403,
  };
  throw new FoundationError(statuses[error.code ?? ""] ?? 503);
}

/** Draft-only RPCs cannot activate access, call a provider or mint credits. */
export async function mutateCorporateDraft(
  actorId: string, requestId: string, action: "create" | "revise" | "assign" | "release",
  contractId: string | null, expectedVersion: number | null, payload: unknown,
) {
  const { data, error } = await db.rpc("manage_corporate_draft", {
    p_actor_id: actorId, p_request_id: requestId, p_action: action,
    p_contract_id: contractId, p_expected_version: expectedVersion, p_payload: payload,
  });
  checkError(error);
  const result = FoundationMutationResult.safeParse(data);
  if (!result.success) throw new FoundationError(503);
  return result.data;
}

export async function createGuestDraft(actorId: string, requestId: string, payload: unknown) {
  const { data, error } = await db.rpc("create_individual_guest_draft", {
    p_actor_id: actorId, p_request_id: requestId, p_payload: payload,
  });
  checkError(error);
  const result = FoundationMutationResult.safeParse(data);
  if (!result.success) throw new FoundationError(503);
  return result.data;
}

export async function listCorporateDrafts(before?: string) {
  let query = db.from("corporate_contracts")
    .select("id,state,current_version,created_by,created_at,updated_at")
    .eq("state", "draft").order("id", { ascending: false }).limit(26);
  if (before) query = query.lt("id", before);
  const { data, error } = await query;
  checkError(error);
  const parsed = z.array(ContractRow).safeParse(data);
  if (!parsed.success) throw new FoundationError(503);
  const contracts = parsed.data.slice(0, 25);
  return { contracts, next_cursor: parsed.data.length > 25 ? contracts.at(-1)!.id : null };
}

export async function readCorporateDraft(id: string) {
  const { data, error } = await db.from("corporate_contracts")
    .select("id,state,current_version,created_by,created_at,updated_at").eq("id", id).maybeSingle();
  checkError(error);
  if (!data) throw new FoundationError(404);
  const contract = ContractRow.parse(data);
  const [revisionResult, seatsResult, aiWalletsResult, revealWalletsResult, auditResult] = await Promise.all([
    db.from("corporate_contract_revisions")
      .select("contract_id,version,terms,plan_snapshot,gross_cents,total_cents,created_by,created_at")
      .eq("contract_id", id).eq("version", contract.current_version).maybeSingle(),
    db.from("corporate_seats").select("contract_id,seat_number,assigned_user_id,updated_at")
      .eq("contract_id", id).order("seat_number").limit(1000),
    db.from("corporate_wallets")
      .select("id,contract_id,seat_number,credit_kind,quota,remaining,cycle_start,expires_at")
      .eq("contract_id", id).eq("credit_kind", "ai").order("seat_number").limit(1000),
    db.from("corporate_wallets")
      .select("id,contract_id,seat_number,credit_kind,quota,remaining,cycle_start,expires_at")
      .eq("contract_id", id).eq("credit_kind", "reveal").order("seat_number").limit(1000),
    db.from("access_foundation_events").select("id,entity_id,actor_id,action,occurred_at,version")
      .eq("entity_kind", "corporate").eq("entity_id", id)
      .order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(50),
  ]);
  for (const result of [revisionResult, seatsResult, aiWalletsResult, revealWalletsResult, auditResult]) checkError(result.error);
  // A concurrent revision must not produce a mixed contract view.
  const { data: latest, error: latestError } = await db.from("corporate_contracts")
    .select("current_version").eq("id", id).maybeSingle();
  checkError(latestError);
  if (latest?.current_version !== contract.current_version) throw new FoundationError(409);
  const revision = RevisionRow.parse(revisionResult.data);
  const seats = z.array(SeatRow).parse(seatsResult.data);
  const wallets = z.array(WalletRow).parse([...(aiWalletsResult.data ?? []), ...(revealWalletsResult.data ?? [])]);
  const history = z.array(AuditRow).parse(auditResult.data);
  if (revision.contract_id !== id || revision.version !== contract.current_version
    || seats.length !== revision.terms.seat_count || wallets.length !== seats.length * 2
    || seats.some(seat => seat.contract_id !== id)
    || wallets.some(wallet => wallet.contract_id !== id || wallet.remaining !== 0)
    || history.some(event => event.entity_id !== id)) throw new FoundationError(503);
  return { contract, revision, seats, wallets, history, history_limit: 50 };
}

export async function readGuestDraft(id: string) {
  const { data, error } = await db.from("individual_guest_agreements")
    .select("id,owner_user_id,guest_user_id,eligibility_source,source_reference,state,version,plan_snapshot,created_by,created_at")
    .eq("id", id).maybeSingle();
  checkError(error);
  if (!data) throw new FoundationError(404);
  const result = GuestRow.parse(data);
  if (result.id !== id || result.plan_snapshot.id !== "executivo") throw new FoundationError(503);
  return result;
}
