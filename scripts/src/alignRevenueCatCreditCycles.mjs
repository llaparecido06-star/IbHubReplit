/**
 * Explicit external-Supabase maintenance, never a startup/deploy migration.
 * Default is inspection. --apply installs the DB-first RPC, runs rollback-only
 * fixtures, and aligns verified active Apple accounts without restoring usage.
 */
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { revenueCatBillingDay } from "../../artifacts/api-server/src/lib/revenuecatBillingCycle.ts";

const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");
const apply = process.argv.includes("--apply");
const keys = { professional: "premium", empresa: "exclusivo", executivo: "business" };
let client, committed = false, phase = "connect";
try {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co`
    || decodeURIComponent(url.username).endsWith(`.${ref}`))) throw new Error("Target mismatch");
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const certificate = await fetch(
    "https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!certificate.ok) throw new Error("Trusted certificate unavailable");
  client = new Client({
    connectionString: url.toString(), ssl: { ca: await certificate.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 20_000,
    application_name: "ibhub-authorized-apple-cycle-alignment",
  });
  await client.connect();
  const { rows: profiles } = await client.query(`SELECT id,plan,billing_day FROM public.profiles
    WHERE stripe_subscription_id LIKE 'revenuecat:%' AND stripe_subscription_status='active'`);
  phase = "verify-provider";
  const verified = [];
  for (const profile of profiles) {
    const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY || process.env.REVENUECAT_SECRET_KEY;
    if (!apiKey || !keys[profile.plan]) throw new Error("Verification unavailable");
    const response = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(profile.id)}`, {
      headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("Provider unavailable");
    const data = await response.json();
    const entitlement = data.subscriber?.entitlements?.[keys[profile.plan]];
    const subscription = data.subscriber?.subscriptions?.[entitlement?.product_identifier];
    if (!Number.isSafeInteger(data.request_date_ms) || !entitlement || !subscription
      || subscription.is_sandbox !== false || subscription.store !== "app_store"
      || subscription.refunded_at != null || !(Date.parse(entitlement.expires_date) > Date.now())) {
      throw new Error("Production purchase could not be verified");
    }
    verified.push({ ...profile, day: revenueCatBillingDay(subscription),
      observed: data.request_date_ms, accessUntil: entitlement.expires_date });
  }
  if (!apply) {
    console.log(JSON.stringify({ applied: false, verified: verified.length,
      needsAlignment: verified.filter(p => p.billing_day !== p.day).length }));
  } else {
    phase = "schema-and-fixtures";
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await client.query("SET LOCAL lock_timeout='5s'");
    const migration = await readFile(new URL("../../supabase/migrations/v198_revenuecat_credit_billing_cycle.sql", import.meta.url), "utf8");
    const fixtures = await readFile(new URL("../../supabase/tests/revenuecat_credit_billing_cycle.sql", import.meta.url), "utf8");
    const body = sql => sql.replace(/^BEGIN;\s*$/m, "").replace(/^(COMMIT|ROLLBACK);\s*$/m, "");
    await client.query(body(migration));
    await client.query("SAVEPOINT synthetic_fixtures");
    await client.query(body(fixtures));
    await client.query("ROLLBACK TO SAVEPOINT synthetic_fixtures");
    await client.query("RELEASE SAVEPOINT synthetic_fixtures");
    const balances = async userId => {
      const { rows: [row] } = await client.query(`SELECT
        (SELECT to_jsonb(s)-'updated_at'-'period_start' FROM public.ai_search_credits s WHERE user_id=$1) AS shared,
        (SELECT to_jsonb(i)-'updated_at'-'period_start' FROM public.ai_ia_credits i WHERE user_id=$1) AS mirror,
        (SELECT to_jsonb(r)-'updated_at'-'period_start' FROM public.bi_reveal_credits r WHERE user_id=$1) AS reveal`, [userId]);
      return row;
    };
    const stripeState = async () => (await client.query(`SELECT md5(coalesce(string_agg(
      to_jsonb(p)::TEXT || coalesce(to_jsonb(s)::TEXT,'') || coalesce(to_jsonb(i)::TEXT,'')
        || coalesce(to_jsonb(r)::TEXT,''),'' ORDER BY p.id),''))
      AS fingerprint FROM public.profiles p
      LEFT JOIN public.ai_search_credits s ON s.user_id=p.id
      LEFT JOIN public.ai_ia_credits i ON i.user_id=p.id
      LEFT JOIN public.bi_reveal_credits r ON r.user_id=p.id
      WHERE p.stripe_subscription_id LIKE 'sub_%'`)).rows[0].fingerprint;
    const stripeBefore = await stripeState();
    const aligned = [];
    phase = "align-verified-accounts";
    for (const profile of verified) {
      const owner = randomUUID();
      const { rows: [lease] } = await client.query(
        "SELECT public.acquire_cron_job_lease($1,$2,120) AS acquired", [`revenuecat:${profile.id}`, owner]);
      if (!lease.acquired) throw new Error("Synchronization busy");
      const { rows: [current] } = await client.query(`SELECT plan,billing_day,stripe_subscription_id,
        stripe_subscription_status FROM public.profiles WHERE id=$1 FOR UPDATE`, [profile.id]);
      if (current.plan !== profile.plan || current.stripe_subscription_id !== `revenuecat:${profile.plan}`
        || current.stripe_subscription_status !== "active") throw new Error("Account changed");
      const before = await balances(profile.id);
      if (current.billing_day !== profile.day) {
        const { rows: [rpc] } = await client.query(`SELECT public.apply_revenuecat_subscription_snapshot_v2(
          $1,$2,$3,$4,$5,$6,$7) AS result`, [profile.id,
          `credit-cycle-alignment:${profile.id}:${profile.day}`, profile.plan,
          profile.observed, profile.accessUntil, owner, profile.day]);
        if (rpc.result.protected || rpc.result.applied === false) throw new Error("Snapshot not applied");
      }
      const after = await balances(profile.id);
      if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("Alignment changed balances");
      const { rows: [checked] } = await client.query(`SELECT p.billing_day,
        s.period_start AS shared_period,i.period_start AS mirror_period,r.period_start AS reveal_period,
        s.credits_remaining AS shared_remaining,s.one_time_credits AS shared_extras,
        r.credits_remaining AS reveal_remaining
        FROM public.profiles p LEFT JOIN public.ai_search_credits s ON s.user_id=p.id
        LEFT JOIN public.ai_ia_credits i ON i.user_id=p.id
        LEFT JOIN public.bi_reveal_credits r ON r.user_id=p.id WHERE p.id=$1`, [profile.id]);
      if (checked.billing_day !== profile.day) throw new Error("Anchor verification failed");
      aligned.push(checked);
      await client.query("DELETE FROM public.cron_job_leases WHERE job_name=$1 AND owner_token=$2",
        [`revenuecat:${profile.id}`, owner]);
    }
    if (await stripeState() !== stripeBefore) throw new Error("Stripe state changed");
    await client.query("COMMIT");
    committed = true;
    console.log(JSON.stringify({ applied: true, committed: true, fixtureRowsCommitted: false,
      balancesAndExtrasPreserved: true, stripeUnchanged: true, verifiedAccounts: verified.length, aligned }));
  }
} catch (error) {
  if (client && !committed) await client.query("ROLLBACK").catch(() => {});
  console.error(JSON.stringify({ failed: true, phase, committed,
    sqlState: /^[A-Z0-9]{5}$/.test(error?.code ?? "") ? error.code : undefined,
    reason: error?.message && /^(Alignment changed balances|Stripe state changed|Snapshot not applied|Anchor verification failed|Synchronization busy|Account changed)$/.test(error.message) ? error.message : "Details omitted to protect credentials" }));
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
}
