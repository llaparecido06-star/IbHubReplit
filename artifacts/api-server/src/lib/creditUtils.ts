/**
 * creditUtils.ts
 *
 * Shared helpers for managing AI search credits across plan changes.
 * Used by wineImports (monthly reset) and stripe webhook (immediate plan upgrade).
 */

import { createClient } from "@supabase/supabase-js";
import { sendPushToUser } from "./pushUtils.js";
import { logger } from "./logger.js";

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const CREDITS_FALLBACK: Record<string, number> = {
  gratuito:     0,
  free:         0,
  profissional: 3,
  basico:       3,
  premium:      3,
  empresa:      10,
  empresas:     10,
  business:     10,
  executivo:    25,
  exclusive:    25,
};

const REVEAL_CREDITS_FALLBACK: Record<string, number> = {
  gratuito: 0, free: 0, basico: 0, profissional: 0,
  premium: 3, empresa: 5, empresas: 5, business: 5,
  executivo: 15, exclusive: 15,
};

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
  if (override != null) return override;
  const planId = (profile?.plan ?? "free").toLowerCase();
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

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("ai_search_credits")
    .eq("id", planId)
    .maybeSingle();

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
    const { data: existing } = await supabaseAdmin
      .from("ai_search_credits")
      .select("credits_remaining, credits_total")
      .eq("user_id", userId)
      .maybeSingle() as { data: { credits_remaining: number; credits_total: number } | null };

    if (!existing) {
      const planTotal = await getPlanCreditsForUser(userId);
      await supabaseAdmin.from("ai_search_credits").insert({
        user_id:           userId,
        credits_remaining: planTotal + aiCredits,
        credits_total:     planTotal,
        period_start:      currentPeriodStart(billingDay),
      });
    } else {
      await supabaseAdmin
        .from("ai_search_credits")
        .update({ credits_remaining: existing.credits_remaining + aiCredits, updated_at: now })
        .eq("user_id", userId);
    }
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
  gratuito:     5,
  free:         5,
  basico:       10,
  profissional: 10,
  premium:      10,
  empresa:      30,
  empresas:     30,
  business:     30,
  executivo:    80,
  exclusive:    80,
};

async function getIaPlanCreditsForUser(userId: string): Promise<number> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan")
    .eq("id", userId)
    .maybeSingle() as { data: { plan?: string | null } | null };

  const planId = (profile?.plan ?? "free").toLowerCase();

  // Try plans table first
  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("ia_credits")
    .eq("id", planId)
    .maybeSingle() as { data: { ia_credits?: number | null } | null };

  if (typeof planRow?.ia_credits === "number") return planRow.ia_credits;
  return IA_CREDITS_PER_PLAN[planId] ?? 3;
}

/**
 * Get or create the ai_ia_credits row for the user.
 * Applies period reset if needed.
 */
export async function getOrCreateIaCredits(userId: string): Promise<{
  credits_remaining: number;
  credits_total: number;
  one_time_credits: number;
  has_one_time_cols: boolean;
}> {
  const { data: existing } = await supabaseAdmin
    .from("ai_ia_credits")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle() as { data: Record<string, any> | null };

  const billingDay = await getBillingDayForUser(userId);
  const periodStart = currentPeriodStart(billingDay);

  if (!existing) {
    const total = await getIaPlanCreditsForUser(userId);
    await supabaseAdmin.from("ai_ia_credits").insert({
      user_id:           userId,
      credits_remaining: total,
      credits_total:     total,
      period_start:      periodStart,
    });
    return { credits_remaining: total, credits_total: total, one_time_credits: 0, has_one_time_cols: false };
  }

  // Colunas de créditos avulsos podem ainda não existir (migração pendente)
  const hasOneTimeCols = "one_time_credits" in existing;
  let oneTime = hasOneTimeCols ? (existing.one_time_credits ?? 0) : 0;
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
  if (existing.period_start < periodStart) {
    const total = await getIaPlanCreditsForUser(userId);
    const newRemaining = total + oneTime;
    await supabaseAdmin
      .from("ai_ia_credits")
      .update({ credits_remaining: newRemaining, credits_total: total, period_start: periodStart, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    return { credits_remaining: newRemaining, credits_total: total, one_time_credits: oneTime, has_one_time_cols: hasOneTimeCols };
  }

  return { credits_remaining: remaining, credits_total: existing.credits_total, one_time_credits: oneTime, has_one_time_cols: hasOneTimeCols };
}

/**
 * Consume 1 IA credit. Returns updated balances or ok:false if insufficient.
 */
export async function consumeIaCredit(userId: string): Promise<{
  ok: boolean;
  credits_remaining: number;
  credits_total: number;
}> {
  const current = await getOrCreateIaCredits(userId);
  if (current.credits_remaining <= 0) {
    return { ok: false, credits_remaining: 0, credits_total: current.credits_total };
  }
  let newRemaining = current.credits_remaining - 1;

  // Preferência: RPC atômico (v143) — evita corrida entre chats simultâneos
  const { data: rpcRemaining, error: rpcErr } = await supabaseAdmin
    .rpc("consume_ia_credit" as any, { p_user_id: userId });

  if (!rpcErr && typeof rpcRemaining === "number") {
    if (rpcRemaining < 0) {
      return { ok: false, credits_remaining: 0, credits_total: current.credits_total };
    }
    newRemaining = rpcRemaining;
  } else {
    // Fallback (função ainda não criada no banco): leitura-modificação-escrita
    const update: Record<string, unknown> = { credits_remaining: newRemaining, updated_at: new Date().toISOString() };
    // A cota mensal é consumida primeiro; avulsos só diminuem quando o saldo cai abaixo deles
    if (current.has_one_time_cols && current.one_time_credits > newRemaining) {
      update.one_time_credits = newRemaining;
    }
    await supabaseAdmin
      .from("ai_ia_credits")
      .update(update as any)
      .eq("user_id", userId);
  }
  // Fire-and-forget usage log (constraint allows 'market_ia' since v90)
  void supabaseAdmin
    .from("ai_credit_usage_log" as any)
    .insert({ user_id: userId, credit_type: "market_ia" })
    .then(({ error }) => {
      if (error) logger.warn({ error: error.message }, "creditUtils: failed to log market_ia usage");
    });
  return { ok: true, credits_remaining: newRemaining, credits_total: current.credits_total };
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

  let newRemaining: number;
  if (newTotal > current.credits_total) {
    const delta = newTotal - current.credits_total;
    newRemaining = Math.min(current.credits_remaining + delta, newTotal);
  } else {
    newRemaining = Math.min(current.credits_remaining, newTotal);
  }

  await supabaseAdmin
    .from("ai_ia_credits")
    .update({ credits_remaining: newRemaining, credits_total: newTotal, updated_at: new Date().toISOString() })
    .eq("user_id", userId);

  logger.info({ userId, newTotal, newRemaining }, "creditUtils: IA credits adjusted on plan change");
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
