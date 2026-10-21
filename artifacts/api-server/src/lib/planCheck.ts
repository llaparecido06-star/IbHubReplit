import type { Request, Response } from "express";
import { createSupabaseClient as createClient } from "./supabase.js";
import { fetchRevenueCatSubscriber } from "./revenuecatClient.js";
import { hasMarketModuleFeatureGrant } from "./marketModuleAccess.js";
import { getIndividualGuestFeatures } from "./individualGuest.js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/**
 * Tries to resolve the authenticated user ID from the Authorization header.
 * Returns null (WITHOUT sending a 401) if the header is missing or the token
 * is invalid. Use this for endpoints that are publicly accessible but still
 * want to know who the caller is when a token is present.
 */
export async function resolveUserIdOptional(req: Request): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  const { data, error } = await supabaseAnon.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user.id;
}

/**
 * Resolves the authenticated user ID from the Authorization header.
 * Returns the user ID or null (and sends a 401 response) on failure.
 */
export async function resolveUserId(req: Request, res: Response): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return null;
  }
  const token = authHeader.slice(7);
  const { data, error } = await supabaseAnon.auth.getUser(token);
  if (error || !data?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  return data.user.id;
}

export interface CallerProfile {
  plan: string | null;
  is_admin: boolean;
  courtesy_until: string | null;
  stripe_subscription_id: string | null;
  stripe_subscription_status: string | null;
  annual_plan: string | null;
  annual_plan_expires_at: string | null;
}

export type CreditPurchaseEligibility = {
  eligible: boolean;
  reason: "eligible" | "no_plan" | "past_due" | "profile_not_found";
};
/**
 * Loads the caller's profile fields needed for plan-feature checks.
 */
async function loadCallerProfile(userId: string): Promise<CallerProfile | null> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("plan, is_admin, courtesy_until, stripe_subscription_id, stripe_subscription_status, annual_plan, annual_plan_expires_at")
    .eq("id", userId)
    .maybeSingle();
  if (!data) return null;
  const p = data as {
    plan?: string | null;
    is_admin?: boolean;
    courtesy_until?: string | null;
    stripe_subscription_id?: string | null;
    stripe_subscription_status?: string | null;
    annual_plan?: string | null;
    annual_plan_expires_at?: string | null;
  };
  return {
    plan: p.plan ?? "gratuito",
    is_admin: !!p.is_admin,
    courtesy_until: p.courtesy_until ?? null,
    stripe_subscription_id: p.stripe_subscription_id ?? null,
    stripe_subscription_status: p.stripe_subscription_status ?? null,
    annual_plan: p.annual_plan ?? null,
    annual_plan_expires_at: p.annual_plan_expires_at ?? null,
  };
}

function isRevenueCatSubscriptionMarker(subscriptionId: string | null): boolean {
  return !!subscriptionId?.startsWith("revenuecat:");
}
/**
 * Returns true if the caller has an active one-time annual plan purchase.
 * Annual plan takes precedence over stripe_subscription_status.
 */
function isAnnualPlanActive(prof: CallerProfile): boolean {
  return !!prof.annual_plan
    && !!prof.annual_plan_expires_at
    && new Date(prof.annual_plan_expires_at) > new Date();
}

/**
 * Returns the effective plan ID for the profile, accounting for annual entitlement.
 */
function effectivePlan(prof: CallerProfile): string {
  if (isAnnualPlanActive(prof) && prof.annual_plan) return prof.annual_plan;
  return prof.plan ?? "gratuito";
}

/** Credit packs are add-ons and never unlock the free plan by themselves. */
const FREE_PLAN_IDS = new Set(["gratuito", "comunidade", "comunidade_ideal_bi"]);

function hasPaidPlan(prof: CallerProfile): boolean {
  const planId = effectivePlan(prof).trim().toLowerCase();
  return planId.length > 0 && !FREE_PLAN_IDS.has(planId);
}

/**
 * Returns true if the caller has an active courtesy period.
 */
function isCourtesyActive(prof: CallerProfile): boolean {
  return !!prof.courtesy_until && new Date(prof.courtesy_until) > new Date();
}

/**
 * Determines whether the user can buy one-time credit packs.
 *
 * Credit packs are add-ons for an eligible subscription, not a standalone
 * product. Keep this separate from feature flags so every paid entitlement
 * (active/trialing Stripe, valid courtesy, or valid annual purchase) has the
 * same purchase rule.
 */
