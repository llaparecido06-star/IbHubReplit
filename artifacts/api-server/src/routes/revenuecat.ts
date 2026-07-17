import { Router } from "express";
import { createClient } from "@supabase/supabase-js";
import { resolveUserId } from "../lib/planCheck";

const router = Router();

const supabaseUrl            = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const revenuecatSecretKey    = process.env.REVENUECAT_SECRET_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Priority order: highest plan wins when multiple entitlements are active
const PLAN_PRIORITY: Record<string, number> = {
  business:  3,
  exclusivo: 2,
  premium:   1,
};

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
    });

    if (!rcRes.ok) {
      const body = await rcRes.text();
      req.log?.warn({ status: rcRes.status, body }, "RevenueCat subscriber fetch failed");
      res.status(502).json({ error: "Failed to verify subscription with RevenueCat" });
      return;
    }

    const data = await rcRes.json() as {
      subscriber: {
        entitlements: Record<string, { expires_date: string | null; product_identifier: string }>;
      };
    };

    const now = new Date();
    let bestPlan = "gratuito";
    let bestPriority = 0;

    for (const [entId, ent] of Object.entries(data.subscriber.entitlements)) {
      // Check if entitlement is still active
      const expires = ent.expires_date ? new Date(ent.expires_date) : null;
      const isActive = !expires || expires > now;
      if (!isActive) continue;

      const priority = PLAN_PRIORITY[entId] ?? 0;
      if (priority > bestPriority) {
        bestPriority = priority;
        bestPlan = entId;
      }
    }

    // Update the user's plan in Supabase
    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({ plan: bestPlan })
      .eq("id", userId);

    if (updateError) {
      req.log?.error({ error: updateError }, "Failed to update profile plan");
      res.status(500).json({ error: "Failed to update subscription plan" });
      return;
    }

    req.log?.info({ userId, plan: bestPlan }, "RevenueCat plan synced");
    res.json({ plan: bestPlan });
  } catch (err) {
    req.log?.error({ err }, "RevenueCat sync error");
    res.status(500).json({ error: "Internal error during plan sync" });
  }
});

export default router;
