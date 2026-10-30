// Explicit, bounded cohort only. Default: read-only. No financial writes.
// Run with scripts' tsx loader so the actual application's email code is used.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";
import { NEW_STRIPE_PRICES, NEW_STRIPE_ACCOUNT_ID } from "../../artifacts/api-server/src/lib/stripeAccounts.ts";
import { enrollPaidSubscriberJourney } from "../../artifacts/api-server/src/lib/paidSubscriberJourney.ts";
import { fetchRevenueCatSubscriber } from "../../artifacts/api-server/src/lib/revenuecatClient.ts";
import { verifyRevenueCatSnapshot } from "../../artifacts/api-server/src/lib/revenuecatSubscription.ts";
const Stripe = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("stripe");
const args = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, "").split("=")));
const send = Object.hasOwn(args, "send");
const cutoff = args.cutoff ? new Date(args.cutoff) : new Date();
const monday = new Date(`${cutoff.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T12:00:00Z`);
monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
const start = new Date(`${monday.toISOString().slice(0, 10)}T03:00:00Z`);
const since = Math.floor(start.getTime() / 1000), until = Math.floor(cutoff.getTime() / 1000);
const id = value => typeof value === "string" ? value : value?.id;
const report = { readOnly: !send, from: start.toISOString(), until: cutoff.toISOString(),
  accounts: [], eligible: 0, alreadyWelcomed: 0, pendingExistingWelcome: 0, issues: {}, queuedWelcomes: 0, queuedFollowups: 0 };
