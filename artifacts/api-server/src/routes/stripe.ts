import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import Stripe from "stripe";
import { captureOmieSale } from "../lib/omieAutomation.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { GetStripeSalesCatalogResponse } from "@workspace/api-zod";
import { applyPlanChangeToAllCredits } from "../lib/creditUtils.js";
import { getCreditPurchaseEligibility } from "../lib/planCheck.js";
import { getStripeCheckoutMode } from "../lib/stripeCheckoutMode.js";
import {
  customerColumn, dualStripeReady, newPricePlanMap, NEW_STRIPE_PRICES,
  portalConfiguration, salesStripeAccount, stripeClient, subscriptionAccount,
  validateNewPrice, verifyStripeWebhook, type StripeAccount,
  verifyNewStripeIdentity,
} from "../lib/stripeAccounts.js";
import { claimStripeEvent, createReservedStripeCheckout, finishStripeEvent } from "../lib/stripeCheckoutReservation.js";
import { LaunchOfferError, prepareLaunchOffer, LAUNCH_OFFER_END } from "../lib/launchOffer.js";
import { parseLaunchReferral, resolveLaunchAttribution, recordLaunchInvoice, recordLaunchRefund } from "../lib/launchAttribution.js";
import { validateBody } from "../middlewares/validate.js";
import {
  enqueueSubscriptionActivatedEmail,
  enqueueSubscriptionCancelledEmail,
  enqueueSubscriptionPaymentFailedEmail,
} from "../lib/subscriptionEmail.js";
import { isPaidOnboardingCheckout } from "../lib/subscriptionOnboarding.js";

const router: IRouter = Router();

