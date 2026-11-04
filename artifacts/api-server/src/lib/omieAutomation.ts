import type Stripe from "stripe";
import { createHash } from "node:crypto";
import { NEW_STRIPE_ACCOUNT_ID, stripeClient, verifyNewStripeIdentity, type StripeAccount } from "./stripeAccounts.js";
import { omiePreviewDb, idOf } from "./omiePreview.js";
import { batchDbError, type BatchDb } from "./omieBatchStore.js";
import { BatchError } from "./omieBatchModel.js";
import { acceptedAutoEvents, type AutoCase, type AutoControl } from "./omieAutomationModel.js";

export const OMIE_REQUIRED_TOPICS = ["invoice.paid", "checkout.session.completed",
  "checkout.session.async_payment_succeeded", "charge.refunded", "charge.dispute.created", "charge.dispute.updated"] as const;
export async function verifyAutomaticDestination(expected?: AutoControl["webhook"], stripe = stripeClient("new")) {
  await verifyNewStripeIdentity(stripe);
  const page = await stripe.webhookEndpoints.list({ limit: 100 });
  const endpoints = page.data.filter(e => {
    try { const u = new URL(e.url); return e.status === "enabled" && u.protocol === "https:"
      && u.pathname === "/api/stripe/webhook" && !u.username && !u.password; } catch { return false; }
  });
  if (page.has_more || endpoints.length !== 1) throw new BatchError("webhook_configuration_requires_review");
  const endpoint = endpoints[0]!;
  if (!OMIE_REQUIRED_TOPICS.every(t => endpoint.enabled_events.includes("*") || endpoint.enabled_events.includes(t)))
    throw new BatchError("webhook_configuration_requires_review");
  const value = { endpointId: endpoint.id, urlFingerprint: createHash("sha256").update(endpoint.url).digest("hex"),
    host: new URL(endpoint.url).hostname };
  if (expected && (value.endpointId !== expected.endpointId || value.urlFingerprint !== expected.urlFingerprint))
    throw new BatchError("webhook_configuration_requires_review");
  return value;
}

export async function autoRpc<T>(db: BatchDb, name: string, args: Record<string, unknown>): Promise<T> {
  const r = await db.rpc(name, args); if (r.error) batchDbError(r.error); return r.data as T;
}
export async function readAutoControl(db: BatchDb): Promise<AutoControl> {
  const r = await db.from("omie_finance_automation").select("*").eq("singleton", true).single();
  if (r.error || !r.data) batchDbError(r.error);
  return r.data as AutoControl;
}
export async function readAutoCase(db: BatchDb, id: string): Promise<AutoCase> {
  const r = await db.from("omie_finance_events").select("*").eq("id", id).maybeSingle();
  if (r.error) batchDbError(r.error);
  if (!r.data) throw new BatchError("event_not_found", 404);
  return r.data as AutoCase;
}
/** Called ONLY after independent Stripe signature verification; never log event content. */
export async function captureOmieSale(account: StripeAccount, event: Stripe.Event, db?: BatchDb) {
  if (account !== "new" || !acceptedAutoEvents.has(event.type) || event.livemode !== true) return null;
  const objectId = idOf(event.data.object);
  if (!objectId) throw new BatchError("invalid_event", 400);
  return autoRpc<AutoCase | null>(db ?? omiePreviewDb(), "omie_automation_capture", { p_merchant: NEW_STRIPE_ACCOUNT_ID,
    p_event: event.id, p_type: event.type, p_created: new Date(event.created * 1000).toISOString(), p_object: objectId });
}
/** Resolve a single provider-authenticated payment; never guess from a current subscription invoice. */
export async function resolveAutomaticCharge(e: AutoCase, stripe: Stripe = stripeClient("new")): Promise<Stripe.Charge> {
  await verifyNewStripeIdentity(stripe);
  async function fromIntent(id: string) {
    const pi = await stripe.paymentIntents.retrieve(id, { expand: ["latest_charge.balance_transaction"] });
    if (pi.status !== "succeeded" || !pi.latest_charge) throw new BatchError("payment_not_captured");
    const chargeId = idOf(pi.latest_charge);
    if (!chargeId) throw new BatchError("payment_identity_requires_review");
    return typeof pi.latest_charge === "string"
      ? stripe.charges.retrieve(chargeId, { expand: ["balance_transaction"] }) : pi.latest_charge;
  }
  async function fromInvoice(id: string) {
    const inv = await stripe.invoices.retrieve(id, { expand: ["payments"] });
    if (inv.status !== "paid" || inv.amount_paid <= 0) throw new BatchError("payment_not_captured");
    // List all links: truncated expansions must not establish uniqueness.
    const links = await stripe.invoicePayments.list({ invoice: id, limit: 100 });
    if (links.has_more || links.data.length !== 1 || links.data[0]!.status !== "paid")
      throw new BatchError("payment_identity_requires_review");
    const payment = links.data[0]!.payment;
    const charge = idOf(payment.charge), intent = idOf(payment.payment_intent);
    if (charge) return stripe.charges.retrieve(charge, { expand: ["balance_transaction"] });
    if (intent) return fromIntent(intent);
    throw new BatchError("payment_identity_requires_review");
  }
  if (e.event_type.startsWith("charge.dispute.")) {
    const dispute = await stripe.disputes.retrieve(e.object_id);
    const charge = idOf(dispute.charge); if (!charge) throw new BatchError("payment_identity_requires_review");
    return stripe.charges.retrieve(charge, { expand: ["balance_transaction"] });
  }
  if (e.event_type.startsWith("charge.")) return stripe.charges.retrieve(e.object_id, { expand: ["balance_transaction"] });
  if (e.event_type === "invoice.paid") return fromInvoice(e.object_id);
  const session = await stripe.checkout.sessions.retrieve(e.object_id);
  if (session.status !== "complete" || session.payment_status !== "paid") throw new BatchError("payment_not_captured");
  const invoice = idOf(session.invoice), intent = idOf(session.payment_intent);
  if (invoice) return fromInvoice(invoice);
  if (intent) return fromIntent(intent);
  throw new BatchError("payment_identity_requires_review");
}
