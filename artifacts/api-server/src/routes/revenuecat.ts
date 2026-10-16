import { Router } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { getCreditPurchaseEligibility, resolveUserId } from "../lib/planCheck";
import { addOneTimeIaCredits } from "../lib/creditUtils.js";
import { fetchRevenueCatSubscriber } from "../lib/revenuecatClient.js";
import { REVENUECAT_PLAN_IDS as ENTITLEMENT_TO_PROFILE_PLAN, synchronizeRevenueCatSubscription } from "../lib/revenuecatSubscription.js";

const router = Router();

const supabaseUrl            = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Priority order: highest plan wins when multiple entitlements are active
const PLAN_PRIORITY: Record<string, number> = {
  business:  3,
  exclusivo: 2,
  premium:   1,
};

// RevenueCat's store identifiers are not the IDs of the live plans catalog.
// Persist catalog IDs so features, credit quotas and emails resolve correctly.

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
      bestPlan = ENTITLEMENT_TO_PROFILE_PLAN[entId];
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
    const result = await synchronizeRevenueCatSubscription(userId);
    res.json({ plan: result.plan });
  } catch (err) {
    req.log?.error({ err }, "RevenueCat sync error");
    res.status(503).json({ error: "Subscription synchronization unavailable; retry without purchasing again" });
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
    const rcRes = await fetchRevenueCatSubscriber(userId);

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
