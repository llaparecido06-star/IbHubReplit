/**
 * creditUtils.ts
 *
 * Shared helpers for managing AI search credits across plan changes.
 * Used by wineImports (monthly reset) and stripe webhook (immediate plan upgrade).
 */

import { createSupabaseClient as createClient } from "./supabase.js";
import type {
  MarketAiExecutionPlan,
  MarketAiPaidTurnReceipt,
} from "./marketAiPaidTurn.js";
import { sendPushToUser } from "./pushUtils.js";
import { logger } from "./logger.js";
import { refreshGuestWalletIfPresent } from "./individualGuest.js";
import { selectedCorporateAccess } from "./corporateAccess.js";

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const CREDITS_FALLBACK: Record<string, number> = {
  gratuito:     0,
  free:         0,
  profissional: 3,
  professional:  3,
  basico:       3,
  premium:      3,
  empresa:      10,
  empresas:     10,
  business:     10,
  executivo:    25,
  exclusive:    25,
  exclusivo:    25,
};

const REVEAL_CREDITS_FALLBACK: Record<string, number> = {
  gratuito: 0, free: 0, basico: 0, profissional: 0,
  premium: 3, empresa: 5, empresas: 5, business: 5,
  executivo: 15, exclusive: 15, exclusivo: 15,
};

function planLookupIds(planId: string): string[] {
  if (planId === "profissional") return ["profissional", "professional"];
  if (planId === "professional") return ["professional", "profissional"];
  return [planId];
}

/**
 * Returns how many reveal credits the user's current plan grants per month.
 * Mirrors the logic in wineImports.ts getRevealPlanCredits to stay in sync.
 */
async function getRevealPlanCreditCount(userId: string): Promise<number> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan, reveal_credits_override")
    .eq("id", userId)
    .maybeSingle() as { data: { plan?: string | null; reveal_credits_override?: number | null } | null };
  const override = profile?.reveal_credits_override;
  const planId = (profile?.plan ?? "free").toLowerCase();
  if (isFreeIaPlan(planId)) return 0;
  if (override != null) return override;
  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("reveal_credits")
    .eq("id", planId)
    .maybeSingle() as { data: { reveal_credits?: number | null } | null };
  if (typeof planRow?.reveal_credits === "number") return planRow.reveal_credits;
  return REVEAL_CREDITS_FALLBACK[planId] ?? 0;
}

/** Returns how many AI search credits the user's current plan grants per month. */
export async function getPlanCreditsForUser(userId: string): Promise<number> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan")
    .eq("id", userId)
    .single();

  const planId = (profile?.plan as string | null)?.toLowerCase() ?? "free";
  if (isFreeIaPlan(planId)) return 0;

  const { data: planRows } = await supabaseAdmin
    .from("plans")
    .select("id, ai_search_credits")
    .in("id", planLookupIds(planId));
  const planRow = (planRows ?? []).find((row) => row.id === planId) ?? planRows?.[0];

  if (planRow && typeof planRow.ai_search_credits === "number") {
    return planRow.ai_search_credits;
  }

  return CREDITS_FALLBACK[planId] ?? 0;
}

/**
 * Adjusts the user's AI search credits immediately after a plan change.
 *
 * Logic:
 * - Upgrade (newTotal > oldTotal): adds the difference to credits_remaining.
 *   The user gets the extra credits right now, no need to wait for next month.
 * - Downgrade (newTotal < oldTotal): clamps credits_remaining to newTotal.
 *   credits_total is updated so the UI reflects the new quota.
 * - Same plan: no-op.
 *
 * Call AFTER the profile.plan column has already been updated.
 * Returns the final credit state written to the DB.
 */
