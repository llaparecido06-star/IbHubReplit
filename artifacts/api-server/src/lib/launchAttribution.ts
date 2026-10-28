import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LaunchOfferError } from "./launchOffer.js";

export const LAUNCH_REPRESENTATIVES = [
  { code: "jeanstelmach", coupon: "JEAN50", name: "Jean" },
  { code: "bruno", coupon: "BRUNO50", name: "Bruno" },
  { code: "prowine", coupon: "PROWINE50", name: "ProWine" },
  { code: "karinekds", coupon: "KARINE50", name: "Karine" },
  { code: "absrs", coupon: "ABSRS50", name: "ABSRS" },
] as const;
const EVENT = "ibhub-lancamento-outubro-2026";

export function parseLaunchReferral(value: unknown, coupon = false): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > 64 || !/^[a-zA-Z0-9-]+$/.test(value)) {
    throw new LaunchOfferError("Código de indicação inválido.", 400);
  }
  return coupon ? value.toUpperCase() : value.toLowerCase();
}

/** Only server-owned, active event links may enter payment metadata. */
export async function resolveLaunchAttribution(db: SupabaseClient, input: {
  email: string | null; referralCode?: unknown; referralCoupon?: unknown;
}) {
  const link = parseLaunchReferral(input.referralCode);
  const coupon = parseLaunchReferral(input.referralCoupon, true);
  const explicit = coupon ? LAUNCH_REPRESENTATIVES.find(r => r.coupon === coupon) : undefined;
  if (coupon && !explicit) throw new LaunchOfferError("Cupom de representante não encontrado.", 400);
  let origin: string | undefined;
  if (input.email) {
    const { data, error } = await db.from("event_registrations").select("referral_link_id")
      .eq("event_slug", EVENT).eq("email", input.email.trim().toLowerCase()).maybeSingle();
    if (error) throw error;
    if (data?.referral_link_id) {
      const result = await db.from("event_referral_links").select("code")
        .eq("id", data.referral_link_id).eq("event_slug", EVENT).maybeSingle();
      if (result.error) throw result.error;
      origin = result.data?.code;
    }
  }
  const sale = explicit?.code ?? link ?? origin;
  if (!sale) return { metadata: {} as Record<string, string>, promotionCode: undefined };
  const { data, error } = await db.from("event_referral_links").select("code,active")
    .eq("event_slug", EVENT).eq("code", sale).maybeSingle();
  if (error) throw error;
  if (!data?.active) {
    // Historical origin remains historical; disabled links cannot receive a new sale.
    if (link || coupon) throw new LaunchOfferError("Indicação indisponível. Confira o link ou código.", 400);
    return { metadata: {} as Record<string, string>, promotionCode: undefined };
  }
  const representative = LAUNCH_REPRESENTATIVES.find(r => r.code === sale);
  return {
    promotionCode: representative?.coupon,
    metadata: {
      launch_sale_ref: sale,
      launch_source_ref: origin ?? link ?? sale,
      launch_referral_basis: explicit ? "coupon" : link ? "link" : "registration",
    },
  };
}

const idOf = (value: any): string | undefined => typeof value === "string" ? value : value?.id;

/** Signed events are hints; fetch current provider state before recording money.
 * Ledger writes never grant a plan/credit and cannot change existing attribution.
 */
export async function recordLaunchInvoice(input: {
  stripe: Stripe; db: SupabaseClient; account: string; invoiceId: string;
  resolveOwner: (metadataUser: string | undefined, customerId: string | undefined) => Promise<string | null>;
  resolvePlan: (sub: Stripe.Subscription) => string | null;
}) {
  if (input.account !== "new") return;
  const { stripe, db } = input;
  const invoice = await stripe.invoices.retrieve(input.invoiceId, { expand: ["discounts"] });
  if (invoice.status !== "paid" || invoice.amount_paid <= 0 || invoice.currency !== "brl") return;
  const subId = idOf(invoice.parent?.subscription_details?.subscription) ?? idOf((invoice as any).subscription);
  if (!subId) return; // Credit packs and other one-off payments are not subscription closings.
  const sub = await stripe.subscriptions.retrieve(subId);
  const plan = input.resolvePlan(sub);
  if (!plan || idOf(sub.customer) !== idOf(invoice.customer)) return;
  const prior = await db.from("launch_sales_payments")
    .select("referral_link_id,source_ref,attribution_basis,coupon_code")
    .eq("account", "new").eq("subscription_id", sub.id).eq("initial_payment", true)
    .order("paid_at").limit(1).maybeSingle();
  if (prior.error) throw prior.error;
  let sale = sub.metadata.launch_sale_ref;
  let basis = sub.metadata.launch_referral_basis;
  let coupon: string | undefined;
  for (const discount of invoice.discounts ?? []) {
    if (typeof discount === "string") throw new Error("Invoice discount coverage incomplete");
    const d = discount;
    const promoId = idOf(d.promotion_code);
    if (!promoId) continue;
    const promo = await stripe.promotionCodes.retrieve(promoId);
    const representative = LAUNCH_REPRESENTATIVES.find(r => r.coupon === promo.code.toUpperCase());
    if (representative) { sale = representative.code; basis = "coupon"; coupon = promo.code; break; }
  }
  if (!sale && !prior.data) return;
  const owner = await input.resolveOwner(sub.metadata.supabase_user_id, idOf(invoice.customer));
  if (!owner) throw new Error("Attributed invoice customer not linked");
  let query = db.from("event_referral_links").select("id").eq("event_slug", EVENT);
  query = prior.data ? query.eq("id", prior.data.referral_link_id) : query.eq("code", sale!);
  const { data: link, error } = await query.maybeSingle();
  if (error) throw error;
  if (!link) throw new Error("Attributed invoice representative missing");
  // Handles refunds received before invoice.paid. Do not assume a single card charge.
  const payments = await stripe.invoicePayments.list({ invoice: invoice.id, limit: 100 });
  if (payments.has_more) throw new Error("Invoice payment coverage incomplete");
  const intents = [...new Set(payments.data.map(p => idOf(p.payment.payment_intent)).filter((x): x is string => !!x))];
  const { error: writeError } = await db.from("launch_sales_payments").upsert({
    account: "new", invoice_id: invoice.id, subscription_id: sub.id, user_id: owner,
    referral_link_id: link.id, source_ref: prior.data?.source_ref ?? sub.metadata.launch_source_ref ?? null,
    attribution_basis: prior.data?.attribution_basis ?? basis ?? "link",
    coupon_code: prior.data?.coupon_code ?? coupon ?? null, plan,
    billing_interval: sub.items.data[0]?.price.recurring?.interval ?? null,
    initial_payment: invoice.billing_reason === "subscription_create",
    renewal_payment: invoice.billing_reason === "subscription_cycle",
    paid_cents: invoice.amount_paid, currency: invoice.currency,
    paid_at: new Date((invoice.status_transitions.paid_at ?? invoice.created) * 1000).toISOString(),
    payment_intents: intents,
  }, { onConflict: "account,invoice_id", ignoreDuplicates: true });
  if (writeError) throw writeError;
}

export async function recordLaunchRefund(stripe: Stripe, db: SupabaseClient, account: string, chargeId: string) {
  if (account !== "new") return;
  const charge = await stripe.charges.retrieve(chargeId);
  const intent = idOf(charge.payment_intent);
  if (!intent || charge.currency !== "brl" || !charge.amount_refunded) return;
  const { error } = await db.rpc("record_launch_refund", {
    p_charge: charge.id, p_intent: intent, p_cents: charge.amount_refunded,
  });
  if (error) throw error;
}