const issue = reason => { report.issues[reason] = (report.issues[reason] ?? 0) + 1; };
let db;
try {
  if (!Number.isFinite(cutoff.getTime()) || cutoff > new Date() || until < since) throw Error("Invalid bounded window");
  db = await openExternalSupabase("ibhub-authorized-weekly-paid-onboarding");
  await db.query("begin read only");
  const tables = await db.query(`select exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='claim_supported_artifacts') as typed_claim`);
  if (!tables.rows[0]?.typed_claim) throw Error("Typed queue claim required before adding a job type");
  const plans = (await db.query("select to_jsonb(p) as data from public.plans p")).rows.map(r => r.data);
  const profiles = (await db.query(`select to_jsonb(p) data from public.profiles p
    where coalesce(p.stripe_subscription_id,'')<>'' or p.annual_plan_expires_at>now()`)).rows.map(r => r.data);
  const welcomes = (await db.query(`select status,payload,idempotency_key from public.artifact_queue
    where (type='transactionalEmailJob' and payload->>'kind'='subscriptionActivated')
       or type='paidSubscriberJourneyV1'`)).rows;
  await db.query("rollback");
  const pricePlans = new Map();
  for (const p of plans) for (const field of ["stripe_price_id", "stripe_price_id_annual_recurring", "stripe_price_id_annual_onetime"])
    if (p[field]) pricePlans.set(p[field], p.id);
  for (const [plan, prices] of Object.entries(NEW_STRIPE_PRICES)) {
    pricePlans.set(prices.monthly, plan); pricePlans.set(prices.annual, plan);
  }
  const cohort = new Map();
  const ambiguous = new Set();
  const include = (profile, value) => {
    if (ambiguous.has(profile.id)) return;
    if (cohort.has(profile.id)) { issue("multiple_weekly_contracts_require_review"); cohort.delete(profile.id); ambiguous.add(profile.id); return; }
    cohort.set(profile.id, { userId: profile.id, ...value, startedAt: new Date().toISOString() });
  };
  for (const account of ["legacy", "new"]) {
    try {
      const key = process.env[account === "new" ? "STRIPE_NEW_SECRET_KEY" : "STRIPE_SECRET_KEY"];
      if (!key) throw Error("unavailable");
      const stripe = new Stripe(key, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0 });
      const identity = await stripe.accounts.retrieve();
      if ((account === "new") !== (identity.id === NEW_STRIPE_ACCOUNT_ID)) throw Error("identity");
      const invoices = [];
      for await (const invoice of stripe.invoices.list({ status: "paid", created: { gte: since, lte: until }, limit: 100 })) {
        if (invoices.length >= 500) throw Error("scope_bound");
        invoices.push(invoice);
      }
      const handled = new Set();
      let renewalsExcluded = 0;
      for (const invoice of invoices) {
        if (invoice.billing_reason !== "subscription_create") { renewalsExcluded++; continue; }
        if (!invoice.livemode || invoice.amount_paid <= 0) continue;
        const subId = id(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);
        if (!subId || handled.has(subId)) continue;
        handled.add(subId);
        const sub = await stripe.subscriptions.retrieve(subId, { expand: ["items.data.price"] });
        if (sub.created < since || sub.created > until || sub.status !== "active") continue;
        const item = sub.items.data[0], planId = pricePlans.get(id(item?.price));
        const matches = profiles.filter(p => p.stripe_subscription_id === sub.id
          && (p.stripe_subscription_account ?? "legacy") === account
          && p[account === "new" ? "stripe_new_customer_id" : "stripe_customer_id"] === id(sub.customer));
        if (matches.length !== 1 || !planId || matches[0].plan !== planId || matches[0].stripe_subscription_status !== "active") {
          issue("paid_contract_profile_or_plan_mismatch"); continue;
        }
        include(matches[0], { planId, provider: "stripe", billingCycle: item.price.recurring?.interval === "year" ? "anual" : "mensal",
          activationKey: `stripe:${sub.id}:${planId}`, paymentConfirmed: true });
      }
      // Legacy annual one-time contracts are not credit packs or renewals.
      let count = 0;
      for await (const session of stripe.checkout.sessions.list({ created: { gte: since, lte: until }, limit: 100 })) {
        if (++count > 500) throw Error("scope_bound");
        if (session.mode !== "payment" || session.payment_status !== "paid" || session.status !== "complete"
          || session.metadata?.annual_mode !== "onetime" || session.metadata?.credit_package_id || !session.livemode) continue;
        const profile = profiles.find(p => p.id === session.metadata?.supabase_user_id && p.annual_plan_expires_at > new Date().toISOString());
        if (!profile || profile.plan !== session.metadata?.plan) { issue("annual_onetime_requires_review"); continue; }
        include(profile, { planId: profile.plan, provider: "stripe", billingCycle: "anual",
          activationKey: `stripe-annual:${session.id}:${profile.plan}`, paymentConfirmed: true });
      }
      report.accounts.push({ provider: `stripe_${account}`, available: true, renewalsExcluded });
    } catch { report.accounts.push({ provider: `stripe_${account}`, available: false }); issue(`stripe_${account}_unavailable`); }
  }
  let appleChecked = 0;
  for (const profile of profiles.filter(p => p.stripe_subscription_id?.startsWith("revenuecat:"))) {
    appleChecked++;
    try {
      const response = await fetchRevenueCatSubscriber(profile.id);
      if (!response.ok) throw Error("unavailable");
      const verified = verifyRevenueCatSnapshot(await response.json());
      const entries = Object.values(verified.snapshot.subscriber.subscriptions ?? {});
      const purchases = entries.filter(s => s.is_sandbox === false && s.store === "app_store" && !s.refunded_at
        && Date.parse(s.original_purchase_date ?? "") >= start.getTime() && Date.parse(s.original_purchase_date ?? "") <= cutoff.getTime());
      if (!purchases.length) continue;
      if (purchases.length !== 1 || !["normal", "intro"].includes(purchases[0].period_type)
        || verified.plan !== profile.plan || verified.plan === "gratuito") { issue("apple_payment_requires_review"); continue; }
      include(profile, { planId: profile.plan, provider: "apple", billingCycle: "mensal",
        activationKey: `revenuecat:${profile.id}:${profile.plan}:${verified.accessUntil ?? "lifetime"}`, paymentConfirmed: false });
    } catch { issue("apple_verification_unavailable"); }
  }
  report.accounts.push({ provider: "apple", profilesChecked: appleChecked });
  const eligible = [];
  for (const value of cohort.values()) {
    const matching = welcomes.filter(w => w.payload?.contactProfileId === value.userId
      || (w.payload?.userId === value.userId && w.payload?.activationKey === value.activationKey && w.payload?.stage === "welcome"));
    const already = matching.some(w => w.status === "completed" && (w.payload?.outcome === "accepted"
      || (w.payload?.html?.includes("calendly.com/lucas-lima-idealbi/boas-vindas-ao-ibhub")
        && w.payload?.cc?.some(c => c.email?.toLowerCase() === "lucas.lima@idealbi.com.br"))));
    if (already) { report.alreadyWelcomed++; continue; }
    if (matching.some(w => ["pending", "running"].includes(w.status))) { report.pendingExistingWelcome++; continue; }
    eligible.push(value);
  }
  report.eligible = eligible.length;
  if (send) {
    if (Object.keys(report.issues).length) throw Error("Incomplete verification; refusing batch send");
    if (Number(args.expected) !== eligible.length || eligible.length > 100) throw Error("Authorized cohort count mismatch");
    const queued = [];
    for (const value of eligible) {
      const jobs = await enrollPaidSubscriberJourney(value, true);
      report.queuedWelcomes++; report.queuedFollowups += jobs.length - 1;
      queued.push(...jobs.map(j => ({ id: j.id, stage: j.payload.stage })));
    }
    const receiptDir = new URL("../../generated-artifacts/onboarding/", import.meta.url);
    await mkdir(receiptDir, { recursive: true });
    await writeFile(new URL(`weekly-${start.toISOString().slice(0, 10)}-queue.json`, receiptDir), JSON.stringify({ report, jobs: queued }, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.log(JSON.stringify({ ...report, failed: true, reason: error.code ? "database_unavailable" : error.message }));
  process.exitCode = 1;
} finally { if (db) await db.end(); }