export async function applyPlanChangeToCredits(userId: string): Promise<{
  credits_remaining: number;
  credits_total: number;
  changed: boolean;
}> {
  const [newTotal, billingDay] = await Promise.all([
    getPlanCreditsForUser(userId),
    getBillingDayForUser(userId),
  ]);

  const { data: existing } = await supabaseAdmin
    .from("ai_search_credits")
    .select("credits_remaining, credits_total")
    .eq("user_id", userId)
    .maybeSingle() as {
      data: { credits_remaining: number; credits_total: number } | null;
    };

  const periodStart = currentPeriodStart(billingDay);

  // No row yet — create it with the full new-plan credit amount
  if (!existing) {
    await supabaseAdmin.from("ai_search_credits").insert({
      user_id:           userId,
      credits_remaining: newTotal,
      credits_total:     newTotal,
      period_start:      periodStart,
    });
    logger.info({ userId, newTotal, op: "insert" }, "creditUtils: new credits row created on plan change");

    if (newTotal > 0) {
      void sendPlanChangePush(userId, newTotal, 0, newTotal);
    }
    return { credits_remaining: newTotal, credits_total: newTotal, changed: true };
  }

  const oldTotal    = existing.credits_total;
  const oldRemaining = existing.credits_remaining;

  if (newTotal === oldTotal) {
    // Same quota — nothing to do
    return { credits_remaining: oldRemaining, credits_total: oldTotal, changed: false };
  }

  let newRemaining: number;

  if (newTotal > oldTotal) {
    // Upgrade: add the delta immediately
    const delta = newTotal - oldTotal;
    newRemaining = Math.min(oldRemaining + delta, newTotal);
  } else {
    // Downgrade: clamp remaining to the new (lower) total
    newRemaining = Math.min(oldRemaining, newTotal);
  }

  await supabaseAdmin
    .from("ai_search_credits")
    .update({
      credits_remaining: newRemaining,
      credits_total:     newTotal,
      updated_at:        new Date().toISOString(),
    })
    .eq("user_id", userId);

  logger.info(
    { userId, oldTotal, newTotal, oldRemaining, newRemaining },
    "creditUtils: credits adjusted on plan change",
  );

  // Notify the user regardless of direction (upgrade or downgrade)
  if (newRemaining !== oldRemaining) {
    void sendPlanChangePush(userId, newRemaining, oldRemaining, newTotal);
  }

  return { credits_remaining: newRemaining, credits_total: newTotal, changed: true };
}

/**
 * Adds one-time (avulso) credits to both AI search and reveal credit balances.
 * These credits do NOT affect credits_total or period_start —
 * they are additive on top of the user's current monthly quota.
 *
 * Call after a confirmed one-time Stripe payment (mode: "payment").
 */
export async function addOneTimeCredits(
  userId: string,
  aiCredits: number,
  revelationCredits: number,
): Promise<void> {
  const now = new Date().toISOString();
  const billingDay = await getBillingDayForUser(userId);

  if (aiCredits > 0) {
    const { error } = await supabaseAdmin.rpc("grant_one_time_search_credits" as any, {
      p_user_id: userId,
      p_qty: aiCredits,
    });
    if (error) throw new Error(`Failed to grant one-time search credits: ${error.message}`);
  }

  if (revelationCredits > 0) {
    const period = currentPeriodStart(billingDay);
    const { data: existing } = await supabaseAdmin
      .from("bi_reveal_credits")
      .select("credits_remaining, credits_total, period_start")
      .eq("user_id", userId)
      .maybeSingle() as {
        data: { credits_remaining: number; credits_total: number; period_start: string } | null;
      };

    if (!existing) {
      // Use the user's plan-based quota as the base total so monthly entitlement is preserved
      const planTotal = await getRevealPlanCreditCount(userId);
      await supabaseAdmin.from("bi_reveal_credits").insert({
        user_id:           userId,
        credits_remaining: planTotal + revelationCredits,
        credits_total:     planTotal,
        period_start:      period,
      });
    } else {
      await supabaseAdmin
        .from("bi_reveal_credits")
        .update({ credits_remaining: existing.credits_remaining + revelationCredits, updated_at: now })
        .eq("user_id", userId);
    }
  }

  logger.info({ userId, aiCredits, revelationCredits }, "creditUtils: one-time credits added");
}

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * Compute the ISO date (YYYY-MM-DD) for the start of the current billing period,
 * anchored to the user's subscription renewal day.
 * billingDay = null/undefined → 1st of month (free users).
 */
