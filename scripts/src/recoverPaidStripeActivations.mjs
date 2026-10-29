// Explicitly authorized incident recovery. Stripe operations are GET-only.
// Scope is a fixed paid-at interval + expected count, never a broad backfill.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";
const Stripe = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("stripe");
const idOf = object => typeof object === "string" ? object : object?.id;

export function recoveryPatch(profile, candidate) {
  const { subscription: sub, session, invoice, plan } = candidate;
  if (!["active", "trialing"].includes(sub.status) || invoice.status !== "paid" || invoice.amount_paid <= 0) throw Error("Unpaid or inactive");
  if (!plan || !session || session.payment_status !== "paid" || session.mode !== "subscription") throw Error("Checkout not confirmed");
  if (idOf(session.subscription) !== sub.id || idOf(invoice.parent?.subscription_details?.subscription ?? invoice.subscription) !== sub.id) throw Error("Subscription identity mismatch");
  if (session.metadata?.supabase_user_id !== profile.id || profile.stripe_new_customer_id !== idOf(session.customer)
    || idOf(invoice.customer) !== idOf(session.customer) || idOf(sub.customer) !== idOf(session.customer)) throw Error("Customer identity mismatch");
  const expiry = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
  if (!Number.isFinite(expiry) || expiry * 1000 <= Date.now() || !Number.isFinite(sub.billing_cycle_anchor)) throw Error("Invalid provider period");
  if (profile.stripe_subscription_id && profile.stripe_subscription_id !== sub.id) throw Error("Another subscription is linked");
  if (!["gratuito", "free", plan].includes(profile.plan)) throw Error("Conflicting plan must be reviewed");
  if (profile.plan === plan && (profile.stripe_subscription_account !== "new" || profile.stripe_subscription_id !== sub.id)) throw Error("Ambiguous paid profile");
  return { plan, subscriptionId: sub.id, status: sub.status, account: "new",
    expiry: new Date(expiry * 1000).toISOString(), billingDay: new Date(sub.billing_cycle_anchor * 1000).getUTCDate() };
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map(arg => arg.replace(/^--/, "").split("=")));
  if (!["check", "apply"].includes(args.mode)) throw Error("Explicit mode required");
  const start = Date.parse(args.from), end = Date.parse(args.until), expected = Number(args.expected);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || !Number.isInteger(expected) || expected < 1 || expected > 20) throw Error("Explicit bounded scope required");
  let db, phase = "provider";
  try {
    const stripe = new Stripe(process.env.STRIPE_NEW_SECRET_KEY, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0 });
    if ((await stripe.accounts.retrieve()).id !== "acct_1UQTTwQm4E2r8Aup") throw Error("Wrong merchant");
    const source = await readFile(new URL("../../artifacts/api-server/src/lib/stripeAccounts.ts", import.meta.url), "utf8");
    const pricePlans = new Map();
    for (const match of source.matchAll(/(\w+): \{ monthly: "([^"]+)", annual: "([^"]+)"/g)) {
      pricePlans.set(match[2], match[1]); pricePlans.set(match[3], match[1]);
    }
    const sessions = [];
    for await (const s of stripe.checkout.sessions.list({ created: { gte: Math.floor(start / 1000) - 86400, lte: Math.floor(end / 1000) }, limit: 100 })) {
      if (sessions.length > 1000) throw Error("Scope too large");
      sessions.push(s);
    }
    const invoices = [];
    let scanned = 0;
    for await (const i of stripe.invoices.list({ status: "paid", limit: 100 })) {
      if (++scanned > 10000) throw Error("Scope too large");
      const paidAt = i.status_transitions?.paid_at * 1000;
      if (paidAt >= start && paidAt <= end && i.billing_reason === "subscription_create") invoices.push(i);
    }
    if (invoices.length !== expected) throw Error("Authorized scope count changed");
    const candidates = [];
    for (const original of invoices) {
      const invoice = await stripe.invoices.retrieve(original.id);
      const subId = idOf(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);
      const subscription = await stripe.subscriptions.retrieve(subId);
      const session = sessions.find(s => idOf(s.subscription) === subId);
      const price = subscription.items.data[0]?.price;
      if (subscription.items.data.length !== 1 || !price?.livemode || !price.active || price.currency !== "brl") throw Error("Invalid catalogue product");
      const plan = pricePlans.get(price.id);
      if (!plan || !session?.metadata?.supabase_user_id) throw Error("Missing verified linkage");
      // A refund or dispute requires review, never automatic reactivation.
      for await (const charge of stripe.charges.list({ customer: idOf(subscription.customer), created: { gte: Math.floor(start / 1000) - 86400 }, limit: 100 })) {
        if (charge.amount_refunded > 0 || charge.disputed) throw Error("Refund or dispute requires review");
      }
      candidates.push({ invoice, subscription, session, plan, userId: session.metadata.supabase_user_id });
    }
    if (new Set(candidates.map(c => c.userId)).size !== expected) throw Error("Duplicate beneficiary");
    candidates.sort((a, b) => a.userId.localeCompare(b.userId));
    phase = "locked-database-recovery";
    db = await openExternalSupabase("ibhub-authorized-stripe-activation-recovery");
    await db.query("begin isolation level serializable");
    await db.query("set local lock_timeout='5s'");
    const ids = candidates.map(c => c.userId);
    const profiles = (await db.query("select id,to_jsonb(p) data from public.profiles p where id::text=any($1::text[]) order by id for update", [ids])).rows;
    if (profiles.length !== expected) throw Error("Profile count mismatch");
    const unchangedOthers = async () => {
      const hashes = [];
      for (const table of ["profiles", "ai_search_credits", "ai_ia_credits", "bi_reveal_credits"]) {
        const field = table === "profiles" ? "id" : "user_id";
        hashes.push((await db.query(`select md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' order by ${field}),'')) digest
          from public.${table} t where not (${field}::text=any($1::text[]))`, [ids])).rows[0].digest);
      }
      return JSON.stringify(hashes);
    };
    const beforeOthers = await unchangedOthers();
    const result = [];
    for (const candidate of candidates) {
      const profile = profiles.find(p => p.id === candidate.userId).data;
      const patch = recoveryPatch(profile, candidate);
      if (args.mode === "check") { result.push({ name: profile.full_name?.trim(), plan: patch.plan, validated: true }); continue; }
      const alreadyActive = profile.plan === patch.plan && profile.stripe_subscription_id === patch.subscriptionId
        && profile.stripe_subscription_status === patch.status && Date.parse(profile.stripe_current_period_end) === Date.parse(patch.expiry);
      if (!alreadyActive) {
        await db.query(`update public.profiles set plan=$2,stripe_subscription_id=$3,stripe_subscription_status=$4,
          stripe_subscription_account=$5,stripe_current_period_end=$6,billing_day=$7 where id=$1`,
          [profile.id, patch.plan, patch.subscriptionId, patch.status, patch.account, patch.expiry, patch.billingDay]);
      }
      const current = (await db.query(`select p.plan,p.stripe_subscription_id,p.stripe_subscription_account,p.stripe_current_period_end,
        p.reveal_credits_override,c.ai_search_credits,c.reveal_credits,
        a.credits_total ai_total,a.credits_remaining ai_remaining,m.credits_total mirror_total,m.credits_remaining mirror_remaining,
        r.credits_total reveal_total,r.credits_remaining reveal_remaining
        from public.profiles p join public.plans c on c.id=p.plan
        left join public.ai_search_credits a on a.user_id=p.id
        left join public.ai_ia_credits m on m.user_id=p.id
        left join public.bi_reveal_credits r on r.user_id=p.id where p.id=$1`, [profile.id])).rows[0];
      if (current.plan !== patch.plan || current.stripe_subscription_account !== "new" || current.stripe_subscription_id !== patch.subscriptionId
        || new Date(current.stripe_current_period_end).getTime() !== Date.parse(patch.expiry)
        || current.ai_total !== current.ai_search_credits || current.mirror_total !== current.ai_total
        || current.mirror_remaining !== current.ai_remaining
        || current.reveal_total !== (current.reveal_credits_override ?? current.reveal_credits)) throw Error("Post-activation verification failed");
      result.push({ name: profile.full_name?.trim(), plan: current.plan, alreadyActive,
        expiry: patch.expiry, aiQuota: current.ai_total, aiAvailable: current.ai_remaining,
        revealQuota: current.reveal_total, revealsAvailable: current.reveal_remaining });
    }
    if (beforeOthers !== await unchangedOthers()) throw Error("Unrelated users changed");
    await db.query(args.mode === "apply" ? "commit" : "rollback");
    console.log(JSON.stringify({ success: true, mode: args.mode, providerWrites: 0, unrelatedProfilesAndWalletsUnchanged: true, confirmed: result.length, result }, null, 2));
  } catch (error) {
    if (db) await db.query("rollback").catch(() => {});
    console.error(JSON.stringify({ success: false, phase, code: error.code ?? error.type ?? "verification_failed",
      reason: error.type || error.code ? "Provider/database operation failed" : error.message, committed: false }));
    process.exitCode = 1;
  } finally { if (db) await db.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