export async function getCreditPurchaseEligibility(userId: string): Promise<CreditPurchaseEligibility> {
  const prof = await loadCallerProfile(userId);
  if (!prof) return { eligible: false, reason: "profile_not_found" };
  if (!hasPaidPlan(prof)) return { eligible: false, reason: "no_plan" };
  if (isCourtesyActive(prof) || isAnnualPlanActive(prof)) {
    return { eligible: true, reason: "eligible" };
  }
  if (prof.stripe_subscription_status === "active" || prof.stripe_subscription_status === "trialing") {
    if (isRevenueCatSubscriptionMarker(prof.stripe_subscription_id)) {
      return (await hasActiveRevenueCatEntitlement(userId))
        ? { eligible: true, reason: "eligible" }
        : { eligible: false, reason: "no_plan" };
    }
    return { eligible: true, reason: "eligible" };
  }
  if (prof.stripe_subscription_status === "past_due") {
    return { eligible: false, reason: "past_due" };
  }
  return { eligible: false, reason: "no_plan" };
}

/**
 * Indicates whether the account has a valid paid entitlement. This is
 * deliberately feature-agnostic: one-time credit packs require an active plan,
 * but are not themselves a plan feature.
 */
export function hasActivePlanEntitlement(prof: CallerProfile | null): boolean {
  if (!prof) return false;
  if (prof.is_admin || isCourtesyActive(prof) || isAnnualPlanActive(prof)) return true;
  return prof.stripe_subscription_status === "active" || prof.stripe_subscription_status === "trialing";
}

/**
 * Credit packs are add-ons for an active plan. Keep the gate server-side so a
 * client cannot create a Stripe Checkout Session by bypassing the UI.
 */
export async function requireActivePlanForCreditPurchase(
  res: Response,
  userId: string,
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (hasActivePlanEntitlement(prof)) return true;

  res.status(403).json({
    code: "PLAN_REQUIRED",
    error: "É necessário ter um plano ativo para comprar créditos adicionais.",
  });
  return false;
}

/**
 * Checks whether a user has access to a plan feature without sending any HTTP response.
 * Use this when you want to conditionally include or redact fields based on entitlement,
 * rather than rejecting the whole request.
 * Returns `true` if the user is entitled (is_admin, active courtesy, or feature in plan).
 */
export async function checkPlanFeature(
  userId: string,
  featureKey: string,
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (!prof) return false;
  if (prof.is_admin) return true;
  if (await hasMarketModuleFeatureGrant(userId, [featureKey])) return true;
  if (isCourtesyActive(prof)) return true;
  if (isAnnualPlanActive(prof)) {
    // Annual plan is active — skip stripe_subscription_status check, use annual plan's features
  } else if (prof.stripe_subscription_status === "past_due") {
    return (await getIndividualGuestFeatures(userId)).includes(featureKey);
  }

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("features")
    .eq("id", effectivePlan(prof))
    .maybeSingle();
  const planFeatures: string[] = (planRow as { features?: string[] } | null)?.features ?? [];
  return planFeatures.includes(featureKey) || (await getIndividualGuestFeatures(userId)).includes(featureKey);
}

/**
 * Server-side admin gate. Only users with is_admin = true may proceed.
 * Returns `true` if access is granted.
 * Returns `false` and sends a 403 response if access is denied.
 */
export async function requireAdmin(
  req: Request,
  res: Response,
  userId: string,
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (!prof) {
    res.status(404).json({ error: "Profile not found" });
    return false;
  }
  if (!prof.is_admin) {
    res.status(403).json({ error: "Apenas administradores do IbHub podem publicar no feed Ideal.BI." });
    return false;
  }
  return true;
}

/**
 * Gates a named admin capability. The legacy is_admin flag remains an
 * unrestricted super-admin; named roles are checked using the service-role
 * client so callers cannot influence the permission query with their JWT.
 */
export async function requireAdminPermission(
  req: Request,
  res: Response,
  userId: string,
  permissionKey: string,
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (!prof) {
    res.status(404).json({ error: "Profile not found" });
    return false;
  }
  if (prof.is_admin) return true;
  const { data: assignments, error: assignmentError } = await supabaseAdmin
    .from("admin_user_roles")
    .select("role_id")
    .eq("user_id", userId);
  if (assignmentError) {
    res.status(500).json({ error: "Unable to verify admin permission" });
    return false;
  }
  const roleIds = (assignments ?? []).map((assignment) => assignment.role_id);
  if (roleIds.length > 0) {
    const { data: permissions, error: permissionError } = await supabaseAdmin
      .from("admin_role_permissions")
      .select("permission_key")
      .in("role_id", roleIds)
      .eq("permission_key", permissionKey)
      .limit(1);
    if (permissionError) {
      res.status(500).json({ error: "Unable to verify admin permission" });
      return false;
    }
    if (hasAdminPermission(false, (permissions ?? []).map((row) => row.permission_key), permissionKey)) return true;
  }
  res.status(403).json({ error: `Admin permission required: ${permissionKey}` });
  return false;
}

export function hasAdminPermission(
  isSuperAdmin: boolean,
  assignedPermissions: readonly string[],
  requiredPermission: string,
): boolean {
  return isSuperAdmin || assignedPermissions.includes(requiredPermission);
}