// Public, non-personal price metadata only. Checkout still authenticates and
// verifies the actual price/account at the provider before creating a session.
router.get("/stripe/sales-catalog", (_req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  try {
    const account = salesStripeAccount();
    res.json(GetStripeSalesCatalogResponse.parse({
      account,
      plans: account === "new" ? Object.entries(NEW_STRIPE_PRICES).map(([id, p]) => ({
        id, monthlyPriceId: p.monthly, monthlyCents: p.cents,
        annualPriceId: p.annual, annualCents: p.annualCents,
      })) : [],
    }));
  } catch {
    res.status(503).json({ error: "Não foi possível confirmar as condições de pagamento. Tente novamente." });
  }
});

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function updateProfileOrThrow(userId: string, values: Record<string, unknown>): Promise<void> {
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

function normalizePlanId(planId: string | null | undefined): string | null {
  if (!planId) return null;
  const normalized = planId.trim().toLowerCase();
  return PLAN_ID_ALIASES[normalized] ?? normalized;
}

function hasSubscriptionEntitlement(status: Stripe.Subscription.Status): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

async function getProfileSubscriptionState(userId: string): Promise<{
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

async function assertNoExistingStripePurchase(userId: string): Promise<void> {
  const { data, error } = await supabaseAdmin.from("profiles")
    .select("stripe_customer_id,stripe_new_customer_id,annual_plan_expires_at")
    .eq("id", userId).maybeSingle();
  if (error || !data) throw new Error("Não foi possível verificar assinaturas anteriores.");
  if (data.annual_plan_expires_at && Date.parse(data.annual_plan_expires_at) > Date.now()) {
    throw new LaunchOfferError("Já existe uma contratação anual vigente.", 409);
  }
  for (const [account, customerId] of [
    ["legacy", data.stripe_customer_id],
    ["new", data.stripe_new_customer_id],
  ] as const) {
    if (!customerId) continue;
    const subscriptions = await stripeClient(account).subscriptions.list({
      customer: customerId, status: "all", limit: 100,
    });
    if (subscriptions.has_more || subscriptions.data.some(s =>
      ["active","trialing","past_due","unpaid","paused","incomplete"].includes(s.status))) {
      throw new LaunchOfferError("Já existe uma assinatura ou contratação em andamento. Gerencie-a antes de contratar outra.", 409);
    }
  }
}

function getLegacyStripePlanOptions() {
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
async function canFulfillCreditPurchase(userId: string, sessionId: string, log: Request["log"]): Promise<boolean> {
  const eligibility = await getCreditPurchaseEligibility(userId);
  if (eligibility.eligible) return true;
  log.warn(
    { sessionId, userId, reason: eligibility.reason },
    "paid credit checkout not fulfilled because purchaser no longer has an eligible plan",
  );
  return false;
}

async function fulfillCreditPurchase(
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
async function fetchPlanPriceIds(): Promise<Map<string, string>> {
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
async function buildPriceToplanMap(account: StripeAccount = "legacy"): Promise<Map<string, string>> {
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
function getPeriodEnd(sub: Stripe.Subscription): string | null {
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
function getBillingDay(sub: Stripe.Subscription): number | null {
  const anchor = (sub as any).billing_cycle_anchor as number | undefined;
  const ts = typeof anchor === "number" && isFinite(anchor) ? anchor : null;
  if (!ts) return null;
  // Use UTC date — consistent with how Stripe stores timestamps
  return new Date(ts * 1000).getUTCDate();
}

function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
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
function resolvePlanFromSubscription(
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

// ─── Allowed return URL hosts (security: prevent open-redirect) ───────────────
const ALLOWED_HOSTS: string[] = (() => {
  const webBase = process.env.WEB_BASE_URL ?? "";
  const hosts: string[] = [];
  try {
    if (webBase) hosts.push(new URL(webBase).hostname);
  } catch { /* ignore */ }
  return hosts;
})();

function isAllowedReturnUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const { hostname } = new URL(url);
    return ALLOWED_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

function getStripe(): Stripe {
  return stripeClient("legacy");
}

/** Resolve authenticated user ID from Bearer token */
async function getUserId(req: Request, res: Response): Promise<string | null> {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing Authorization header" });
    return null;
  }
  const { data, error } = await supabaseAnon.auth.getUser(auth.slice(7));
  if (error || !data?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  return data.user.id;
}

/** Profile row shape returned from Supabase select */
interface ProfileRow {
  stripe_customer_id: string | null;
  stripe_new_customer_id?: string | null;
  full_name: string | null;
}

/**
 * Resolve user ID from metadata (primary) or by looking up stripe_customer_id (fallback).
 * This handles manually-created subscriptions that lack the supabase_user_id metadata.
 */
async function resolveUserId(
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

/** Get or create a Stripe customer for a user */
async function getOrCreateCustomer(stripe: Stripe, userId: string, email: string | null, account: StripeAccount = "legacy"): Promise<string> {
  const column = customerColumn(account);
  const { data } = await supabaseAdmin
    .from("profiles")
    .select(`${column}, full_name`)
    .eq("id", userId)
    .maybeSingle();

  const profile = data as ProfileRow | null;

  const existingId = profile?.[column as keyof ProfileRow] as string | null | undefined;
  if (existingId) {
    // Verify the customer exists in the current Stripe mode (test vs live).
    // A customer created in test mode will fail with "No such customer" when
    // the live-mode key is used (and vice-versa). In that case, clear the
    // stale ID and fall through to create a fresh one in the correct mode.
    try {
      const existing = await stripe.customers.retrieve(existingId);
      if (!(existing as Stripe.DeletedCustomer).deleted) {
        return existingId;
      }
      // Customer was deleted in Stripe — clear it and create a new one
    } catch (err: unknown) {
      if (!(err instanceof Stripe.errors.StripeError) || err.code !== "resource_missing") throw err;
      // Never delete the reference: it may belong to the other merchant.
    }
    throw new Error("Cliente da conta Stripe não encontrado; requer conciliação antes de comprar.");
  }

  const customer = await stripe.customers.create({
    email: email ?? undefined,
    name: profile?.full_name ?? undefined,
    metadata: { supabase_user_id: userId },
  }, { idempotencyKey: `ibhub-customer:${account}:${userId}` });

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("profiles").update({ [column]: customer.id }).eq("id", userId)
    .is(column, null).select("id").maybeSingle();
  if (updateError) throw updateError;
  if (!updated) {
    const { data: current, error } = await supabaseAdmin.from("profiles").select(column).eq("id", userId).single();
    if (error || (current as Record<string, string | null> | null)?.[column] !== customer.id) throw new Error("Conflito de cliente Stripe; requer conciliação.");
  }

  return customer.id;
}

// ─── POST /stripe/upgrade-subscription ───────────────────────────────────────
/**
 * Upgrade (or downgrade) an active Stripe subscription to a new plan.
 *
 * Uses proration so the customer is charged only the difference for the
 * remaining days of the current billing cycle, and the full new-plan price
 * starting from the next renewal date (which is always anchored to the
 * original subscription creation day).
 *
 * Requires:
 *   - The user must already have an active Stripe subscription (stripe_subscription_id on their profile).
 *   - The target plan must have a stripe_price_id configured in the plans table.
 *
 * Body: { plan: string }   — target plan ID (e.g. "premium")
 */
router.post("/stripe/upgrade-subscription", async (req: Request, res: Response) => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  const { plan } = req.body as { plan?: string };
  if (!plan) {
    res.status(400).json({ error: "Plano não informado." });
    return;
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    res.status(503).json({ error: "Pagamentos ainda não configurados." });
    return;
  }

  // Load user's current subscription ID and the target plan's price ID
  const [profileRes, planPrices] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("stripe_subscription_id")
      .eq("id", userId)
      .maybeSingle(),
    fetchPlanPriceIds(),
  ]);

  const subscriptionId = (profileRes.data as { stripe_subscription_id: string | null } | null)
    ?.stripe_subscription_id;

  if (!subscriptionId) {
    res.status(400).json({
      error: "Nenhuma assinatura ativa encontrada. Use o checkout para contratar um plano.",
    });
    return;
  }

  const accountForUpgrade = dualStripeReady() ? (await getProfileSubscriptionState(userId)).account : "legacy";
  const priceId = accountForUpgrade === "new" ? NEW_STRIPE_PRICES[normalizePlanId(plan) ?? ""]?.monthly : planPrices.get(plan);
  if (!priceId || !priceId.startsWith("price_")) {
    res.status(503).json({
      error: `Price ID não configurado para o plano "${plan}". Configure no Plan Builder.`,
    });
    return;
  }

  try {
    const current = await getProfileSubscriptionState(userId);
    const account = current.account;
    const stripe = stripeClient(account);
    if (account === "new") {
      await verifyNewStripeIdentity(stripe);
      const expected = NEW_STRIPE_PRICES[normalizePlanId(plan) ?? ""];
      if (!expected) throw new Error("Plano não configurado na nova conta.");
      await validateNewPrice(stripe, normalizePlanId(plan)!, "monthly");
    }

    // Retrieve current subscription to find the item ID to replace
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const { data: identity } = await supabaseAdmin.from("profiles")
      .select(customerColumn(account)).eq("id", userId).single();
    const subscriptionCustomer = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    if (!identity || (identity as Record<string, string | null>)[customerColumn(account)] !== subscriptionCustomer) {
      res.status(409).json({ error: "Assinatura não pertence a este cliente Stripe." }); return;
    }

    if (subscription.status === "canceled") {
      res.status(400).json({
        error: "A assinatura está cancelada. Use o checkout para contratar um novo plano.",
      });
      return;
    }

    const itemId = subscription.items.data[0]?.id;
    if (!itemId) {
      res.status(400).json({ error: "Não foi possível identificar o item da assinatura." });
      return;
    }
    if (subscription.items.data[0].price.id === priceId) {
      res.json({ ok: true, plan, subscription_id: subscription.id, status: subscription.status,
        current_period_end: getPeriodEnd(subscription) });
      return;
    }

    // Update subscription with proration:
    // - 'create_prorations' charges/credits the difference for the current period
    // - The billing_cycle_anchor is preserved (renewal stays on the original day)
    const updated = await stripe.subscriptions.update(subscriptionId, {
      items: [{ id: itemId, price: account === "new" ? NEW_STRIPE_PRICES[normalizePlanId(plan)!].monthly : priceId }],
      proration_behavior: "create_prorations",
      metadata: { supabase_user_id: userId, plan },
    }, { idempotencyKey: `ibhub-upgrade:${account}:${userId}:${subscriptionId}:${plan}:${Math.floor(Date.now()/1_800_000)}` });

    req.log.info({ userId, plan, subscriptionId, status: updated.status }, "Subscription upgraded with proration");

    res.json({
      ok: true,
      plan,
      subscription_id: updated.id,
      status: updated.status,
      current_period_end: getPeriodEnd(updated),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao atualizar assinatura";
    res.status(500).json({ error: message });
  }
});

// ─── POST /stripe/create-checkout-session ─────────────────────────────────────
router.post("/stripe/create-checkout-session", async (req: Request, res: Response) => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  const { plan, successUrl, cancelUrl, launchOffer, referralCode, referralCoupon } = req.body as {
    plan?: string;
    successUrl?: string;
    cancelUrl?: string;
    launchOffer?: boolean;
    referralCode?: unknown;
    referralCoupon?: unknown;
  };

  if (launchOffer !== undefined && typeof launchOffer !== "boolean") {
    res.status(400).json({ error: "Oferta inválida." });
    return;
  }
  if (!plan) {
    res.status(400).json({ error: "Plano não informado." });
    return;
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    res.status(503).json({ error: "Pagamentos ainda não configurados. Contate o suporte." });
    return;
  }

  let account: StripeAccount;
  try { account = salesStripeAccount(); } catch {
    res.status(503).json({ error: "Nova conta de pagamentos ainda não liberada." }); return;
  }
  const planPrices = account === "new"
    ? new Map(Object.entries(NEW_STRIPE_PRICES).map(([id, p]) => [id, p.monthly]))
    : await fetchPlanPriceIds();
  const priceId = planPrices.get(plan);
  if (!priceId || !priceId.startsWith("price_")) {
    res.status(503).json({
      error: `Configuração incompleta: nenhum Stripe Price ID configurado para o plano "${plan}". ` +
             `Abra o Plan Builder, edite o plano e cole o Price ID (começa com "price_") no campo Stripe Price ID.`
    });
    return;
  }

  // Detect test/live mode mismatch
  const secretKey = process.env[account === "new" ? "STRIPE_NEW_SECRET_KEY" : "STRIPE_SECRET_KEY"]!;
  const isTestKey = secretKey.startsWith("sk_test_");
  const isTestPrice = priceId.includes("_test_");
  if (isTestKey && !isTestPrice) {
    res.status(503).json({
      error: `Conflito de ambiente: STRIPE_SECRET_KEY está em modo teste (sk_test_) mas o price ID "${priceId}" não é de teste. Configure ambos no mesmo ambiente.`
    });
    return;
  }
  if (!isTestKey && isTestPrice) {
    res.status(503).json({
      error: `Conflito de ambiente: STRIPE_SECRET_KEY está em modo live mas o price ID "${priceId}" é de teste. Configure ambos no mesmo ambiente.`
    });
    return;
  }

  const webBase = process.env.WEB_BASE_URL ?? "";
  const defaultSuccess = `${webBase}/assinar/sucesso?plano=${plan}`;
  const defaultCancel  = `${webBase}/assinar/cancelado?plano=${plan}`;

  // Security: only allow return URLs pointing to our own domain
  const resolvedSuccess = (successUrl && isAllowedReturnUrl(successUrl)) ? successUrl : defaultSuccess;
  const resolvedCancel  = (cancelUrl  && isAllowedReturnUrl(cancelUrl))  ? cancelUrl  : defaultCancel;

  try {
    parseLaunchReferral(referralCode);
    parseLaunchReferral(referralCoupon, true);
    const stripe = stripeClient(account);
    if (account === "new") {
      await verifyNewStripeIdentity(stripe);
      const current = await getProfileSubscriptionState(userId);
      if ((current.subscriptionId && (!current.status || ["active","trialing","past_due","unpaid","paused","incomplete"].includes(current.status)))
        || (current.annualUntil && Date.parse(current.annualUntil) > Date.now())) {
        res.status(409).json({ error: "Você já possui uma assinatura. Gerencie-a antes de contratar outra." }); return;
      }
      await assertNoExistingStripePurchase(userId);
      await validateNewPrice(stripe, plan, "monthly");
    }

    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authData?.user?.email ?? null;

    const attribution = account === "new"
      ? await resolveLaunchAttribution(supabaseAdmin, { email, referralCode, referralCoupon })
      : { metadata: {}, promotionCode: undefined };
    const customerId = await getOrCreateCustomer(stripe, userId, email, account);

    let offer: Awaited<ReturnType<typeof prepareLaunchOffer>> | undefined;
    if (launchOffer || referralCoupon || (attribution.promotionCode && Date.now() < LAUNCH_OFFER_END)) {
      const { data: catalog, error: catalogError } = await supabaseAdmin.from("plans")
        .select("price_cents, is_active, stripe_price_id").eq("id", plan).single();
      if (catalogError || !catalog || (account === "legacy" && catalog.stripe_price_id !== priceId)) {
        throw new LaunchOfferError("Não foi possível confirmar o plano da oferta.", 503);
      }
      offer = await prepareLaunchOffer({
        stripe, plan, customerId, catalog: { ...catalog, stripe_price_id: priceId },
        subscription: await getProfileSubscriptionState(userId),
        promotionCode: attribution.promotionCode,
      });
    }

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: resolvedSuccess,
      cancel_url:  resolvedCancel,
      metadata: { supabase_user_id: userId, plan, ...offer?.metadata, ...attribution.metadata },
      subscription_data: {
        metadata: { supabase_user_id: userId, plan, ...offer?.metadata, ...attribution.metadata },
      },
      ...(offer ? { discounts: offer.discounts } : { allow_promotion_codes: true }),
      locale: "pt-BR",
      ui_mode: "hosted_page",
      billing_address_collection: "auto",
      automatic_tax: { enabled: false },
      payment_method_collection: "always",
      submit_type: "auto",
      tax_id_collection: { enabled: true, required: "if_supported" },
      phone_number_collection: { enabled: true },
      name_collection: { individual: { enabled: true }, business: { enabled: true } },
      saved_payment_method_options: { payment_method_save: "enabled" },
      integration_identifier: "hosted_web_0001",
      origin_context: "web",
      // Stripe rejects required consent unless this account has a terms URL.
      ...(process.env.STRIPE_CHECKOUT_TERMS_READY === "true"
        ? { consent_collection: { terms_of_service: "required" as const } }
        : {}),
      customer_update: { address: "auto", name: "auto" },
      // Omit payment_method_types to let Stripe show all enabled methods
      // including card, Pix, and boleto (configured per-product in Stripe Dashboard)
    };
    const session = account === "new"
      ? await createReservedStripeCheckout(supabaseAdmin, stripe, account, userId,
          `monthly:${plan}:${offer ? "launch" : "regular"}:${createHash("sha256").update(JSON.stringify(attribution)).digest("hex").slice(0, 12)}`, sessionParams)
      : await stripe.checkout.sessions.create(sessionParams, offer ? {
      idempotencyKey: createHash("sha256")
        .update(`launch_2026:${userId}:${plan}:${priceId}:${Math.floor(Date.now() / 1_800_000)}`)
        .digest("hex"),
    } : undefined);

    res.json({ url: session.url });
  } catch (err: unknown) {
    if (err instanceof LaunchOfferError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Erro ao criar sessão de checkout";
    res.status(500).json({ error: message });
  }
});

// ─── POST /stripe/create-annual-checkout-session ─────────────────────────────
router.post("/stripe/create-annual-checkout-session", async (req: Request, res: Response) => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  const { planId, mode, successUrl, cancelUrl, referralCode } = req.body as {
    planId?: string;
    mode?: "onetime" | "recurring";
    successUrl?: string;
    cancelUrl?: string;
    referralCode?: unknown;
  };

  if (!planId) {
    res.status(400).json({ error: "planId não informado." });
    return;
  }
  if (mode !== "onetime" && mode !== "recurring") {
    res.status(400).json({ error: "mode deve ser 'onetime' ou 'recurring'." });
    return;
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    res.status(503).json({ error: "Pagamentos ainda não configurados. Contate o suporte." });
    return;
  }

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("id, stripe_price_id_annual_onetime, stripe_price_id_annual_recurring")
    .eq("id", planId)
    .maybeSingle();

  const planData = planRow as {
    id: string;
    stripe_price_id_annual_onetime: string | null;
    stripe_price_id_annual_recurring: string | null;
  } | null;

  let account: StripeAccount;
  try { account = salesStripeAccount(); } catch {
    res.status(503).json({ error: "Nova conta de pagamentos ainda não liberada." }); return;
  }
  if (account === "new" && mode === "onetime") {
    res.status(503).json({ error: "Pagamento único anual não configurado na nova conta. Nenhum pagamento foi iniciado." }); return;
  }
  const priceId = account === "new" ? NEW_STRIPE_PRICES[planId]?.annual : mode === "onetime"
    ? planData?.stripe_price_id_annual_onetime
    : planData?.stripe_price_id_annual_recurring;

  if (!priceId || !priceId.startsWith("price_")) {
    const label = mode === "onetime" ? "único anual" : "recorrente anual";
    res.status(503).json({
      error: `Price ID ${label} não configurado para o plano "${planId}". Configure no Plan Builder.`,
    });
    return;
  }

  const webBase        = process.env.WEB_BASE_URL ?? "";
  const defaultSuccess = `${webBase}/assinar/sucesso?plano=${planId}&ciclo=anual`;
  const defaultCancel  = `${webBase}/assinar?plano=${planId}&ciclo=anual`;
  const resolvedSuccess = (successUrl && isAllowedReturnUrl(successUrl)) ? successUrl : defaultSuccess;
  const resolvedCancel  = (cancelUrl  && isAllowedReturnUrl(cancelUrl))  ? cancelUrl  : defaultCancel;

  try {
    const stripe = stripeClient(account);
    if (account === "new") {
      await verifyNewStripeIdentity(stripe);
      const current = await getProfileSubscriptionState(userId);
      if ((current.subscriptionId && (!current.status || ["active","trialing","past_due","unpaid","paused","incomplete"].includes(current.status)))
        || (current.annualUntil && Date.parse(current.annualUntil) > Date.now())) {
        res.status(409).json({ error: "Você já possui uma assinatura." }); return;
      }
      await assertNoExistingStripePurchase(userId);
    }
    const stripePrice = account === "new" ? await validateNewPrice(stripe, planId, "annual") : await stripe.prices.retrieve(priceId);
    const checkoutMode = getStripeCheckoutMode(stripePrice);
    const configuredCheckoutMode = mode === "recurring" ? "subscription" : "payment";

    if (checkoutMode !== configuredCheckoutMode) {
      req.log.warn(
        { planId, priceId, configuredMode: mode, checkoutMode },
        "annual checkout mode normalized from Stripe price type",
      );
    }

    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authData?.user?.email ?? null;
    const attribution = account === "new"
      ? await resolveLaunchAttribution(supabaseAdmin, { email, referralCode })
      : { metadata: {} };
    const customerId = await getOrCreateCustomer(stripe, userId, email, account);

    let session: Stripe.Checkout.Session;

    if (checkoutMode === "payment") {
      const params: Stripe.Checkout.SessionCreateParams = {
        customer: customerId,
        mode: "payment",
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: resolvedSuccess,
        cancel_url:  resolvedCancel,
        metadata: { supabase_user_id: userId, plan: planId, annual_mode: "onetime" },
        allow_promotion_codes: true,
        locale: "pt-BR",
        ui_mode: "hosted_page",
        billing_address_collection: "auto",
        automatic_tax: { enabled: false },
        submit_type: "auto",
        tax_id_collection: { enabled: true, required: "if_supported" },
        phone_number_collection: { enabled: true },
        name_collection: { individual: { enabled: true }, business: { enabled: true } },
        saved_payment_method_options: { payment_method_save: "enabled" },
        integration_identifier: "hosted_web_0001",
        origin_context: "web",
        ...(process.env.STRIPE_CHECKOUT_TERMS_READY === "true"
          ? { consent_collection: { terms_of_service: "required" as const } }
          : {}),
        customer_update: { address: "auto", name: "auto" },
      };
      session = await stripe.checkout.sessions.create(params);
    } else {
      const params: Stripe.Checkout.SessionCreateParams = {
        customer: customerId,
        mode: "subscription",
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: resolvedSuccess,
        cancel_url:  resolvedCancel,
        metadata: { supabase_user_id: userId, plan: planId, annual_mode: "recurring", ...attribution.metadata },
        subscription_data: { metadata: { supabase_user_id: userId, plan: planId, annual_mode: "recurring", ...attribution.metadata } },
        allow_promotion_codes: true,
        locale: "pt-BR",
        ui_mode: "hosted_page",
        billing_address_collection: "auto",
        automatic_tax: { enabled: false },
        payment_method_collection: "always",
        submit_type: "auto",
        tax_id_collection: { enabled: true, required: "if_supported" },
        phone_number_collection: { enabled: true },
        name_collection: { individual: { enabled: true }, business: { enabled: true } },
        saved_payment_method_options: { payment_method_save: "enabled" },
        integration_identifier: "hosted_web_0001",
        origin_context: "web",
        ...(process.env.STRIPE_CHECKOUT_TERMS_READY === "true"
          ? { consent_collection: { terms_of_service: "required" as const } }
          : {}),
        customer_update: { address: "auto", name: "auto" },
      };
      session = account === "new"
        ? await createReservedStripeCheckout(supabaseAdmin, stripe, account, userId, `annual:${planId}`, params)
        : await stripe.checkout.sessions.create(params);
    }

    res.json({ url: session.url });
  } catch (err: unknown) {
    if (err instanceof LaunchOfferError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Erro ao criar sessão de checkout anual";
    res.status(500).json({ error: message });
  }
});

// ─── POST /stripe/create-portal-session ──────────────────────────────────────
router.post("/stripe/create-portal-session", async (req: Request, res: Response) => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  if (!process.env.STRIPE_SECRET_KEY) {
    res.status(503).json({ error: "Pagamentos ainda não configurados. Contate o suporte." });
    return;
  }

  const webBase = process.env.WEB_BASE_URL ?? "";

  try {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select(dualStripeReady() ? "stripe_customer_id,stripe_new_customer_id,stripe_subscription_account" : "stripe_customer_id")
      .eq("id", userId)
      .maybeSingle();

    const row = data as Record<string, string | null> | null;
    const account = row?.stripe_subscription_account === "new"
      || (!row?.stripe_subscription_account && row?.stripe_new_customer_id && !row?.stripe_customer_id)
      ? "new" : subscriptionAccount((row ?? {}) as { stripe_subscription_account?: string | null });
    const customerId = row?.[customerColumn(account)];
    if (!customerId) {
      res.status(400).json({ error: "Nenhuma assinatura encontrada para este usuário." });
      return;
    }

    const session = await stripeClient(account).billingPortal.sessions.create({
      customer: customerId,
      configuration: portalConfiguration(account),
      return_url: `${webBase}/minha-conta`,
    });

    res.json({ url: session.url });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao abrir portal de assinatura";
    res.status(500).json({ error: message });
  }
});

// ─── GET /stripe/credit-packages ─────────────────────────────────────────────
router.get("/stripe/credit-packages", async (_req: Request, res: Response) => {
  const { data, error } = await supabaseAdmin
    .from("credit_packages")
    .select("id, label, ai_credits, revelation_credits, ia_credits, price_brl, sort_order")
    .eq("active", true)
    .order("sort_order", { ascending: true });
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json(data ?? []);
});

// ─── GET /stripe/credit-purchase-eligibility ──────────────────────────────────
// Clients use this immediately before offering a payment flow. The checkout
// endpoint below repeats the same check, which remains the security boundary.
router.get("/stripe/credit-purchase-eligibility", async (req: Request, res: Response) => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  // Subscription state can change immediately after checkout/webhooks; never
  // serve a browser's stale entitlement or stale plan options here.
  res.set("Cache-Control", "private, no-store");
  const eligibility = await getCreditPurchaseEligibility(userId);
  const { data, error } = await supabaseAdmin
    .from("plans")
    .select("id, name, subtitle, price_cents")
    .eq("is_active", true)
    .gt("price_cents", 0)
    .not("stripe_price_id", "is", null)
    .order("sort_order", { ascending: true });
  if (error) req.log.warn({ error }, "Unable to load paid plans for credit purchase eligibility");
  const plans = !error && data && data.length > 0
    ? data
    : getLegacyStripePlanOptions().map(({ stripe_price_id: _stripePriceId, ...plan }) => plan);

  res.json({ ...eligibility, plans });
});

// ─── POST /stripe/create-credit-checkout-session ──────────────────────────────
const CreditCheckoutSchema = z.object({
  packageId:  z.string().min(1, "packageId é obrigatório"),
  successUrl: z.string().url().optional(),
  cancelUrl:  z.string().url().optional(),
});

router.post(
  "/stripe/create-credit-checkout-session",
  validateBody(CreditCheckoutSchema),
  async (req: Request, res: Response) => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  const { packageId, successUrl, cancelUrl } = req.body as z.infer<typeof CreditCheckoutSchema>;

  const eligibility = await getCreditPurchaseEligibility(userId);
  if (!eligibility.eligible) {
    const error = eligibility.reason === "past_due"
      ? "Regularize o pagamento da sua assinatura antes de comprar créditos adicionais."
      : "A compra de créditos adicionais exige um plano ativo.";
    res.status(403).json({
      error,
      code: "CREDIT_PURCHASE_REQUIRES_PLAN",
      reason: eligibility.reason,
    });
    return;
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    res.status(503).json({ error: "Pagamentos ainda não configurados. Contate o suporte." });
    return;
  }

  const { data: pkg, error: pkgErr } = await supabaseAdmin
    .from("credit_packages")
    .select("id, label, ai_credits, revelation_credits, ia_credits, price_brl")
    .eq("id", packageId)
    .eq("active", true)
    .maybeSingle() as {
      data: { id: string; label: string; ai_credits: number; revelation_credits: number; ia_credits: number; price_brl: number } | null;
      error: unknown;
    };

  if (pkgErr || !pkg) {
    res.status(404).json({ error: "Pacote de créditos não encontrado ou inativo." });
    return;
  }

  const webBase = process.env.WEB_BASE_URL ?? "";
  const resolvedSuccess = (successUrl && isAllowedReturnUrl(successUrl))
    ? successUrl
    : `${webBase}/mercado?creditos=comprado`;
  const resolvedCancel  = (cancelUrl  && isAllowedReturnUrl(cancelUrl))
    ? cancelUrl
    : `${webBase}/mercado`;

  try {
    // A new pack is a new sale, not a change to the old recurring subscription.
    const account = salesStripeAccount();
    const stripe = stripeClient(account);
    if (account === "new") await verifyNewStripeIdentity(stripe);
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authData?.user?.email ?? null;
    const customerId = await getOrCreateCustomer(stripe, userId, email, account);

    const params: Stripe.Checkout.SessionCreateParams = {
      customer: customerId,
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "brl",
            unit_amount: pkg.price_brl,
            product_data: {
              name: pkg.label,
              description: [
                (pkg.ia_credits ?? 0) > 0 ? `${pkg.ia_credits} créditos IA de Mercado` : null,
                pkg.ai_credits > 0 ? `${pkg.ai_credits} créditos de Busca IA` : null,
                pkg.revelation_credits > 0 ? `${pkg.revelation_credits} créditos de Revelação` : null,
              ].filter(Boolean).join(" + ") || pkg.label,
            },
          },
        },
      ],
      success_url: resolvedSuccess,
      cancel_url:  resolvedCancel,
      metadata: {
        supabase_user_id:    userId,
        credit_package_id:   pkg.id,
        ia_credits:          String(pkg.ia_credits ?? 0),
        ai_credits:          String(pkg.ai_credits),
        revelation_credits:  String(pkg.revelation_credits),
      },
      locale: "pt-BR",
      ui_mode: "hosted_page",
      billing_address_collection: "auto",
      automatic_tax: { enabled: false },
      allow_promotion_codes: true,
      submit_type: "auto",
      tax_id_collection: { enabled: true, required: "if_supported" },
      phone_number_collection: { enabled: true },
      name_collection: { individual: { enabled: true }, business: { enabled: true } },
      saved_payment_method_options: { payment_method_save: "enabled" },
      integration_identifier: "hosted_web_0001",
      origin_context: "web",
      ...(process.env.STRIPE_CHECKOUT_TERMS_READY === "true"
        ? { consent_collection: { terms_of_service: "required" as const } }
        : {}),
      customer_update: { address: "auto", name: "auto" },
    };
    const session = account === "new"
      ? await createReservedStripeCheckout(supabaseAdmin, stripe, account, userId, `credits:${pkg.id}`, params)
      : await stripe.checkout.sessions.create(params);

    res.json({ url: session.url });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao criar sessão de checkout";
    res.status(500).json({ error: message });
  }
});

// ─── POST /stripe/webhook ─────────────────────────────────────────────────────
router.post("/stripe/webhook", async (req: Request, res: Response) => {
  const sig = req.headers["stripe-signature"];
  if (!sig || typeof sig !== "string") {
    res.status(400).json({ error: "Missing stripe-signature header" });
    return;
  }

  let verified: ReturnType<typeof verifyStripeWebhook>;
  try {
    verified = verifyStripeWebhook(req.body as Buffer, sig);
  } catch {
    res.status(400).json({ error: "Webhook signature verification failed" });
    return;
  }
  const { account, stripe, event } = verified;
  // Finance is a separate durable outbox, never an Omie call or a benefits prerequisite.
  const journalFinance = async () => {
    try { await captureOmieSale(account, event); return true; }
    catch {
      req.log.warn({ account, eventType: event.type }, "Financial journal unavailable; benefits processing is independent");
      return false;
    }
  };
  let lease: { token: string; duplicate: boolean } | null = null;

  try {
    if (dualStripeReady()) {
      const object = event.data.object as unknown as { customer?: string | { id: string } | null; metadata?: { supabase_user_id?: string } };
      const customerId = typeof object.customer === "string" ? object.customer : object.customer?.id;
      // Provider-authenticated customer is authoritative; metadata cannot substitute it.
      const targetUser = await resolveUserId(object.metadata?.supabase_user_id, customerId, account);
      if (targetUser) {
        lease = await claimStripeEvent(supabaseAdmin, account, event.id, targetUser);
        if (lease.duplicate) {
          if (!await journalFinance()) { res.status(503).json({ error: "Financial journal pending provider retry" }); return; }
          res.json({ received: true }); return;
        }
      } else if (["checkout.session.completed", "checkout.session.async_payment_succeeded",
        "customer.subscription.updated", "customer.subscription.deleted", "invoice.payment_failed"].includes(event.type)) {
        throw new Error("Stripe customer not linked; retry after reconciliation.");
      }
    }
    switch (event.type) {
      case "invoice.paid": {
        await recordLaunchInvoice({
          stripe, db: supabaseAdmin, account, invoiceId: (event.data.object as Stripe.Invoice).id,
          resolveOwner: (userId, customerId) => resolveUserId(userId, customerId, account),
          resolvePlan: sub => resolvePlanFromSubscription(sub, newPricePlanMap(), account),
        });
        const invoice = event.data.object as Stripe.Invoice;
        // A paid first invoice also covers delayed subscription payments.
        // Renewals, prorations, zero-value invoices and credit packs do not
        // trigger onboarding. No benefit or balance is changed in this branch.
        if (invoice.status === "paid" && invoice.amount_paid > 0
          && invoice.billing_reason === "subscription_create") {
          const subId = getInvoiceSubscriptionId(invoice);
          if (!subId) break;
          const sub = await stripe.subscriptions.retrieve(subId, { expand: ["items.data.price"] });
          if (sub.status !== "active") break;
          const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
          const userId = await resolveUserId(sub.metadata?.supabase_user_id, customerId, account);
          if (!userId) break;
          const current = await getProfileSubscriptionState(userId);
          if (current.subscriptionId && (current.subscriptionId !== sub.id || current.account !== account)) break;
          const plan = resolvePlanFromSubscription(sub, await buildPriceToplanMap(account), account);
          if (!plan) throw new Error("Paid invoice onboarding requires a known plan");
          if (current.subscriptionId !== sub.id || current.status !== "active" || current.plan !== plan) {
            // Retry this authenticated event after the activation event lands;
            // never tell a customer their benefits are ready before they are.
            throw new Error("Paid invoice onboarding is awaiting benefit activation");
          }
          await enqueueSubscriptionActivatedEmail({
            userId, planId: plan,
            billingCycle: sub.items.data[0]?.price.recurring?.interval === "year" ? "anual" : "mensal",
            provider: "stripe", activationKey: `stripe:${sub.id}:${plan}`, paymentConfirmed: true,
          });
        }
        break;
      }
      case "charge.refunded": {
        await recordLaunchRefund(stripe, supabaseAdmin, account, (event.data.object as Stripe.Charge).id);
        break;
      }
      // Non-financial provider events allow a delivery probe without customers,
      // payments, subscription changes or credit writes.
      case "billing_portal.configuration.created":
      case "billing_portal.configuration.updated": {
        const object = event.data.object as unknown as { object?: string };
        if (object.object !== "billing_portal.configuration") {
          throw new Error("Invalid Stripe portal configuration snapshot.");
        }
        req.log.info({
          account, eventType: event.type, diagnosticEventId: event.id,
          checkoutAccount: salesStripeAccount(),
          apiVersion: event.api_version, liveMode: event.livemode,
          objectType: object.object, signatureVerified: true,
        }, "Stripe nonfinancial webhook delivery verified");
        break;
      }
      case "checkout.session.completed": {
        const sess   = event.data.object as Stripe.Checkout.Session;
        const custId = typeof sess.customer === "string" ? sess.customer : undefined;
        const userId = await resolveUserId(sess.metadata?.supabase_user_id, custId, account);
        if (!userId) break;

        // ── One-time credit purchase ──────────────────────────────────────────
        if (sess.metadata?.credit_package_id) {
          // Require confirmed payment before granting credits
          if (sess.payment_status !== "paid") {
            req.log.warn({ sessionId: sess.id, payment_status: sess.payment_status },
              "credit checkout session not yet paid — deferring to async_payment_succeeded");
            break;
          }

          if (!await canFulfillCreditPurchase(userId, sess.id, req.log)) break;

          const iaCredits         = parseInt(sess.metadata.ia_credits         ?? "0", 10);
          const aiCredits         = parseInt(sess.metadata.ai_credits         ?? "0", 10);
          const revelationCredits = parseInt(sess.metadata.revelation_credits ?? "0", 10);
          const unifiedAiCredits = Math.max(iaCredits, aiCredits);
          if (!await fulfillCreditPurchase(sess.id, userId, unifiedAiCredits, revelationCredits)) {
            req.log.info({ sessionId: sess.id }, "credit purchase already processed — skipping duplicate webhook");
            break;
          }
          req.log.info({ sessionId: sess.id, userId, iaCredits, aiCredits, revelationCredits }, "one-time credits granted");
          break;
        }

        // ── One-time annual payment ───────────────────────────────────────────
        if (sess.metadata?.annual_mode === "onetime") {
          if (sess.payment_status !== "paid") break;
          const plan = normalizePlanId(sess.metadata?.plan);
          if (plan) {
            const current = await getProfileSubscriptionState(userId);
            if (current.subscriptionId && ["active","trialing","past_due"].includes(current.status ?? "")) break;
            const expiresAt = new Date(sess.created * 1000);
            expiresAt.setFullYear(expiresAt.getFullYear() + 1);
            await updateProfileOrThrow(userId, {
              annual_plan:            plan,
              annual_plan_expires_at: expiresAt.toISOString(),
              ...(dualStripeReady() ? { stripe_annual_account: account } : {}),
              plan,
            });
            await applyPlanChangeToAllCredits(userId);
            await enqueueSubscriptionActivatedEmail({
              userId,
              planId: plan,
              billingCycle: "anual",
              provider: "stripe",
              activationKey: `stripe-annual:${sess.id}:${plan}`,
              paymentConfirmed: true,
            });
            req.log.info({ userId, plan }, "all credit pools synchronized after annual payment");
          }
          break;
        }

        // ── Subscription checkout ─────────────────────────────────────────────
        if (sess.subscription) {
          const priceToplan = await buildPriceToplanMap(account);
          // Expand items so we can resolve plan from price IDs (portal upgrades have no metadata)
          const sub  = await stripe.subscriptions.retrieve(sess.subscription as string, {
            expand: ["items.data.price"],
          });
          if (!hasSubscriptionEntitlement(sub.status)) {
            req.log.warn(
              { userId, subscriptionId: sub.id, status: sub.status, paymentStatus: sess.payment_status },
              "subscription checkout completed without an active entitlement",
            );
            break;
          }
          const current = await getProfileSubscriptionState(userId);
          if (current.subscriptionId && current.subscriptionId !== sub.id
            && ["active","trialing","past_due"].includes(current.status ?? "")) {
            req.log.warn({ account, status: sub.status }, "different active subscription owns this profile");
            break;
          }
          const plan      = resolvePlanFromSubscription(sub, priceToplan, account);
          if (!plan) {
            throw new Error("Unknown subscription price; no benefit granted");
          }
          const periodEnd = getPeriodEnd(sub);
          const billingDay = getBillingDay(sub);
          const update: Record<string, unknown> = {
            stripe_subscription_id:     sub.id,
            stripe_subscription_status: sub.status,
            ...(dualStripeReady() ? { stripe_subscription_account: account } : {}),
            ...(periodEnd   ? { stripe_current_period_end: periodEnd } : {}),
            ...(billingDay  ? { billing_day: billingDay }               : {}),
          };
          if (plan) update.plan = plan;
          await updateProfileOrThrow(userId, update);
          // Adjust AI credits immediately so the user doesn't wait for next month's reset
            if (plan) {
              await applyPlanChangeToAllCredits(userId);
              if (isPaidOnboardingCheckout(sess, sub)) await enqueueSubscriptionActivatedEmail({
                userId,
                planId: plan,
                billingCycle: sess.metadata?.annual_mode === "recurring" ? "anual" : "mensal",
                provider: "stripe",
                activationKey: `stripe:${sub.id}:${plan}`,
                paymentConfirmed: true,
              });
              req.log.info({ userId, plan }, "all credit pools synchronized after subscription checkout");
            }
        }
        break;
      }

      // Delayed payment methods (e.g. boleto) complete asynchronously — same credit logic
      case "checkout.session.async_payment_succeeded": {
        const sess   = event.data.object as Stripe.Checkout.Session;
        const custId = typeof sess.customer === "string" ? sess.customer : undefined;
        const userId = await resolveUserId(sess.metadata?.supabase_user_id, custId, account);
        if (!userId) break;

        if (sess.metadata?.credit_package_id) {
          if (!await canFulfillCreditPurchase(userId, sess.id, req.log)) break;

          const iaCredits         = parseInt(sess.metadata.ia_credits         ?? "0", 10);
          const aiCredits         = parseInt(sess.metadata.ai_credits         ?? "0", 10);
          const revelationCredits = parseInt(sess.metadata.revelation_credits ?? "0", 10);
          const unifiedAiCredits = Math.max(iaCredits, aiCredits);
          if (!await fulfillCreditPurchase(sess.id, userId, unifiedAiCredits, revelationCredits)) {
            req.log.info({ sessionId: sess.id }, "async credit purchase already processed — skipping");
            break;
          }
          req.log.info({ sessionId: sess.id, userId, iaCredits, aiCredits, revelationCredits }, "async one-time credits granted");
        } else if (sess.metadata?.annual_mode === "onetime" && sess.payment_status === "paid") {
          const plan = normalizePlanId(sess.metadata?.plan);
          if (!plan) break;
          const current = await getProfileSubscriptionState(userId);
          if (current.subscriptionId && ["active","trialing","past_due"].includes(current.status ?? "")) break;
          const expiresAt = new Date(sess.created * 1000);
          expiresAt.setFullYear(expiresAt.getFullYear() + 1);
          await updateProfileOrThrow(userId, {
            annual_plan: plan, annual_plan_expires_at: expiresAt.toISOString(), plan,
            ...(dualStripeReady() ? { stripe_annual_account: account } : {}),
          });
          await applyPlanChangeToAllCredits(userId);
          await enqueueSubscriptionActivatedEmail({
            userId, planId: plan, billingCycle: "anual", provider: "stripe",
            activationKey: `stripe-annual:${sess.id}:${plan}`,
            paymentConfirmed: true,
          });
        }
        break;
      }

      case "customer.subscription.updated": {
        const sub         = event.data.object as Stripe.Subscription;
        const custId      = typeof sub.customer === "string" ? sub.customer : undefined;
        const userId      = await resolveUserId(sub.metadata?.supabase_user_id, custId, account);
        const priceToplan = await buildPriceToplanMap(account);
        const plan        = resolvePlanFromSubscription(sub, priceToplan, account);
        if (userId) {
          const current = await getProfileSubscriptionState(userId);
          if (current.subscriptionId && (current.subscriptionId !== sub.id || current.account !== account)) {
            // Do not let another account's old event supersede the active owner.
            break;
          }
          // Out-of-order webhooks must not roll an entitlement back.
          const live = await stripe.subscriptions.retrieve(sub.id, { expand: ["items.data.price"] });
          if (live.status !== sub.status || live.items.data[0]?.price.id !== sub.items.data[0]?.price.id) break;
          const incomingEntitled = hasSubscriptionEntitlement(sub.status);
          const currentEntitled = current.status === "active"
            || current.status === "trialing"
            || current.status === "past_due";
          if (
            current.subscriptionId
            && current.subscriptionId !== sub.id
            && currentEntitled
            && !incomingEntitled
          ) {
            req.log.warn(
              {
                userId,
                ignoredSubscriptionId: sub.id,
                ignoredStatus: sub.status,
                activeSubscriptionId: current.subscriptionId,
              },
              "ignored stale inactive subscription update because another subscription is active",
            );
            break;
          }
          const periodEnd  = getPeriodEnd(live);
          const billingDay = getBillingDay(live);
          if (incomingEntitled && !plan) throw new Error("Unknown subscription price; no benefit changed");
          const update: Record<string, unknown> = {
            stripe_subscription_id:     sub.id,
            stripe_subscription_status: sub.status,
            ...(dualStripeReady() ? { stripe_subscription_account: account } : {}),
            ...(periodEnd  ? { stripe_current_period_end: periodEnd } : {}),
            ...(billingDay ? { billing_day: billingDay }               : {}),
          };
          if (incomingEntitled && plan) {
            update.plan = plan;
          } else {
            update.plan = "gratuito";
          }
          await updateProfileOrThrow(userId, update);
          // Adjust AI credits immediately on upgrade or downgrade
          if ((incomingEntitled && plan) || !incomingEntitled) {
            await applyPlanChangeToAllCredits(userId);
            req.log.info(
              { userId, plan: incomingEntitled ? plan : "gratuito", status: sub.status },
              "all credit pools synchronized after subscription update",
            );
          }
          if (sub.cancel_at_period_end) {
            const cancelledPlan = plan ?? current.plan;
            if (cancelledPlan && cancelledPlan !== "gratuito") {
              await enqueueSubscriptionCancelledEmail({
                userId,
                planId: cancelledPlan,
                accessUntil: periodEnd,
                provider: "stripe",
                cancellationKey: `stripe:${sub.id}:${periodEnd ?? "scheduled"}`,
              });
            }
          }
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub    = event.data.object as Stripe.Subscription;
        const custId = typeof sub.customer === "string" ? sub.customer : undefined;
        const userId = await resolveUserId(sub.metadata?.supabase_user_id, custId, account);
        if (userId) {
          const current = await getProfileSubscriptionState(userId);
          if (current.subscriptionId !== sub.id || current.account !== account) {
            req.log.warn(
              {
                userId,
                ignoredSubscriptionId: sub.id,
                activeSubscriptionId: current.subscriptionId,
              },
              "ignored deletion of a non-current subscription",
            );
            break;
          }
          const live = await stripe.subscriptions.retrieve(sub.id);
          if (hasSubscriptionEntitlement(live.status)) break;
          const periodEnd = getPeriodEnd(live);
          await updateProfileOrThrow(userId, {
            plan: current.annualUntil && Date.parse(current.annualUntil) > Date.now() ? current.plan : "gratuito",
            stripe_subscription_status: "canceled",
            ...(periodEnd ? { stripe_current_period_end: periodEnd } : {}),
          });
          // Revert credits to the free plan allocation
           await applyPlanChangeToAllCredits(userId);
           const cancelledPlan = normalizePlanId(sub.metadata?.plan) ?? current.plan;
           if (cancelledPlan && cancelledPlan !== "gratuito") {
             await enqueueSubscriptionCancelledEmail({
               userId,
               planId: cancelledPlan,
               accessUntil: periodEnd,
               provider: "stripe",
               cancellationKey: `stripe:${sub.id}:${periodEnd ?? "ended"}`,
             });
           }
           req.log.info({ userId }, "all credit pools synchronized after subscription cancellation");
        }
        break;
      }

      case "invoice.payment_failed": {
        const inv      = event.data.object as Stripe.Invoice;
        const custId   = typeof inv.customer === "string" ? inv.customer : undefined;
        const userId   = await resolveUserId(undefined, custId, account);
        if (userId) {
          const current = await getProfileSubscriptionState(userId);
          const failedSubscriptionId = getInvoiceSubscriptionId(inv);
          if (!failedSubscriptionId || failedSubscriptionId !== current.subscriptionId || current.account !== account) {
            req.log.warn(
              {
                userId,
                ignoredSubscriptionId: failedSubscriptionId,
                activeSubscriptionId: current.subscriptionId,
              },
              "ignored failed invoice from a non-current subscription",
            );
            break;
          }
          const live = await stripe.subscriptions.retrieve(failedSubscriptionId);
          if (live.status !== "past_due") break;
          await updateProfileOrThrow(userId, { stripe_subscription_status: "past_due" });
          if (current.plan && current.plan !== "gratuito") {
            const paymentUrl = typeof (inv as any).hosted_invoice_url === "string"
              ? (inv as any).hosted_invoice_url
              : null;
            await enqueueSubscriptionPaymentFailedEmail({
              userId,
              planId: current.plan,
              paymentUrl,
              failureKey: `stripe:${inv.id}`,
            });
          }
        } else if (custId) {
          throw new Error(`Could not resolve profile for failed invoice customer ${custId}`);
        }
        break;
      }
    }
    if (lease && !lease.duplicate) await finishStripeEvent(supabaseAdmin, account, event.id, lease.token, true);
  } catch (err: unknown) {
    if (lease && !lease.duplicate) {
      try { await finishStripeEvent(supabaseAdmin, account, event.id, lease.token, false); } catch { /* lease times out and can retry */ }
    }
    req.log.error({
      account, eventType: event.type,
      errorType: err instanceof Error ? err.name : "unknown",
    }, "Stripe webhook processing failed; provider will retry");
    // A captured payment can still require financial identity review while
    // benefits await repair. Journal failure never replaces the original retry.
    await journalFinance();
    res.status(500).json({ error: "Webhook handler error" });
    return;
  }

  if (!await journalFinance()) {
    res.status(503).json({ error: "Financial journal pending provider retry" }); return;
  }
  res.json({ received: true });
});

// ─── GET /stripe/config-check (dev diagnostic) ───────────────────────────────
router.get("/stripe/config-check", async (_req: Request, res: Response) => {
  const secretKey = process.env.STRIPE_SECRET_KEY ?? "";
  const mode = secretKey.startsWith("sk_test_") ? "test" : secretKey.startsWith("sk_live_") ? "live" : "unknown";

  const planPrices = await fetchPlanPriceIds();
  const result: Record<string, { configured: boolean; valid_format: boolean; source: string; prefix: string }> = {};

  for (const [planId, priceId] of planPrices) {
    result[planId] = {
      configured: true,
      valid_format: priceId.startsWith("price_"),
      source: "plan_builder",
      prefix: priceId.slice(0, 14) + "…",
    };
  }

  // List all env var NAMES (not values) that contain "STRIPE" — helps debug production
  const stripeEnvKeys = Object.keys(process.env).filter(k => k.toUpperCase().includes("STRIPE"));

  res.json({
    stripe_key_configured: secretKey.length > 0,
    stripe_key_mode: mode,
    stripe_env_keys_present: stripeEnvKeys,
    prices: result,
  });
});

export default router;
