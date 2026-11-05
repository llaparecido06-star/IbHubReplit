/**
 * Default is read-only. --apply requires prior authorization to recover access.
 * Uses existing server verification, leases and atomic plan/wallet synchronization.
 * No receipts, transaction identifiers, personal details or credentials printed.
 * Usage: pnpm --filter @workspace/scripts exec tsx src/inspectAppleSubscription.mjs <app-user-uuid> [--apply]
 */
import { fetchRevenueCatSubscriber } from "../../artifacts/api-server/src/lib/revenuecatClient.ts";
import { verifyRevenueCatSnapshot, synchronizeRevenueCatSubscription } from "../../artifacts/api-server/src/lib/revenuecatSubscription.ts";
import { createSupabaseClient } from "../../artifacts/api-server/src/lib/supabase.ts";

async function main() {
  const userId = process.argv[2];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId ?? "")) {
    throw new Error("A valid app user UUID is required");
  }
  const response = await fetchRevenueCatSubscriber(userId);
  if (!response.ok) {
    console.log(JSON.stringify({ verified: false, providerStatus: response.status }));
    process.exitCode = 1;
    return;
  }
  const verified = verifyRevenueCatSnapshot(await response.json());
  console.log(JSON.stringify({
    phase: "provider-inspection", readOnly: true, plan: verified.plan,
    accessUntil: verified.accessUntil, billingDay: verified.billingDay,
    entitlements: Object.entries(verified.snapshot.subscriber.entitlements).map(([id, value]) => ({
      id, product: value.product_identifier, expiresAt: value.expires_date,
    })),
    subscriptions: Object.entries(verified.snapshot.subscriber.subscriptions ?? {}).map(([product, value]) => ({
      product, sandbox: value.is_sandbox, store: value.store,
      purchasedAt: value.purchase_date, originalPurchasedAt: value.original_purchase_date,
      expiresAt: value.expires_date, refunded: value.refunded_at != null,
    })),
  }, null, 2));

  if (!process.argv.includes("--apply")) return;
  if (verified.plan === "gratuito" || !verified.accessUntil) {
    throw new Error("No verified paid production subscription to recover");
  }
  const db = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  async function state() {
    const profile = await db.from("profiles")
      .select("plan,stripe_subscription_id,stripe_subscription_status,stripe_current_period_end,billing_day")
      .eq("id", userId).single();
    if (profile.error) throw new Error("Profile inspection unavailable");
    const wallets = {};
    for (const table of ["ai_ia_credits", "ai_search_credits", "bi_reveal_credits"]) {
      const extra = table === "bi_reveal_credits" ? "" : ",one_time_credits,one_time_credits_expires_at";
      const result = await db.from(table)
        .select(`credits_remaining,credits_total,period_start${extra}`)
        .eq("user_id", userId).maybeSingle();
      if (result.error) throw new Error("Wallet inspection unavailable");
      wallets[table] = result.data;
    }
    return { profile: profile.data, wallets };
  }
  const catalog = await db.from("plans").select("id,ai_search_credits,reveal_credits").eq("id", verified.plan).single();
  if (catalog.error || !catalog.data) throw new Error("Verified plan catalog unavailable");
  const before = await state();
  const result = await synchronizeRevenueCatSubscription(
    userId, `authorized-recovery:${userId}:${verified.accessUntil}`,
  );
  const after = await state();
  let extrasPreserved = true, usagePreserved = true;
  for (const table of Object.keys(before.wallets)) {
    const a = before.wallets[table], b = after.wallets[table];
    if (!a) continue;
    for (const field of ["one_time_credits", "one_time_credits_expires_at"]) {
      if (field in a && a[field] !== b?.[field]) extrasPreserved = false;
    }
    const spent = (w) => Math.max(0, Number(w?.credits_total ?? 0)
      - Math.max(0, Number(w?.credits_remaining ?? 0) - Number(w?.one_time_credits ?? 0)));
    if (spent(b) < spent(a)) usagePreserved = false;
  }
  const recovered = result.applied === true && after.profile.plan === verified.plan;
  console.log(JSON.stringify({ recovered, result, catalog: catalog.data, before, after, extrasPreserved, usagePreserved }, null, 2));
  if (!recovered || !extrasPreserved || !usagePreserved) {
    throw new Error("Recovery requires review; do not repeat an uncertain write");
  }
}

main().catch(() => {
  console.error(JSON.stringify({ failed: true, reason: "Subscription inspection/recovery requires review; do not repeat an uncertain write" }));
  process.exitCode = 1;
});