/**
 * Server-side plan feature gate. Call this before serving gated resources.
 *
 * - Admins always pass.
 * - Courtesy users always pass.
 * - past_due subscriptions are denied regardless of plan.
 * - Everyone else must have the given featureKey in their plan's features array.
 *
 * Returns `true` if access is granted.
 * Returns `false` and sends the appropriate 403 response if access is denied.
 */
export async function requirePlanFeature(
  req: Request,
  res: Response,
  userId: string,
  featureKey: string,
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (!prof) {
    res.status(404).json({ error: "Profile not found" });
    return false;
  }

  if (prof.is_admin) return true;
  if (await hasMarketModuleFeatureGrant(userId, [featureKey])) return true;
  if (isCourtesyActive(prof)) return true;

  if (!isAnnualPlanActive(prof) && prof.stripe_subscription_status === "past_due") {
    if ((await getIndividualGuestFeatures(userId)).includes(featureKey)) return true;
    res.status(403).json({ error: "Assinatura com pagamento pendente. Regularize para acessar." });
    return false;
  }

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("features")
    .eq("id", effectivePlan(prof))
    .maybeSingle();
  const planFeatures: string[] = (planRow as { features?: string[] } | null)?.features ?? [];

  if (!planFeatures.includes(featureKey) && !(await getIndividualGuestFeatures(userId)).includes(featureKey)) {
    res.status(403).json({ error: `Plano atual não inclui acesso à funcionalidade: ${featureKey}.` });
    return false;
  }

  return true;
}

/**
 * Checks whether a user has access to ANY of the given plan feature keys.
 * Use when a resource can be unlocked by multiple alternative keys (e.g. master key OR granular key).
 * Returns `true` if the user is entitled (admin, courtesy, or any key in plan).
 */
export async function checkAnyPlanFeature(
  userId: string,
  featureKeys: string[],
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (!prof) return false;
  if (prof.is_admin) return true;
  if (await hasMarketModuleFeatureGrant(userId, featureKeys)) return true;
  if (isCourtesyActive(prof)) return true;
  if (!isAnnualPlanActive(prof) && prof.stripe_subscription_status === "past_due") {
    const guestFeatures = await getIndividualGuestFeatures(userId);
    return featureKeys.some(key => guestFeatures.includes(key));
  }

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("features")
    .eq("id", effectivePlan(prof))
    .maybeSingle();
  const planFeatures: string[] = (planRow as { features?: string[] } | null)?.features ?? [];
  if (featureKeys.some(key => planFeatures.includes(key))) return true;
  const guestFeatures = await getIndividualGuestFeatures(userId);
  return featureKeys.some(key => guestFeatures.includes(key));
}

/**
 * Server-side gate that passes if the user has ANY of the provided feature keys.
 * Use when a route can be unlocked by a master key OR a more granular key.
 *
 * Returns `true` if access is granted.
 * Returns `false` and sends the appropriate 403 response if access is denied.
 */
export async function requireAnyPlanFeature(
  req: Request,
  res: Response,
  userId: string,
  featureKeys: string[],
): Promise<boolean> {
  const prof = await loadCallerProfile(userId);
  if (!prof) {
    res.status(404).json({ error: "Profile not found" });
    return false;
  }

  if (prof.is_admin) return true;
  if (await hasMarketModuleFeatureGrant(userId, featureKeys)) return true;
  if (isCourtesyActive(prof)) return true;

  if (!isAnnualPlanActive(prof) && prof.stripe_subscription_status === "past_due") {
    const guestFeatures = await getIndividualGuestFeatures(userId);
    if (featureKeys.some(key => guestFeatures.includes(key))) return true;
    res.status(403).json({ error: "Assinatura com pagamento pendente. Regularize para acessar." });
    return false;
  }

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("features")
    .eq("id", effectivePlan(prof))
    .maybeSingle();
  const planFeatures: string[] = (planRow as { features?: string[] } | null)?.features ?? [];

  if (featureKeys.some(key => planFeatures.includes(key))) return true;
  const guestFeatures = await getIndividualGuestFeatures(userId);
  if (featureKeys.some(key => guestFeatures.includes(key))) return true;

  res.status(403).json({ error: "Plano atual não inclui acesso a esta funcionalidade." });
  return false;
}

async function hasActiveRevenueCatEntitlement(userId: string): Promise<boolean> {
  try {
    const response = await fetchRevenueCatSubscriber(userId);
    if (!response.ok) return false;
    const body = await response.json() as {
      subscriber?: { entitlements?: Record<string, { expires_date?: string | null }> };
    };
    const now = new Date();
    return Object.entries(body.subscriber?.entitlements ?? {}).some(([id, entitlement]) => {
      if (!["business", "exclusivo", "premium"].includes(id)) return false;
      return !entitlement.expires_date || new Date(entitlement.expires_date) > now;
    });
  } catch {
    return false;
  }
}
