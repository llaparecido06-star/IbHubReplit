import { Router } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { getCreditPurchaseEligibility, resolveUserId } from "../lib/planCheck";
import { addOneTimeIaCredits, applyPlanChangeToAllCredits } from "../lib/creditUtils.js";
import { providerTimeoutSignal } from "../lib/providerTimeouts.js";
import {
  enqueueSubscriptionActivatedEmail,
  enqueueSubscriptionCancelledEmail,
} from "../lib/subscriptionEmail.js";

const router = Router();

const supabaseUrl            = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const revenuecatSecretKey    = process.env.REVENUECAT_SECRET_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Priority order: highest plan wins when multiple entitlements are active
const PLAN_PRIORITY: Record<string, number> = {
  exclusivo: 3,
  business:  2,
  premium:   1,
};

function isRevenueCatSubscriptionMarker(subscriptionId: string | null | undefined): boolean {
  return !!subscriptionId?.startsWith("revenuecat:");
}

type RevenueCatEntitlement = {
  expires_date: string | null;
  product_identifier: string;
};

function getActiveRevenueCatPlan(entitlements: Record<string, RevenueCatEntitlement> | undefined): string {
  const now = new Date();
  let bestPlan = "gratuito";
  let bestPriority = 0;

  for (const [entId, ent] of Object.entries(entitlements ?? {})) {
    const expires = ent.expires_date ? new Date(ent.expires_date) : null;
    if (expires && expires <= now) continue;

    const priority = PLAN_PRIORITY[entId] ?? 0;
    if (priority > bestPriority) {
      bestPriority = priority;
      bestPlan = entId;
    }
  }

  return bestPlan;
}

/**
 * POST /api/revenuecat/sync
 *
 * Called by the iOS client after a successful in-app purchase.
 * Verifies the user's active entitlements directly from RevenueCat (server-side)
 * and updates `profiles.plan` in Supabase accordingly.
 */
router.post("/sync", async (req, res) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  try {
    // Fetch subscriber info from RevenueCat using the user's Supabase ID
    const rcUrl = `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`;
    const rcRes = await fetch(rcUrl, {
      headers: {
        Authorization: `Bearer ${revenuecatSecretKey}`,
        "Content-Type": "application/json",
        "X-Platform": "ios",
      },
      signal: providerTimeoutSignal("revenueCat"),
    });

    if (!rcRes.ok) {
      const body = await rcRes.text();
      req.log?.warn({ status: rcRes.status, body }, "RevenueCat subscriber fetch failed");
      res.status(502).json({ error: "Failed to verify subscription with RevenueCat" });
      return;
    }

    const data = await rcRes.json() as {
      subscriber: {
        entitlements: Record<string, RevenueCatEntitlement>;
      };
    };

    const bestPlan = getActiveRevenueCatPlan(data.subscriber.entitlements);
    const { data: currentProfile, error: profileLookupError } = await supabaseAdmin
      .from("profiles")
      .select("plan, stripe_subscription_id, stripe_subscription_status")
      .eq("id", userId)
      .maybeSingle();
    if (profileLookupError) {
      req.log?.error({ error: profileLookupError }, "Failed to load profile before RevenueCat sync");
      res.status(500).json({ error: "Failed to load subscription state" });
      return;
    }

    const profile = currentProfile as {
      plan?: string | null;
      stripe_subscription_id?: string | null;
      stripe_subscription_status?: string | null;
    } | null;
    const previousPlan = profile?.plan ?? "gratuito";
    const hadActiveRevenueCatPlan = isRevenueCatSubscriptionMarker(profile?.stripe_subscription_id)
      && (profile?.stripe_subscription_status === "active" || profile?.stripe_subscription_status === "trialing");
    const hasStripeSubscription = !isRevenueCatSubscriptionMarker(profile?.stripe_subscription_id)
      && (profile?.stripe_subscription_status === "active" || profile?.stripe_subscription_status === "trialing");

    if (bestPlan !== "gratuito" && !hasStripeSubscription) {
      // Store a provider marker so an empty RevenueCat response can only
      // revoke native state, never a valid Stripe subscription.
      const { error: updateError } = await supabaseAdmin
        .from("profiles")
        .update({
          plan: bestPlan,
          stripe_subscription_id: `revenuecat:${bestPlan}`,
          stripe_subscription_status: "active",
        })
        .eq("id", userId);
      if (updateError) {
        req.log?.error({ error: updateError }, "Failed to update profile plan");
        res.status(500).json({ error: "Failed to update subscription plan" });
        return;
      }
    } else if (bestPlan === "gratuito" && isRevenueCatSubscriptionMarker(profile?.stripe_subscription_id)) {
      const { error: updateError } = await supabaseAdmin
        .from("profiles")
        .update({ plan: "gratuito", stripe_subscription_id: null, stripe_subscription_status: "canceled" })
        .eq("id", userId);
      if (updateError) {
        req.log?.error({ error: updateError }, "Failed to update expired RevenueCat plan");
        res.status(500).json({ error: "Failed to update subscription plan" });
        return;
      }
    }

     if (!hasStripeSubscription) {
       // Keep both monthly AI pools synchronized with the verified Apple plan.
       await applyPlanChangeToAllCredits(userId);
       req.log?.info({ userId, plan: bestPlan }, "all credit pools synchronized after RevenueCat sync");
     }

     if (
       bestPlan !== "gratuito"
       && !hasStripeSubscription
       && (!hadActiveRevenueCatPlan || previousPlan !== bestPlan)
     ) {
       try {
         await enqueueSubscriptionActivatedEmail({
           userId,
           planId: bestPlan,
           billingCycle: "mensal",
           provider: "apple",
           activationKey: `revenuecat:${userId}:${bestPlan}`,
         });
       } catch (emailError) {
         req.log?.error({ err: emailError, userId, plan: bestPlan }, "Failed to enqueue RevenueCat activation email");
       }
     }

     if (
       bestPlan === "gratuito"
       && hadActiveRevenueCatPlan
       && previousPlan !== "gratuito"
     ) {
       const expiredEntitlement = data.subscriber.entitlements[previousPlan];
       const accessUntil = expiredEntitlement?.expires_date ?? null;
       try {
         await enqueueSubscriptionCancelledEmail({
           userId,
           planId: previousPlan,
           accessUntil,
           provider: "apple",
           cancellationKey: `revenuecat:${userId}:${previousPlan}:${accessUntil ?? "ended"}`,
         });
       } catch (emailError) {
         req.log?.error({ err: emailError, userId, plan: previousPlan }, "Failed to enqueue RevenueCat cancellation email");
       }
     }

     const effectivePlan = hasStripeSubscription ? profile?.plan ?? "gratuito" : bestPlan;
    req.log?.info({ userId, plan: effectivePlan }, "RevenueCat plan synced");
    res.json({ plan: effectivePlan });
  } catch (err) {
    req.log?.error({ err }, "RevenueCat sync error");
    res.status(500).json({ error: "Internal error during plan sync" });
  }
});

