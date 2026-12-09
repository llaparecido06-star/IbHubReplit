// Perfil, plano, preços e créditos do Stripe: usado pelas rotas e pelo webhook.
import { createSupabaseClient as createClient } from "./supabase.js";
import Stripe from "stripe";
import { type StripeAccount, dualStripeReady, subscriptionAccount, newPricePlanMap, customerColumn } from "./stripeAccounts.js";
import { type Request } from "express";
import { getCreditPurchaseEligibility } from "./planCheck.js";

export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;

const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export async function updateProfileOrThrow(userId: string, values: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabaseAdmin.from("profiles").update(values).eq("id", userId)
    .select("id").maybeSingle();
  if (error) throw new Error(`Failed to update subscription profile: ${error.message}`);
  if (!data || data.id !== userId) throw new Error("Subscription profile update was not confirmed.");
}

const LEGACY_STRIPE_PLAN_OPTIONS = [
  { id: "exclusive", name: "Exclusive", envKey: "STRIPE_PRICE_EXCLUSIVE" },
  { id: "business", name: "Business", envKey: "STRIPE_PRICE_BUSINESS" },
  { id: "premium", name: "Premium", envKey: "STRIPE_PRICE_PREMIUM" },
] as const;

const PLAN_ID_ALIASES: Record<string, string> = {
  basic: "basico",
  company: "empresa",
  executive: "executivo",
};

export function normalizePlanId(planId: string | null | undefined): string | null {
  if (!planId) return null;
  const normalized = planId.trim().toLowerCase();
  return PLAN_ID_ALIASES[normalized] ?? normalized;
}

export function hasSubscriptionEntitlement(status: Stripe.Subscription.Status): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

