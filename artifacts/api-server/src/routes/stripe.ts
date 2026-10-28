import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import Stripe from "stripe";
import { createHash } from "node:crypto";
import { PROVIDER_TIMEOUTS_MS } from "../lib/providerTimeouts.js";
import { z } from "zod";
import { applyPlanChangeToAllCredits } from "../lib/creditUtils.js";
import { getCreditPurchaseEligibility } from "../lib/planCheck.js";
import { getStripeCheckoutMode } from "../lib/stripeCheckoutMode.js";
import { LaunchOfferError, prepareLaunchOffer } from "../lib/launchOffer.js";
import { validateBody } from "../middlewares/validate.js";
import {
  enqueueSubscriptionActivatedEmail,
  enqueueSubscriptionCancelledEmail,
  enqueueSubscriptionPaymentFailedEmail,
} from "../lib/subscriptionEmail.js";

const router: IRouter = Router();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function updateProfileOrThrow(userId: string, values: Record<string, unknown>): Promise<void> {
  const { error } = await supabaseAdmin.from("profiles").update(values).eq("id", userId);
  if (error) throw new Error(`Failed to update subscription profile: ${error.message}`);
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

const STRIPE_PORTAL_CONFIGURATION_ID =
  process.env.STRIPE_PORTAL_CONFIGURATION_ID ?? "bpc_1U98rSHyY0Uat4N41SLL8r82";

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
}> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("stripe_subscription_id, stripe_subscription_status, plan")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load current subscription state: ${error.message}`);
  const row = data as {
    stripe_subscription_id?: string | null;
    stripe_subscription_status?: string | null;
    plan?: string | null;
  } | null;
  return {
    subscriptionId: row?.stripe_subscription_id ?? null,
    status: row?.stripe_subscription_status ?? null,
    plan: row?.plan ?? null,
  };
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
async function buildPriceToplanMap(): Promise<Map<string, string>> {
  const planPrices = await fetchPlanPriceIds();
  const m = new Map<string, string>();
  for (const [planId, priceId] of planPrices) {
    m.set(priceId, normalizePlanId(planId) ?? planId);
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
): string | null {
  // Primary: inspect subscription items — always reflects latest plan after portal changes
  for (const item of sub.items.data) {
    const plan = priceToplan.get(item.price.id);
    if (plan) return plan;
  }
  // Fallback: metadata (set at checkout; may be stale after portal plan change)
  return normalizePlanId(sub.metadata?.plan);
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
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY not configured");
  return new Stripe(key, { apiVersion: "2026-03-25.dahlia", timeout: PROVIDER_TIMEOUTS_MS.stripe });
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
  full_name: string | null;
}

/**
 * Resolve user ID from metadata (primary) or by looking up stripe_customer_id (fallback).
 * This handles manually-created subscriptions that lack the supabase_user_id metadata.
 */
async function resolveUserId(
  userIdFromMeta: string | undefined,
  customerId: string | undefined,
): Promise<string | null> {
  if (userIdFromMeta) return userIdFromMeta;
  if (!customerId) return null;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  if (error) throw new Error(`Failed to resolve Stripe customer: ${error.message}`);

  return (data as { id: string } | null)?.id ?? null;
}

/** Get or create a Stripe customer for a user */
async function getOrCreateCustomer(stripe: Stripe, userId: string, email: string | null): Promise<string> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("stripe_customer_id, full_name")
    .eq("id", userId)
    .maybeSingle();

  const profile = data as ProfileRow | null;

  if (profile?.stripe_customer_id) {
    // Verify the customer exists in the current Stripe mode (test vs live).
    // A customer created in test mode will fail with "No such customer" when
    // the live-mode key is used (and vice-versa). In that case, clear the
    // stale ID and fall through to create a fresh one in the correct mode.
    try {
      const existing = await stripe.customers.retrieve(profile.stripe_customer_id);
      if (!(existing as Stripe.DeletedCustomer).deleted) {
        return profile.stripe_customer_id;
      }
      // Customer was deleted in Stripe — clear it and create a new one
    } catch (err: unknown) {
      if (!(err instanceof Stripe.errors.StripeError) || err.code !== "resource_missing") throw err;
      // resource_missing = customer belongs to the other mode — fall through
    }
    // Clear the stale or deleted customer ID before creating a new one
    await supabaseAdmin
      .from("profiles")
      .update({ stripe_customer_id: null })
      .eq("id", userId);
  }

  const customer = await stripe.customers.create({
    email: email ?? undefined,
    name: profile?.full_name ?? undefined,
    metadata: { supabase_user_id: userId },
  });

  await supabaseAdmin
    .from("profiles")
    .update({ stripe_customer_id: customer.id })
    .eq("id", userId);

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

  const priceId = planPrices.get(plan);
  if (!priceId || !priceId.startsWith("price_")) {
    res.status(503).json({
      error: `Price ID não configurado para o plano "${plan}". Configure no Plan Builder.`,
    });
    return;
  }

  try {
    const stripe = getStripe();

    // Retrieve current subscription to find the item ID to replace
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);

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

    // Update subscription with proration:
    // - 'create_prorations' charges/credits the difference for the current period
    // - The billing_cycle_anchor is preserved (renewal stays on the original day)
    const updated = await stripe.subscriptions.update(subscriptionId, {
      items: [{ id: itemId, price: priceId }],
      proration_behavior: "create_prorations",
      metadata: { supabase_user_id: userId, plan },
    });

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

  const { plan, successUrl, cancelUrl, launchOffer } = req.body as {
    plan?: string;
    successUrl?: string;
    cancelUrl?: string;
    launchOffer?: boolean;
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

  const planPrices = await fetchPlanPriceIds();
  const priceId = planPrices.get(plan);
  if (!priceId || !priceId.startsWith("price_")) {
    res.status(503).json({
      error: `Configuração incompleta: nenhum Stripe Price ID configurado para o plano "${plan}". ` +
             `Abra o Plan Builder, edite o plano e cole o Price ID (começa com "price_") no campo Stripe Price ID.`
    });
    return;
  }

  // Detect test/live mode mismatch
  const secretKey = process.env.STRIPE_SECRET_KEY;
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
    const stripe = getStripe();

    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authData?.user?.email ?? null;

    const customerId = await getOrCreateCustomer(stripe, userId, email);

    let offer: Awaited<ReturnType<typeof prepareLaunchOffer>> | undefined;
    if (launchOffer) {
      const { data: catalog, error: catalogError } = await supabaseAdmin.from("plans")
        .select("price_cents, is_active, stripe_price_id").eq("id", plan).single();
      if (catalogError || !catalog || catalog.stripe_price_id !== priceId) {
        throw new LaunchOfferError("Não foi possível confirmar o plano da oferta.", 503);
      }
      offer = await prepareLaunchOffer({
        stripe, plan, customerId, catalog,
        subscription: await getProfileSubscriptionState(userId),
      });
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: resolvedSuccess,
      cancel_url:  resolvedCancel,
      metadata: { supabase_user_id: userId, plan, ...offer?.metadata },
      subscription_data: {
        metadata: { supabase_user_id: userId, plan, ...offer?.metadata },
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
    }, offer ? {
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

  const { planId, mode, successUrl, cancelUrl } = req.body as {
    planId?: string;
    mode?: "onetime" | "recurring";
    successUrl?: string;
    cancelUrl?: string;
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

  const priceId = mode === "onetime"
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
    const stripe = getStripe();
    const stripePrice = await stripe.prices.retrieve(priceId);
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
    const customerId = await getOrCreateCustomer(stripe, userId, email);

    let session: Stripe.Checkout.Session;

    if (checkoutMode === "payment") {
      session = await stripe.checkout.sessions.create({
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
      });
    } else {
      session = await stripe.checkout.sessions.create({
        customer: customerId,
        mode: "subscription",
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: resolvedSuccess,
        cancel_url:  resolvedCancel,
        metadata: { supabase_user_id: userId, plan: planId, annual_mode: "recurring" },
        subscription_data: { metadata: { supabase_user_id: userId, plan: planId, annual_mode: "recurring" } },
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
      });
    }

    res.json({ url: session.url });
  } catch (err: unknown) {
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
    const stripe = getStripe();

    const { data } = await supabaseAdmin
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", userId)
      .maybeSingle();

    const customerId = (data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
    if (!customerId) {
      res.status(400).json({ error: "Nenhuma assinatura encontrada para este usuário." });
      return;
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      configuration: STRIPE_PORTAL_CONFIGURATION_ID,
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
    const stripe = getStripe();
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authData?.user?.email ?? null;
    const customerId = await getOrCreateCustomer(stripe, userId, email);

    const session = await stripe.checkout.sessions.create({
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
    });

    res.json({ url: session.url });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao criar sessão de checkout";
    res.status(500).json({ error: message });
  }
});

// ─── POST /stripe/webhook ─────────────────────────────────────────────────────
router.post("/stripe/webhook", async (req: Request, res: Response) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    res.status(500).json({ error: "Webhook secret not configured" });
    return;
  }
  if (!process.env.STRIPE_SECRET_KEY) {
    res.status(500).json({ error: "Stripe not configured" });
    return;
  }

  const sig = req.headers["stripe-signature"];
  if (!sig || typeof sig !== "string") {
    res.status(400).json({ error: "Missing stripe-signature header" });
    return;
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(req.body as Buffer, sig, webhookSecret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Signature verification failed";
    res.status(400).json({ error: `Webhook signature verification failed: ${message}` });
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const sess   = event.data.object as Stripe.Checkout.Session;
        const custId = typeof sess.customer === "string" ? sess.customer : undefined;
        const userId = await resolveUserId(sess.metadata?.supabase_user_id, custId);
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
          const plan = normalizePlanId(sess.metadata?.plan);
          if (plan) {
            const expiresAt = new Date();
            expiresAt.setFullYear(expiresAt.getFullYear() + 1);
            await updateProfileOrThrow(userId, {
              annual_plan:            plan,
              annual_plan_expires_at: expiresAt.toISOString(),
              plan,
            });
            await applyPlanChangeToAllCredits(userId);
            await enqueueSubscriptionActivatedEmail({
              userId,
              planId: plan,
              billingCycle: "anual",
              provider: "stripe",
              activationKey: `stripe-annual:${sess.id}:${plan}`,
            });
            req.log.info({ userId, plan }, "all credit pools synchronized after annual payment");
          }
          break;
        }

        // ── Subscription checkout ─────────────────────────────────────────────
        if (sess.subscription) {
          const stripe      = getStripe();
          const priceToplan = await buildPriceToplanMap();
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
          const plan      = resolvePlanFromSubscription(sub, priceToplan);
          const periodEnd = getPeriodEnd(sub);
          const billingDay = getBillingDay(sub);
          const update: Record<string, unknown> = {
            stripe_subscription_id:     sub.id,
            stripe_subscription_status: sub.status,
            ...(periodEnd   ? { stripe_current_period_end: periodEnd } : {}),
            ...(billingDay  ? { billing_day: billingDay }               : {}),
          };
          if (plan) update.plan = plan;
          await updateProfileOrThrow(userId, update);
          // Adjust AI credits immediately so the user doesn't wait for next month's reset
            if (plan) {
              await applyPlanChangeToAllCredits(userId);
              await enqueueSubscriptionActivatedEmail({
                userId,
                planId: plan,
                billingCycle: sess.metadata?.annual_mode === "recurring" ? "anual" : "mensal",
                provider: "stripe",
                activationKey: `stripe:${sub.id}:${plan}`,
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
        const userId = await resolveUserId(sess.metadata?.supabase_user_id, custId);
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
        }
        break;
      }

      case "customer.subscription.updated": {
        const sub         = event.data.object as Stripe.Subscription;
        const custId      = typeof sub.customer === "string" ? sub.customer : undefined;
        const userId      = await resolveUserId(sub.metadata?.supabase_user_id, custId);
        const priceToplan = await buildPriceToplanMap();
        const plan        = resolvePlanFromSubscription(sub, priceToplan);
        if (userId) {
          const current = await getProfileSubscriptionState(userId);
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
          const periodEnd  = getPeriodEnd(sub);
          const billingDay = getBillingDay(sub);
          const update: Record<string, unknown> = {
            stripe_subscription_id:     sub.id,
            stripe_subscription_status: sub.status,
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
        const userId = await resolveUserId(sub.metadata?.supabase_user_id, custId);
        if (userId) {
          const current = await getProfileSubscriptionState(userId);
          if (current.subscriptionId && current.subscriptionId !== sub.id) {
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
          const periodEnd = getPeriodEnd(sub);
          await updateProfileOrThrow(userId, {
            plan:                       "gratuito",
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
        const userId   = await resolveUserId(undefined, custId);
        if (userId) {
          const current = await getProfileSubscriptionState(userId);
          const failedSubscriptionId = getInvoiceSubscriptionId(inv);
          if (
            failedSubscriptionId
            && current.subscriptionId
            && failedSubscriptionId !== current.subscriptionId
          ) {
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
  } catch (err: unknown) {
    console.error("Stripe webhook handler error:", err);
    res.status(500).json({ error: "Webhook handler error" });
    return;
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