// ── IA credit packs (consumíveis) ─────────────────────────────────────────────
// Espelho do mapa no mobile (artifacts/ibhub/lib/revenuecat.tsx)
const CREDIT_PACK_MAP: Record<string, number> = {
  ibhub_credits_20:  20,
  ibhub_credits_30:  30,
  ibhub_credits_50:  50,
  ibhub_credits_100: 100,
  ibhub_credits_200: 200,
};

/**
 * POST /api/revenuecat/grant-credits
 *
 * Chamado pelo iOS após a compra de um pacote consumível de créditos IA.
 * Verifica a compra na RC v1 API, deduplica via credit_purchase_log
 * (prefixo "rc_") e credita o saldo com addOneTimeIaCredits.
 */
router.post("/grant-credits", async (req, res) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { productIdentifier, transactionId } = req.body as {
    productIdentifier?: string;
    transactionId?: string;
  };

  if (!productIdentifier || !transactionId) {
    res.status(400).json({ error: "productIdentifier e transactionId são obrigatórios" });
    return;
  }

  const credits = CREDIT_PACK_MAP[productIdentifier];
  if (!credits) {
    res.status(400).json({ error: "Produto de créditos desconhecido" });
    return;
  }

  try {
    // Verifica a compra server-side na RevenueCat v1 API
    const rcUrl = `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`;
    const rcRes = await fetch(rcUrl, {
      headers: {
        Authorization: `Bearer ${revenuecatSecretKey}`,
        "Content-Type": "application/json",
        "X-Platform": "ios",
      },
      signal: providerTimeoutSignal("revenueCat"),
    });

    if (!rcRes.ok) {
      const body = await rcRes.text();
      req.log?.warn({ status: rcRes.status, body }, "RevenueCat subscriber fetch failed (grant-credits)");
      res.status(502).json({ error: "Falha ao verificar a compra com a RevenueCat" });
      return;
    }

    const data = await rcRes.json() as {
      subscriber: {
        entitlements?: Record<string, RevenueCatEntitlement>;
        non_subscriptions?: Record<string, { id: string; purchase_date: string }[]>;
      };
    };

    const revenueCatPlan = getActiveRevenueCatPlan(data.subscriber.entitlements);
    const { data: currentProfile, error: profileLookupError } = await supabaseAdmin
      .from("profiles")
      .select("stripe_subscription_id, stripe_subscription_status")
      .eq("id", userId)
      .maybeSingle();
    if (profileLookupError) {
      req.log?.error({ error: profileLookupError }, "grant-credits: failed to load profile");
      res.status(500).json({ error: "Falha ao consultar a assinatura" });
      return;
    }
    const profile = currentProfile as {
      stripe_subscription_id?: string | null;
      stripe_subscription_status?: string | null;
    } | null;
    const hasStripeSubscription = !isRevenueCatSubscriptionMarker(profile?.stripe_subscription_id)
      && (profile?.stripe_subscription_status === "active" || profile?.stripe_subscription_status === "trialing");

    if (revenueCatPlan !== "gratuito" && !hasStripeSubscription) {
      // Persist the verified iOS state, then apply the same central gate used
      // by Stripe. Never replace an existing Stripe subscription identifier.
      const { error: profileError } = await supabaseAdmin
        .from("profiles")
        .update({
          plan: revenueCatPlan,
          stripe_subscription_id: `revenuecat:${revenueCatPlan}`,
          stripe_subscription_status: "active",
        })
        .eq("id", userId);
      if (profileError) {
        req.log?.error({ error: profileError }, "grant-credits: failed to sync verified RevenueCat plan");
        res.status(500).json({ error: "Falha ao atualizar a assinatura" });
        return;
      }
    }

    const eligibility = await getCreditPurchaseEligibility(userId);
    if (!eligibility.eligible) {
      res.status(403).json({
        error: "A compra de créditos adicionais exige um plano ativo.",
        code: "CREDIT_PURCHASE_REQUIRES_PLAN",
        reason: eligibility.reason,
      });
      return;
    }

    const purchases = data.subscriber.non_subscriptions?.[productIdentifier] ?? [];
    // O transactionId enviado pelo cliente DEVE corresponder a uma compra real
    // registrada na RevenueCat — sem isso, IDs forjados poderiam gerar créditos.
    const matched = purchases.find((p) => p.id === transactionId);
    if (!matched) {
      req.log?.warn({ userId, productIdentifier, transactionId }, "grant-credits: transaction not found in RC purchases");
      res.status(400).json({ error: "Compra não encontrada na RevenueCat" });
      return;
    }

    // Deduplicação: prefixo "rc_" evita colisão com session IDs do Stripe
    const dedupeId = `rc_${transactionId}`;
    const { data: inserted, error: logErr } = await supabaseAdmin
      .from("credit_purchase_log")
      .upsert(
        { checkout_session_id: dedupeId, user_id: userId },
        { onConflict: "checkout_session_id", ignoreDuplicates: true },
      )
      .select("checkout_session_id");

    if (logErr) {
      req.log?.error({ error: logErr }, "grant-credits: purchase log insert failed");
      res.status(500).json({ error: "Falha ao registrar a compra" });
      return;
    }

    if (!inserted || inserted.length === 0) {
      // Já creditado — idempotente
      res.json({ ok: true, credits_granted: 0, already_processed: true });
      return;
    }

    try {
      await addOneTimeIaCredits(userId, credits);
    } catch (grantErr) {
      // Compensação: remove o registro para que uma nova tentativa possa creditar
      await supabaseAdmin.from("credit_purchase_log").delete().eq("checkout_session_id", dedupeId);
      req.log?.error({ err: grantErr, userId, dedupeId }, "grant-credits: balance update failed — log row rolled back");
      res.status(500).json({ error: "Falha ao creditar. Tente novamente." });
      return;
    }

    // Auditoria (coluna pode não existir pré-v143 — best-effort)
    void supabaseAdmin
      .from("credit_purchase_log")
      .update({ ia_credits_granted: credits } as any)
      .eq("checkout_session_id", dedupeId)
      .then(({ error: e }) => {
        if (e) req.log?.warn({ error: e.message }, "grant-credits: ia_credits_granted update failed");
      });

    req.log?.info({ userId, productIdentifier, credits }, "RevenueCat IA credits granted");
    res.json({ ok: true, credits_granted: credits });
  } catch (err) {
    req.log?.error({ err }, "grant-credits error");
    res.status(500).json({ error: "Erro interno ao creditar a compra" });
  }
});

export default router;
