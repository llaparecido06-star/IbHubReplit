// Read-only audit against the application's external Supabase and both Stripe accounts.
// No report is saved. Never prints credentials, provider IDs, emails or payment details.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const { Client } = require("pg");
const Stripe = require("stripe");
const now = new Date();
const day = new Date(`${now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00Z`);
day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
const since = new Date(day.getTime() + 3 * 3600000);
const unixStart = Math.floor(since.getTime() / 1000);
const report = { readOnly: true, fromBRT: since.toISOString(), until: now.toISOString(), accounts: [], cases: [] };
const idOf = value => typeof value === "string" ? value : value?.id;
let db, phase = "verified-external-target";
try {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) throw Error("Target mismatch");
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const response = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt", { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error("Official CA unavailable");
  db = new Client({ connectionString: url.toString(), ssl: { ca: await response.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12000, statement_timeout: 30000, application_name: "ibhub-readonly-stripe-audit" });
  await db.connect();
  const newCatalog = await readFile(new URL("../../artifacts/api-server/src/lib/stripeAccounts.ts", import.meta.url), "utf8");
  const paid = [];
  for (const account of ["legacy", "new"]) {
    phase = `provider-${account}`;
    const key = process.env[account === "new" ? "STRIPE_NEW_SECRET_KEY" : "STRIPE_SECRET_KEY"];
    if (!key) { report.accounts.push({ account, available: false, reason: "missing_configuration" }); continue; }
    const stripe = new Stripe(key, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0 });
    try {
      const identity = await stripe.accounts.retrieve();
      if (account === "new" && identity.id !== "acct_1UQTTwQm4E2r8Aup") throw Error("Merchant identity mismatch");
      const sessions = [];
      for await (const s of stripe.checkout.sessions.list({ created: { gte: unixStart }, limit: 100 })) {
        if (sessions.length >= 10000) throw Error("Session audit bound reached");
        sessions.push(s);
      }
      const invoices = [];
      let scanned = 0;
      for await (const invoice of stripe.invoices.list({ status: "paid", limit: 100 })) {
        if (++scanned > 10000) throw Error("Invoice audit bound reached");
        if (invoice.status_transitions?.paid_at >= unixStart) invoices.push(invoice);
      }
      const events = [];
      for await (const event of stripe.events.list({ created: { gte: unixStart }, limit: 100 })) {
        if (events.length >= 10000) throw Error("Event audit bound reached");
        events.push(event);
      }
      report.accounts.push({ account, available: true, paidInvoices: invoices.length, completedPaidCheckouts: sessions.filter(s => s.status === "complete" && s.payment_status === "paid").length });
      const handled = new Set();
      for (const invoice of invoices) {
        const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);
        if (!subscriptionId) { report.cases.push({ account, kind: "paid_non_subscription_invoice", amount: invoice.amount_paid / 100 }); continue; }
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const session = sessions.find(s => idOf(s.subscription) === subscriptionId);
        const customerId = idOf(invoice.customer);
        const customer = await stripe.customers.retrieve(customerId);
        paid.push({ account, invoice, subscription, session, customer, events });
        handled.add(subscriptionId);
      }
      for (const session of sessions.filter(s => s.status === "complete" && s.payment_status === "paid" && s.mode === "subscription")) {
        const subscriptionId = idOf(session.subscription);
        if (handled.has(subscriptionId)) continue;
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const customer = await stripe.customers.retrieve(idOf(session.customer));
        paid.push({ account, subscription, session, customer, events });
      }
    } catch (error) {
      report.accounts.push({ account, available: false, reason: error.type ?? error.code ?? "provider_read_failed" });
    }
  }
  phase = "readonly-database-snapshot";
  await db.query("begin isolation level repeatable read read only");
  const plans = (await db.query("select to_jsonb(p) data from public.plans p")).rows.map(r => r.data);
  const prices = new Map();
  for (const p of plans) for (const field of ["stripe_price_id", "stripe_price_id_annual_recurring", "stripe_price_id_annual_onetime"])
    if (p[field]) prices.set(p[field], p.id);
  for (const m of newCatalog.matchAll(/(\w+): \{ monthly: "([^"]+)", annual: "([^"]+)"/g)) { prices.set(m[2], m[1]); prices.set(m[3], m[1]); }
  for (const purchase of paid) {
    const { account, subscription: sub, session, customer, invoice, events } = purchase;
    const ids = [...new Set([session?.metadata?.supabase_user_id, sub.metadata?.supabase_user_id].filter(Boolean))];
    const customerId = idOf(customer);
    const email = customer.email ?? invoice?.customer_email ?? session?.customer_details?.email ?? "";
    const matches = (await db.query(`select distinct p.id,to_jsonb(p) data from public.profiles p
      left join auth.users u on u.id::text in (p.id::text,to_jsonb(p)->>'user_id')
      where p.id::text=any($1::text[]) or to_jsonb(p)->>'user_id'=any($1::text[])
      or to_jsonb(p)->>'stripe_customer_id'=$2 or to_jsonb(p)->>'stripe_new_customer_id'=$2
      or to_jsonb(p)->>'stripe_subscription_id'=$3 or ($4<>'' and lower(u.email)=lower($4))`,
      [ids, customerId, sub.id, email])).rows;
    const item = sub.items.data[0];
    const expectedPlan = prices.get(idOf(item?.price));
    const providerExpiry = sub.current_period_end ?? item?.current_period_end;
    const entry = { account, name: matches.length === 1 ? matches[0].data.full_name : "(vínculo ausente ou ambíguo)",
      paidAt: invoice?.status_transitions?.paid_at ? new Date(invoice.status_transitions.paid_at * 1000).toISOString() : null,
      amount: invoice ? invoice.amount_paid / 100 : session.amount_total / 100, currency: invoice?.currency ?? session.currency,
      providerStatus: sub.status, expectedPlan, providerExpiry: providerExpiry ? new Date(providerExpiry * 1000).toISOString() : null,
      matchedProfiles: matches.length, issues: [] };
    if (matches.length !== 1) entry.issues.push("profile_link_missing_or_ambiguous");
    if (!expectedPlan) entry.issues.push("unrecognized_provider_price");
    const relevantEvents = events.filter(e => {
      const obj = e.data.object;
      return idOf(obj.customer) === customerId || obj.id === sub.id || obj.id === session?.id || obj.id === invoice?.id;
    });
    const eventRows = relevantEvents.length ? (await db.query("select event_id,state from public.stripe_account_events where account=$1 and event_id=any($2::text[])", [account, relevantEvents.map(e => e.id)])).rows : [];
    entry.events = relevantEvents.map(e => ({ type: e.type, pendingWebhooks: e.pending_webhooks, serverState: eventRows.find(r => r.event_id === e.id)?.state ?? "unrecorded" }));
    if (matches.length === 1) {
      const profile = matches[0].data;
      entry.currentPlan = profile.plan;
      entry.recordedStatus = profile.stripe_subscription_status;
      entry.recordedAccount = profile.stripe_subscription_account;
      entry.recordedExpiry = profile.stripe_current_period_end;
      entry.revealOverride = profile.reveal_credits_override;
      entry.revealOverrideSource = profile.reveal_credits_override_source;
      entry.subscriptionLinked = profile.stripe_subscription_id === sub.id;
      if (["active", "trialing"].includes(sub.status)) {
        if (profile.plan !== expectedPlan) entry.issues.push("plan_mismatch");
        if (!entry.subscriptionLinked) entry.issues.push("subscription_link_mismatch");
        if ((profile.stripe_subscription_account ?? "legacy") !== account) entry.issues.push("account_mismatch");
        if (!profile.stripe_current_period_end || Math.abs(Date.parse(profile.stripe_current_period_end) - providerExpiry * 1000) > 1000) entry.issues.push("expiry_mismatch");
      } else entry.issues.push("provider_not_active_requires_separate_review");
      const plan = plans.find(p => p.id === expectedPlan);
      entry.catalog = plan ? { ai: plan.ai_search_credits, reveals: plan.reveal_credits } : null;
      entry.wallets = {};
      for (const table of ["ai_search_credits", "ai_ia_credits", "bi_reveal_credits"]) {
        const wallet = (await db.query(`select to_jsonb(w) data from public.${table} w where user_id=$1`, [profile.id])).rows[0]?.data;
        entry.wallets[table] = wallet ? Object.fromEntries(["credits_remaining", "credits_total", "period_start", "one_time_credits", "one_time_expires_at"].map(k => [k, wallet[k]])) : null;
      }
      const ai = entry.wallets.ai_search_credits;
      const reveal = entry.wallets.bi_reveal_credits;
      if (ai?.credits_total !== plan?.ai_search_credits) entry.issues.push("ai_quota_mismatch");
      if (profile.reveal_credits_override === 0 && plan?.reveal_credits > 0) entry.issues.push("zero_reveal_override_requires_provenance_review");
      if (reveal?.credits_total !== (profile.reveal_credits_override ?? plan?.reveal_credits)) entry.issues.push("reveal_wallet_quota_mismatch");
    }
    report.cases.push(entry);
  }
  const installed = (await db.query("select to_regprocedure('public.sync_paid_reveal_activation()') is not null installed")).rows[0].installed;
  report.revealActivationPolicyInstalled = installed;
  await db.query("rollback");
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  if (db) await db.query("rollback").catch(() => {});
  console.error(JSON.stringify({ auditFailed: true, phase, code: error.code ?? error.type ?? "read_failed", writes: 0 }));
  process.exitCode = 1;
} finally { if (db) await db.end(); }
