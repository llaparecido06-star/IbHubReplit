import type { Request } from "express";
import { z } from "zod";
import { GetMyCorporateAccessResponse, ActivateCorporateContractResponse } from "@workspace/api-zod";
import { createSupabaseClient } from "./supabase.js";
import { FoundationError } from "./corporateFoundation.js";

const db = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }, "write");
export type CorporateMembershipState = NonNullable<z.infer<typeof GetMyCorporateAccessResponse>["membership"]>;

export async function readCorporateAccess(actor: string, selected?: string): Promise<CorporateMembershipState | null> {
  const { data, error } = await db.rpc("read_corporate_access", {
    p_actor_id: actor, p_contract_id: selected ?? null,
  });
  if (error) {
    // DB-first rollout: an absent function never fabricates corporate benefits.
    if (!selected && ["PGRST202", "42883"].includes(error.code)) return null;
    throw new FoundationError(error.code === "42501" ? 403 : 503);
  }
  if (data === null && !selected) return null;
  const result = GetMyCorporateAccessResponse.safeParse({ membership: data });
  if (!result.success || !result.data.membership
    || selected && result.data.membership.contract_id !== selected) throw new FoundationError(503);
  return result.data.membership;
}

/** Distinguish legacy company/guest IDs from the NEW Corporate namespace.
 * A known Corporate selection cannot fall through to a personal wallet.
 */
export async function selectedCorporateAccess(req: Pick<Request, "header">, actor: string) {
  const selected = req.header("X-Company-Wallet-Id")?.trim();
  if (!selected) return null;
  if (!z.string().uuid().safeParse(selected).success) throw new FoundationError(400);
  const { data, error } = await db.from("corporate_contracts").select("id").eq("id", selected).maybeSingle();
  if (error) throw new FoundationError(503);
  if (!data) return null;
  return readCorporateAccess(actor, selected);
}

export async function activateCorporate(actor: string, request: string, contract: string, version: number) {
  const { data, error } = await db.rpc("activate_corporate_contract", {
    p_actor_id: actor, p_request_id: request, p_contract_id: contract, p_expected_version: version,
  });
  if (error) throw new FoundationError(({ "42501": 403, "P0002": 404, "23505": 409,
    "40001": 409, "22023": 400 } as Record<string, number>)[error.code] ?? 503);
  const result = ActivateCorporateContractResponse.safeParse(data);
  if (!result.success) throw new FoundationError(503);
  return result.data;
}

export async function consumeCorporateCredit(actor: string, contract: string, kind: "ai" | "reveal",
  type: string | null = null, key: string | null = null) {
  const { data, error } = await db.rpc("consume_corporate_credit", {
    p_actor_id: actor, p_contract_id: contract, p_kind: kind, p_record_type: type, p_record_key: key,
  });
  if (error) throw new FoundationError(error.code === "42501" ? 403 : 503);
  const result = z.object({ ok: z.boolean(), credits_remaining: z.number().int().nonnegative(),
    credits_total: z.number().int().nonnegative(), already_revealed: z.boolean().optional(),
    period_start: z.string().optional() }).safeParse(data);
  if (!result.success) throw new FoundationError(503);
  return result.data;
}
