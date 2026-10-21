import { z } from "zod";

export const CorporatePlanId = z.enum(["basico", "professional", "empresa", "executivo"]);
export const Id = z.string().uuid();
export const Version = z.number().int().positive().max(2_000_000_000);
const Money = z.number().int().min(0).max(100_000_000);
export const CorporateTerms = z.object({
  company_name: z.string().trim().min(2).max(200),
  financial_contact_name: z.string().trim().min(2).max(200),
  financial_contact_email: z.string().trim().email().max(320),
  plan_id: CorporatePlanId,
  seat_count: z.number().int().min(1).max(1000),
  unit_price_cents: Money,
  discount_bps: z.number().int().min(0).max(10_000),
  billing_interval: z.enum(["month", "year"]),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
  commercial_terms: z.string().trim().max(2000),
}).strict().refine(value => Date.parse(value.ends_at) > Date.parse(value.starts_at), {
  message: "Contract end must follow start", path: ["ends_at"],
});
export const CreateCorporateDraft = CorporateTerms;
export const ReviseCorporateDraft = z.object({
  expected_version: Version, terms: CorporateTerms,
}).strict();
export const AssignCorporateSeat = z.object({
  expected_version: Version, seat_number: z.number().int().min(1).max(1000), user_id: Id,
}).strict();
export const ReleaseCorporateSeat = z.object({
  expected_version: Version, seat_number: z.number().int().min(1).max(1000),
}).strict();
export const CreateGuestDraft = z.object({
  owner_user_id: Id,
  guest_user_id: Id.optional(),
  eligibility_source: z.enum(["new_individual", "courtesy_explicit"]),
  source_reference: z.string().trim().min(1).max(200),
}).strict().refine(value => value.owner_user_id !== value.guest_user_id, {
  message: "Owner and guest must differ", path: ["guest_user_id"],
});

export const FoundationMutationResult = z.object({
  id: Id, version: Version, state: z.literal("draft"), replayed: z.boolean(),
}).strict();
export const PlanSnapshot = z.object({
  id: CorporatePlanId, name: z.string(), features: z.array(z.string()),
  ai_search_credits: z.number().int().nonnegative(),
  reveal_credits: z.number().int().nonnegative(),
  delivery_strategy: z.string(),
}).strict();
export const ContractRow = z.object({
  id: Id, state: z.enum(["draft", "active", "suspended", "ended"]), current_version: Version,
  created_by: Id, created_at: z.string(), updated_at: z.string(),
}).strict();
export const RevisionRow = z.object({
  contract_id: Id, version: Version, terms: CorporateTerms, plan_snapshot: PlanSnapshot,
  gross_cents: z.number().int().nonnegative().safe(),
  total_cents: z.number().int().nonnegative().safe(),
  created_by: Id, created_at: z.string(),
}).strict();
export const SeatRow = z.object({
  contract_id: Id, seat_number: z.number().int().positive(), assigned_user_id: Id.nullable(),
  updated_at: z.string(),
}).strict();
export const WalletRow = z.object({
  id: Id, contract_id: Id, seat_number: z.number().int().positive(),
  credit_kind: z.enum(["ai", "reveal"]), quota: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(), cycle_start: z.string().nullable(),
  expires_at: z.string().nullable(),
}).strict();
export const AuditRow = z.object({
  id: Id, entity_id: Id, actor_id: Id, action: z.string(),
  occurred_at: z.string(), version: Version,
}).strict();
export const GuestRow = z.object({
  id: Id, owner_user_id: Id, guest_user_id: Id.nullable(),
  eligibility_source: z.enum(["new_individual", "courtesy_explicit"]),
  source_reference: z.string(), state: z.literal("draft"), version: Version,
  plan_snapshot: PlanSnapshot, created_by: Id, created_at: z.string(),
}).strict();
