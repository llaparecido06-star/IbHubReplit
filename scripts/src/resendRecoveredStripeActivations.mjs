// Provider-authenticated redelivery of existing events, not a synthetic webhook.
// Uses Stripe CLI's documented implementation:
// github.com/stripe/stripe-cli/blob/master/pkg/cmd/resource/events_resend.go
import { createRequire } from "node:module";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";
const Stripe = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("stripe");
const args = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, "").split("=")));
const start = Date.parse(args.from), end = Date.parse(args.until), expected = Number(args.expected);
const idOf = object => typeof object === "string" ? object : object?.id;
let db, phase = "scope";
try {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || !(expected >= 1 && expected <= 20)) throw Error("Invalid bounded scope");
  const production = new URL(args.production);
  if (production.protocol !== "https:" || production.username || production.password) throw Error("Invalid verified production URL");
  const stripe = new Stripe(process.env.STRIPE_NEW_SECRET_KEY, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 0 });
  if ((await stripe.accounts.retrieve()).id !== "acct_1UQTTwQm4E2r8Aup") throw Error("Wrong merchant");
  const endpoints = (await stripe.webhookEndpoints.list({ limit: 100 })).data.filter(e =>
    e.status === "enabled" && e.url === new URL("/api/stripe/webhook", production).href
    && (e.enabled_events.includes("checkout.session.completed") || e.enabled_events.includes("*")));
  if (endpoints.length !== 1) throw Error("Webhook destination ambiguous");
  const events = [];
  for await (const e of stripe.events.list({ types: ["checkout.session.completed"], created: { gte: Math.floor(start / 1000), lte: Math.floor(end / 1000) }, limit: 100 })) {
    if (e.data.object.mode === "subscription" && e.data.object.payment_status === "paid") events.push(e);
    if (events.length > expected) throw Error("Authorized event scope exceeded");
  }
  if (events.length !== expected) throw Error("Authorized event count mismatch");
  db = await openExternalSupabase("ibhub-authorized-stripe-event-redelivery");
  await db.query("begin read only");
  phase = "verify-recovered-access";
  const deliveries = [];
  for (const e of events) {
    const session = e.data.object;
    const sub = await stripe.subscriptions.retrieve(idOf(session.subscription));
    if (!["active", "trialing"].includes(sub.status) || e.account) throw Error("Provider state requires review");
    const p = (await db.query("select stripe_subscription_id,stripe_subscription_account,stripe_new_customer_id,plan from public.profiles where id::text=$1", [session.metadata?.supabase_user_id])).rows[0];
    if (!p || p.stripe_subscription_id !== sub.id || p.stripe_subscription_account !== "new"
      || p.stripe_new_customer_id !== idOf(session.customer) || ["gratuito", "free"].includes(p.plan)) throw Error("Access not recovered");
    const before = (await db.query("select state from public.stripe_account_events where account='new' and event_id=$1", [e.id])).rows[0]?.state;
    if (before !== "retry" && before !== "done") throw Error("Unexpected event lease state");
    deliveries.push({ event: e, before });
  }
  phase = "provider-redelivery";
  for (const { event, before } of deliveries) {
    if (before === "done") continue;
    const response = await fetch(`https://api.stripe.com/v1/events/${encodeURIComponent(event.id)}/retry`, {
      method: "POST", headers: { Authorization: `Bearer ${process.env.STRIPE_NEW_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ webhook_endpoint: endpoints[0].id }), signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw Error(`Provider redelivery HTTP ${response.status}`);
    await response.arrayBuffer(); // Never log provider payloads.
  }
  phase = "confirm-server-acknowledgement";
  const result = [];
  for (const { event, before } of deliveries) {
    const current = await stripe.events.retrieve(event.id);
    const state = (await db.query("select state from public.stripe_account_events where account='new' and event_id=$1", [event.id])).rows[0]?.state;
    result.push({ alreadyDone: before === "done", serverState: state, pendingProviderDeliveries: current.pending_webhooks });
  }
  await db.query("rollback");
  console.log(JSON.stringify({ redeliveryRequested: true, syntheticSignatures: 0, newPurchases: 0,
    events: result.length, allAcknowledged: result.every(r => r.serverState === "done" && r.pendingProviderDeliveries === 0), result }, null, 2));
} catch (error) {
  if (db) await db.query("rollback").catch(() => {});
  console.error(JSON.stringify({ redeliveryFailed: true, phase, reason: error.type || error.code ? "Provider/database failure" : error.message, newPurchases: 0 }));
  process.exitCode = 1;
} finally { if (db) await db.end(); }