function currentPeriodStart(billingDay?: number | null): string {
  const now      = new Date();
  const todayDay = now.getUTCDate();
  const anchor   = billingDay && billingDay >= 1 && billingDay <= 31 ? billingDay : 1;
  const year     = now.getUTCFullYear();
  const month    = now.getUTCMonth();

  if (todayDay >= anchor) {
    const daysInMonth  = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const effectiveDay = Math.min(anchor, daysInMonth);
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(effectiveDay).padStart(2, "0")}`;
  } else {
    const prevMonth    = month === 0 ? 11 : month - 1;
    const prevYear     = month === 0 ? year - 1 : year;
    const daysInPrev   = new Date(Date.UTC(prevYear, prevMonth + 1, 0)).getUTCDate();
    const effectiveDay = Math.min(anchor, daysInPrev);
    return `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}-${String(effectiveDay).padStart(2, "0")}`;
  }
}

/** Fetch the billing anchor day for a user from their profile. Returns null for free users. */
async function getBillingDayForUser(userId: string): Promise<number | null> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("billing_day")
    .eq("id", userId)
    .maybeSingle() as { data: { billing_day: number | null } | null };
  return data?.billing_day ?? null;
}

// ── IA de Mercado Credit Pool ─────────────────────────────────────────────────
// Tabela: ai_ia_credits  |  credit_type: "market_ia"
// Pool independente dos créditos de busca (ai_search_credits) e revelação (bi_reveal_credits).

// Cotas mensais por plano (fallback quando plans.ia_credits não está configurado)
const IA_CREDITS_PER_PLAN: Record<string, number> = {
  gratuito:     0,
  free:         0,
  basico:       10,
  profissional: 10,
  professional:  10,
  premium:      10,
  empresa:      30,
  empresas:     30,
  business:     30,
  executivo:    80,
  exclusive:    80,
  exclusivo:    80,
};

const FREE_IA_PLANS = new Set(["free", "gratuito"]);
export const FREE_IA_MONTHLY_CREDITS = 0;

export function isFreeIaPlan(planId: string | null | undefined): boolean {
  return FREE_IA_PLANS.has((planId?.trim() || "free").toLowerCase());
}

/**
 * Returns the YYYY-MM period according to the São Paulo civil calendar.
 * This deliberately does not use the server's UTC month: the free quota
 * renews at midnight on the first day in America/Sao_Paulo.
 */
export function getSaoPauloIaPeriodKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  if (!year || !month) throw new Error("Unable to determine São Paulo billing period");
  return `${year}-${month}`;
}

export function currentIaPeriodStart(now = new Date()): string {
  return `${getSaoPauloIaPeriodKey(now)}-01T00:00:00-03:00`;
}

function storedPeriodKey(periodStart: unknown): string {
  const match = String(periodStart ?? "").match(/^(\d{4}-\d{2})/);
  return match?.[1] ?? "";
}

export function shouldResetFreeIaPeriod(periodStart: unknown, now = new Date()): boolean {
  const stored = storedPeriodKey(periodStart);
  return !!stored && stored < getSaoPauloIaPeriodKey(now);
}

export function resetIaMonthlyBalance(args: {
  currentRemaining: number;
  oneTimeCredits: number;
  monthlyCredits: number;
}): { credits_remaining: number; credits_total: number } {
  const oneTimeCredits = Math.max(0, args.oneTimeCredits);
  const monthlyCredits = Math.max(0, args.monthlyCredits);
  return {
    credits_remaining: oneTimeCredits + monthlyCredits,
    credits_total: monthlyCredits,
  };
}

export function getIaCreditsForPlan(planId: string, configuredCredits?: number | null): number {
  const normalizedPlanId = (planId || "free").toLowerCase();
  if (isFreeIaPlan(normalizedPlanId)) return FREE_IA_MONTHLY_CREDITS;
  if (typeof configuredCredits === "number") return configuredCredits;
  return IA_CREDITS_PER_PLAN[normalizedPlanId] ?? 3;
}

async function getIaPlanCreditsForUser(userId: string): Promise<number> {
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("plan")
    .eq("id", userId)
    .maybeSingle() as {
      data: { plan?: string | null } | null;
      error: { code?: string; message: string } | null;
    };
  if (profileError) throw new Error(`Failed to load IA credit plan: ${profileError.message}`);

  const planId = (profile?.plan ?? "free").toLowerCase();

  // Try plans table first
  const { data: planRows, error: planError } = await supabaseAdmin
    .from("plans")
    .select("id, ia_credits")
    .in("id", planLookupIds(planId)) as {
      data: { id: string; ia_credits?: number | null }[] | null;
      error: { code?: string; message: string } | null;
    };
  // Older production schemas may not have plans.ia_credits yet. Only that
  // known compatibility case may use the fallback; other DB failures must
  // fail the webhook so Stripe can retry.
  if (planError && planError.code !== "42703") {
    throw new Error(`Failed to load IA credit quota: ${planError.message}`);
  }
  const planRow = (planRows ?? []).find((row) => row.id === planId) ?? planRows?.[0];
  return getIaCreditsForPlan(planId, planRow?.ia_credits);
}

/**
 * Get or create the ai_ia_credits row for the user.
 * Applies period reset if needed.
 */
async function legacyGetOrCreateIaCredits(userId: string): Promise<{
  credits_remaining: number;
  credits_total: number;
  one_time_credits: number;
  has_one_time_cols: boolean;
}> {
  const { data: existing, error: existingError } = await supabaseAdmin
    .from("ai_ia_credits")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle() as {
      data: Record<string, any> | null;
      error: { message: string } | null;
    };
  if (existingError) throw new Error(`Failed to load IA credits: ${existingError.message}`);

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan, billing_day")
    .eq("id", userId)
    .maybeSingle() as { data: { plan?: string | null; billing_day?: number | null } | null };
  const planId = (profile?.plan ?? "free").toLowerCase();
  const periodStart = isFreeIaPlan(planId)
    ? currentIaPeriodStart()
    : currentPeriodStart(profile?.billing_day);

  if (!existing) {
    const total = await getIaPlanCreditsForUser(userId);
    const { error: createError } = await supabaseAdmin.from("ai_ia_credits").upsert({
      user_id:           userId,
      credits_remaining: total,
      credits_total:     total,
      period_start:      periodStart,
    }, { onConflict: "user_id", ignoreDuplicates: true });
    if (createError) throw new Error(`Failed to create IA credits: ${createError.message}`);

    // Another request can create the row at the same time. Always return the
    // persisted balance, not the optimistic values from this request.
    const { data: created, error: createdError } = await supabaseAdmin
      .from("ai_ia_credits")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle() as {
        data: Record<string, any> | null;
        error: { message: string } | null;
      };
    if (createdError) throw new Error(`Failed to confirm IA credits: ${createdError.message}`);
    if (created) {
      return {
        credits_remaining: created.credits_remaining,
        credits_total: created.credits_total,
        one_time_credits: Math.max(0, created.one_time_credits ?? 0),
        has_one_time_cols: "one_time_credits" in created,
      };
    }
    return { credits_remaining: total, credits_total: total, one_time_credits: 0, has_one_time_cols: false };
  }

  // Colunas de créditos avulsos podem ainda não existir (migração pendente)
  const hasOneTimeCols = "one_time_credits" in existing;
  // Before v143, purchased IA credits were not tracked separately. Preserve
  // the amount above the monthly total when the compatibility path is used.
  let oneTime = hasOneTimeCols
    ? Math.max(0, existing.one_time_credits ?? 0)
    : Math.max(0, (existing.credits_remaining ?? 0) - (existing.credits_total ?? 0));
  const expiresAt = existing.one_time_credits_expires_at as string | null | undefined;
  let remaining = existing.credits_remaining as number;

  // Expiração dos créditos avulsos (validade de 1 ano): mantém só a cota do plano
  if (hasOneTimeCols && oneTime > 0 && expiresAt && new Date(expiresAt) < new Date()) {
    remaining = Math.max(0, remaining - oneTime);
    oneTime = 0;
    await supabaseAdmin
      .from("ai_ia_credits")
      .update({ credits_remaining: remaining, one_time_credits: 0, one_time_credits_expires_at: null, updated_at: new Date().toISOString() } as any)
      .eq("user_id", userId);
    logger.info({ userId }, "creditUtils: one-time IA credits expired");
  }

  // Reset mensal: cota do plano + créditos avulsos não-expirados preservados
  const needsReset = isFreeIaPlan(planId)
    ? shouldResetFreeIaPeriod(existing.period_start)
    : existing.period_start < periodStart;
  if (needsReset) {
    const total = await getIaPlanCreditsForUser(userId);
    const newBalance = resetIaMonthlyBalance({
      currentRemaining: remaining,
      oneTimeCredits: oneTime,
      monthlyCredits: total,
    });
    const newRemaining = newBalance.credits_remaining;

    // v161 makes the São Paulo monthly renewal atomic. A stale read must never
    // overwrite a credit that another simultaneous chat has just consumed.
    if (isFreeIaPlan(planId)) {
      const { error: renewalRpcError } = await supabaseAdmin.rpc(
        "renew_free_ia_credits_for_period" as any,
        { p_user_id: userId, p_monthly_credits: total, p_period_start: periodStart },
      );
      if (!renewalRpcError) {
        const { data: renewed } = await supabaseAdmin
          .from("ai_ia_credits")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle() as { data: Record<string, any> | null };
        if (renewed) {
          const renewedHasOneTimeCols = "one_time_credits" in renewed;
          return {
            credits_remaining: renewed.credits_remaining,
            credits_total: renewed.credits_total,
            one_time_credits: renewedHasOneTimeCols
              ? Math.max(0, renewed.one_time_credits ?? 0)
              : Math.max(0, (renewed.credits_remaining ?? 0) - (renewed.credits_total ?? 0)),
            has_one_time_cols: renewedHasOneTimeCols,
          };
        }
      }
    }

    // Compatibility fallback for databases where v161 is not applied yet.
    // Production must apply v161 to receive the atomic rollover guarantee.
    await supabaseAdmin
      .from("ai_ia_credits")
      .update({ credits_remaining: newRemaining, credits_total: newBalance.credits_total, period_start: periodStart, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    return { credits_remaining: newRemaining, credits_total: newBalance.credits_total, one_time_credits: oneTime, has_one_time_cols: hasOneTimeCols };
  }

  return { credits_remaining: remaining, credits_total: existing.credits_total, one_time_credits: oneTime, has_one_time_cols: hasOneTimeCols };
}

export async function getOrCreateIaCredits(userId: string): Promise<{
  credits_remaining: number;
  credits_total: number;
  one_time_credits: number;
  has_one_time_cols: boolean;
}> {
  void legacyGetOrCreateIaCredits;
  const synchronized = await applyPlanChangeToAllCredits(userId);
  return {
    credits_remaining: synchronized.ia_remaining,
    credits_total: synchronized.ia_total,
    one_time_credits: synchronized.ia_one_time_credits,
    has_one_time_cols: true,
  };
}

/**
 * Consume 1 IA credit. Returns updated balances or ok:false if insufficient.
 */
export function buildMarketAiUsageLogRow(userId: string, sessionId: string): {
  user_id: string;
  credit_type: "market_ia";
  credits_used: 1;
  session_id: string;
} {
  if (!sessionId) {
    throw new Error("Market AI credit consumption requires a session_id");
  }
  return {
    user_id: userId,
    credit_type: "market_ia",
    credits_used: 1,
    session_id: sessionId,
  };
}

export interface MarketAiCommittedTurn {
  turn_id: string;
  user_id: string;
  session_id: string;
  plan_hash: string;
  answer: string;
  credits_remaining: number;
  credits_total: number;
  execution_plan: MarketAiExecutionPlan;
  receipt: MarketAiPaidTurnReceipt;
  created_at: string;
}

/**
 * Looks up an already committed paid turn without touching any data source.
 * The database function validates all four ownership/identity dimensions; a
 * missing row is intentionally represented as null so older deployments can
 * continue through the compatibility path until v184 is applied.
 */
export async function findCommittedMarketAiTurn(input: {
  userId: string;
  sessionId: string;
  turnId: string;
  planHash: string;
}): Promise<MarketAiCommittedTurn | null> {
  const { data, error } = await supabaseAdmin.rpc("find_market_ai_paid_turn_v1" as any, {
    p_user_id: input.userId,
    p_session_id: input.sessionId,
    p_turn_id: input.turnId,
    p_plan_hash: input.planHash,
  });
  if (error) {
    if (/does not exist|could not find the function|42883/i.test(error.message ?? "")) return null;
    throw new Error(`Failed to look up committed Market AI turn: ${error.message}`);
  }
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (typeof row.answer_content !== "string") return null;
  return {
    turn_id: String(row.turn_id),
    user_id: String(row.user_id),
    session_id: String(row.session_id),
    plan_hash: String(row.plan_hash),
    answer: row.answer_content,
    credits_remaining: Number(row.credits_remaining ?? 0),
    credits_total: Number(row.credits_total ?? 0),
    execution_plan: row.execution_plan as MarketAiExecutionPlan,
    receipt: row.receipt as MarketAiPaidTurnReceipt,
    created_at: String(row.created_at ?? ""),
  };
}

export async function consumeIaCredit(
  userId: string,
  sessionId: string,
  userContent: string,
  assistantContent: string,
  executionPlan: MarketAiExecutionPlan,
  receipt: MarketAiPaidTurnReceipt,
  companyId?: string,
): Promise<{
  ok: boolean;
  credits_remaining: number;
  credits_total: number;
  replayed_answer?: string;
}> {
  const usageRow = buildMarketAiUsageLogRow(userId, sessionId);
  if (
    (receipt.billing_policy === "data_returned"
      ? receipt.billing_validated !== true
      : !receipt.pre_ok || !receipt.post_ok)
    || !receipt.charged
    || receipt.plan_hash !== executionPlan.plan_hash
    || (receipt.confirmation_plan_hash != null
      && receipt.confirmation_plan_hash !== executionPlan.plan_hash)
    || (receipt.confirmation_required === true
      && receipt.confirmation_plan_hash !== executionPlan.plan_hash)
    || receipt.table_name !== executionPlan.table_name
    || receipt.question !== userContent
  ) {
    throw new Error("Market AI credit consumption requires an approved matching receipt");
  }
  const corporate = companyId ? await selectedCorporateAccess({
    header: (name: string) => name === "X-Company-Wallet-Id" ? companyId : undefined,
  } as any, userId) : null;
  const current = corporate?.ai ?? await getOrCreateIaCredits(userId);

  // The validated RPC decrements, records usage/messages, appends the approved
  // receipt and persists the immutable execution plan in one transaction.
  if (companyId && !corporate) await refreshGuestWalletIfPresent(userId, companyId);
  const rpcArgs = {
      p_actor_id: userId,
      p_company_id: companyId ?? null,
      p_session_id: sessionId,
      p_user_content: userContent,
      p_assistant_content: assistantContent,
      p_execution_plan: executionPlan,
      p_receipt: receipt,
  };
  const { data: atomicRemaining, error: atomicError } = await supabaseAdmin
    .rpc((corporate ? "commit_market_ai_corporate_v1" : receipt.billing_policy === "data_returned"
      ? "commit_market_ai_paid_turn_v7" : "commit_market_ai_paid_turn_v6") as any, rpcArgs);
  // Never fall back to v5: it can debit without identifying the paid message.

  if (!atomicError && (typeof atomicRemaining === "number" || (atomicRemaining && typeof atomicRemaining === "object"))) {
    const atomic = atomicRemaining as number | Record<string, unknown>;
    if (typeof atomic !== "number" && atomic.charged === false) {
      return {
        ok: false,
        credits_remaining: Number(atomic.credits_remaining ?? 0),
        credits_total: Number(atomic.credits_total ?? current.credits_total),
      };
    }
    const remaining = typeof atomic === "number"
      ? atomic
      : Number(atomic.credits_remaining ?? -1);
    if (remaining < 0) {
      return { ok: false, credits_remaining: 0, credits_total: current.credits_total };
    }
    if (typeof atomic === "number"
      || (atomic.replayed !== true && (
        atomic.turn_id !== receipt.turn_id
        || typeof atomic.assistant_message_id !== "string"
        || typeof atomic.usage_log_id !== "string"
      ))) {
      throw new Error("Market AI paid commit did not return a linked message and debit");
    }
    return {
      ok: true,
      credits_remaining: remaining,
      credits_total: typeof atomic === "number"
        ? current.credits_total
        : Number(atomic.credits_total ?? current.credits_total),
      ...(typeof atomic !== "number"
        && atomic.replayed === true
        && typeof atomic.answer_content === "string"
        ? { replayed_answer: atomic.answer_content }
        : {}),
    };
  }
  throw atomicError ?? new Error("commit_market_ai_paid_turn_v6 returned an invalid result");
}

/**
 * Add one-time (avulso) IA credits to the user's balance.
 * Does NOT change credits_total (quota) — additive on top of monthly balance.
 */
export async function addOneTimeIaCredits(userId: string, qty: number): Promise<void> {
  if (qty <= 0) return;
  // Garante que a linha existe e processa expiração/reset pendentes
  const current = await getOrCreateIaCredits(userId);

  // Preferência: RPC atômico (v143) — incremento sem corrida entre compras
  const { error: rpcErr } = await supabaseAdmin
    .rpc("grant_one_time_ia_credits" as any, { p_user_id: userId, p_qty: qty });

  if (!rpcErr) {
    logger.info({ userId, qty }, "creditUtils: one-time IA credits added (rpc)");
    return;
  }

  // Fallback (função/colunas ainda não criadas no banco)
  const expiresAt = new Date();
  expiresAt.setFullYear(expiresAt.getFullYear() + 1);
  const { error } = await supabaseAdmin
    .from("ai_ia_credits")
    .update({
      credits_remaining:           current.credits_remaining + qty,
      one_time_credits:            current.one_time_credits + qty,
      one_time_credits_expires_at: expiresAt.toISOString(),
      updated_at:                  new Date().toISOString(),
    } as any)
    .eq("user_id", userId);

  if (error && /one_time_credits/i.test(error.message ?? "")) {
    const { error: legacyErr } = await supabaseAdmin
      .from("ai_ia_credits")
      .update({ credits_remaining: current.credits_remaining + qty, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    if (legacyErr) {
      logger.error({ userId, error: legacyErr.message }, "creditUtils: failed to add one-time IA credits (legacy)");
      throw new Error(legacyErr.message);
    }
    logger.warn({ userId }, "creditUtils: one_time_credits columns missing — applied legacy balance update");
  } else if (error) {
    logger.error({ userId, error: error.message }, "creditUtils: failed to add one-time IA credits");
    throw new Error(error.message);
  }

  logger.info({ userId, qty }, "creditUtils: one-time IA credits added");
}

/**
 * Apply plan change to IA credits (mirrors applyPlanChangeToCredits for search pool).
 */
export async function applyPlanChangeToIaCredits(userId: string): Promise<void> {
  const newTotal = await getIaPlanCreditsForUser(userId);
  const current  = await getOrCreateIaCredits(userId);

  if (newTotal === current.credits_total) return;

  const oneTimeCredits = Math.max(0, current.one_time_credits);
  const monthlyRemaining = Math.max(0, current.credits_remaining - oneTimeCredits);
  let newMonthlyRemaining: number;
  if (newTotal > current.credits_total) {
    const delta = newTotal - current.credits_total;
    newMonthlyRemaining = Math.min(monthlyRemaining + delta, newTotal);
  } else {
    newMonthlyRemaining = Math.min(monthlyRemaining, newTotal);
  }
  const newRemaining = newMonthlyRemaining + oneTimeCredits;

  const { error: updateError } = await supabaseAdmin
    .from("ai_ia_credits")
    .update({ credits_remaining: newRemaining, credits_total: newTotal, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (updateError) throw new Error(`Failed to synchronize IA credits: ${updateError.message}`);

  logger.info({ userId, newTotal, newRemaining }, "creditUtils: IA credits adjusted on plan change");
}

/**
 * Synchronizes the single AI wallet shared by search and Market AI.
 * The legacy IA fields returned by the RPC mirror the canonical search wallet.
 */
export async function applyPlanChangeToAllCredits(userId: string): Promise<{
  search_remaining: number;
  search_total: number;
  ia_remaining: number;
  ia_total: number;
  ia_one_time_credits: number;
  search_period_start: string;
}> {
  const { data, error } = await supabaseAdmin.rpc("sync_paid_plan_ai_credits" as any, {
    p_user_id: userId,
  });
  if (error) throw new Error(`Failed to synchronize paid plan credit pools: ${error.message}`);
  const balances = data as {
    search_remaining: number;
    search_total: number;
    ia_remaining: number;
    ia_total: number;
    ia_one_time_credits: number;
    search_period_start: string;
  };
  logger.info({ userId, balances }, "creditUtils: paid plan credit pools synchronized");
  return balances;
}

// ─────────────────────────────────────────────────────────────────────────────

async function sendPlanChangePush(
  userId: string,
  newRemaining: number,
  previousRemaining: number,
  newTotal: number,
): Promise<void> {
  const diff = newRemaining - previousRemaining;
  let title: string;
  let body: string;

  if (diff > 0) {
    title = "✨ Créditos de IA atualizados!";
    body  = `Você ganhou +${diff} crédito${diff === 1 ? "" : "s"} de IA. Disponível agora: ${newRemaining}/${newTotal}.`;
  } else if (newRemaining === 0) {
    title = "Créditos de IA removidos";
    body  = "Seu plano atual não inclui busca por IA. Faça upgrade para ter acesso.";
  } else {
    const lost = Math.abs(diff);
    title = "Créditos de IA ajustados";
    body  = `${lost} crédito${lost === 1 ? "" : "s"} de IA removido${lost === 1 ? "" : "s"}. Você tem ${newRemaining}/${newTotal} disponíve${newRemaining === 1 ? "l" : "is"} este mês.`;
  }

  await sendPushToUser({
    userId,
    title,
    body,
    data: { type: "credits_updated", deepLink: "/(tabs)/mercado" },
  });
}