export async function getProfileSubscriptionState(userId: string): Promise<{
  subscriptionId: string | null;
  status: string | null;
  plan: string | null;
  account: StripeAccount;
  annualUntil: string | null;
}> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select(`stripe_subscription_id, stripe_subscription_status, plan, annual_plan_expires_at${dualStripeReady() ? ", stripe_subscription_account" : ""}`)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load current subscription state: ${error.message}`);
  const row = data as {
    stripe_subscription_id?: string | null;
    stripe_subscription_status?: string | null;
    plan?: string | null;
    stripe_subscription_account?: string | null;
    annual_plan_expires_at?: string | null;
  } | null;
  return {
    subscriptionId: row?.stripe_subscription_id ?? null,
    status: row?.stripe_subscription_status ?? null,
    plan: row?.plan ?? null,
    account: subscriptionAccount(row ?? {}),
    annualUntil: row?.annual_plan_expires_at ?? null,
  };
}

export function getLegacyStripePlanOptions() {
  return LEGACY_STRIPE_PLAN_OPTIONS
    .map((plan, index) => ({
      id: plan.id,
      name: plan.name,
      subtitle: "",
      price_cents: 0,
      sort_order: index,
      stripe_price_id: process.env[plan.envKey],
    }))
    .filter((plan): plan is Omit<typeof plan, "stripe_price_id"> & { stripe_price_id: string } =>
      typeof plan.stripe_price_id === "string" && plan.stripe_price_id.startsWith("price_"));
}

/**
 * Checkout creation is only an early gate. A subscription can change while a
 * payment is pending, so fulfillment must re-check immediately before balance
 * mutation. We deliberately leave the paid session unfulfilled for support to
 * resolve rather than granting a standalone credit entitlement.
 */
export async function canFulfillCreditPurchase(userId: string, sessionId: string, log: Request["log"]): Promise<boolean> {
  const eligibility = await getCreditPurchaseEligibility(userId);
  if (eligibility.eligible) return true;
  log.warn(
    { sessionId, userId, reason: eligibility.reason },
    "paid credit checkout not fulfilled because purchaser no longer has an eligible plan",
  );
  return false;
}

export async function fulfillCreditPurchase(
  sessionId: string,
  userId: string,
  aiCredits: number,
  revealCredits: number,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("fulfill_shared_ai_credit_purchase" as any, {
    p_checkout_session_id: sessionId,
    p_user_id: userId,
    p_ai_credits: aiCredits,
    p_reveal_credits: revealCredits,
  });
  if (error) throw new Error(`Failed to fulfill credit purchase: ${error.message}`);
  return data === true;
}

/** Fetch all plans that have a stripe_price_id set from the admin plan builder, returns map planId→priceId */
export async function fetchPlanPriceIds(): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  const { data, error } = await supabaseAdmin
    .from("plans")
    .select("id, stripe_price_id")
    .not("stripe_price_id", "is", null);
  if (error) throw new Error(`Failed to load Stripe plan prices: ${error.message}`);
  for (const row of (data ?? []) as { id: string; stripe_price_id: string | null }[]) {
    if (row.stripe_price_id) m.set(row.id, row.stripe_price_id);
  }
  // Older deployments store the three original plan prices in environment
  // variables rather than in the plan builder. Keep them usable until the
  // builder is populated, but never mix them with configured DB plans.
  if (m.size === 0) {
    for (const plan of getLegacyStripePlanOptions()) m.set(plan.id, plan.stripe_price_id);
  }
  return m;
}

/**
 * Reverse map from Stripe price ID → internal plan name.
 * Used by webhooks to identify which plan a payment was for.
 */
export async function buildPriceToplanMap(account: StripeAccount = "legacy"): Promise<Map<string, string>> {
  if (account === "new") return newPricePlanMap();
  const planPrices = await fetchPlanPriceIds();
  const m = new Map<string, string>();
  for (const [planId, priceId] of planPrices) {
    m.set(priceId, normalizePlanId(planId) ?? planId);
  }
  // Historical annual recurring and one-time purchases stay in the old account.
  const { data, error } = await supabaseAdmin.from("plans")
    .select("id,stripe_price_id_annual_recurring,stripe_price_id_annual_onetime");
  if (error) throw new Error("Could not resolve historical Stripe prices.");
  for (const row of data ?? []) {
    for (const price of [row.stripe_price_id_annual_recurring, row.stripe_price_id_annual_onetime]) {
      if (price) m.set(price, normalizePlanId(row.id) ?? row.id);
    }
  }
  return m;
}

/**
 * Safely extract current_period_end from a Stripe subscription.
 * In API versions >= 2024-09-30, the field moved from the subscription root
 * to each subscription item. We try both locations and return null if neither
 * is a valid unix timestamp, avoiding RangeError in Date.toISOString().
 */
export function getPeriodEnd(sub: Stripe.Subscription): string | null {
  // New location (per-item) — preferred in API 2024-09-30+
  const fromItem = (sub.items?.data?.[0] as any)?.current_period_end;
  // Legacy root field — still present in some API versions
  const fromRoot = (sub as any).current_period_end;
  const ts = typeof fromItem === "number" ? fromItem : typeof fromRoot === "number" ? fromRoot : null;
  if (!ts || !isFinite(ts)) return null;
  return new Date(ts * 1000).toISOString();
}

/**
 * Extract the billing anchor day-of-month (1–31) from a Stripe subscription.
 * Uses billing_cycle_anchor (unix timestamp) which Stripe preserves across upgrades.
 * Falls back to current_period_start if anchor is absent.
 * Returns null if neither field is available (safe — callers default to 1st of month).
 */
export function getBillingDay(sub: Stripe.Subscription): number | null {
  const anchor = (sub as any).billing_cycle_anchor as number | undefined;
  const ts = typeof anchor === "number" && isFinite(anchor) ? anchor : null;
  if (!ts) return null;
  // Use UTC date — consistent with how Stripe stores timestamps
  return new Date(ts * 1000).getUTCDate();
}

export function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const legacy = (invoice as any).subscription;
  const current = (invoice as any).parent?.subscription_details?.subscription;
  const value = current ?? legacy;
  if (typeof value === "string") return value;
  if (value && typeof value.id === "string") return value.id;
  return null;
}

/**
 * Determine the plan from a Stripe subscription's price items.
 *
 * Priority:
 *   1. Subscription item price IDs (always current after portal upgrade/downgrade)
 *   2. metadata.plan (fallback only if no price match found — catches custom/one-off prices)
 *
 * Returns null if neither resolves to a known plan.
 */
export function resolvePlanFromSubscription(
  sub: Stripe.Subscription,
  priceToplan: Map<string, string>,
  account: StripeAccount = "legacy",
): string | null {
  // Primary: inspect subscription items — always reflects latest plan after portal changes
  for (const item of sub.items.data) {
    const plan = priceToplan.get(item.price.id);
    if (plan) return plan;
  }
  // Fallback: metadata (set at checkout; may be stale after portal plan change)
  return account === "legacy" ? normalizePlanId(sub.metadata?.plan) : null;
}

/**
 * Resolve user ID from metadata (primary) or by looking up stripe_customer_id (fallback).
 * This handles manually-created subscriptions that lack the supabase_user_id metadata.
 */
export async function resolveUserId(
  userIdFromMeta: string | undefined,
  customerId: string | undefined,
  account: StripeAccount = "legacy",
): Promise<string | null> {
  if (!customerId) return null;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq(customerColumn(account), customerId)
    .maybeSingle();
  if (error) throw new Error(`Failed to resolve Stripe customer: ${error.message}`);
  const matched = (data as { id: string } | null)?.id ?? null;
  // Metadata cannot take ownership of another customer's purchased event.
  if (matched && userIdFromMeta && matched !== userIdFromMeta) throw new Error("Stripe customer ownership mismatch.");
  return matched;
}
