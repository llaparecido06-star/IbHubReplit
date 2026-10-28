import type Stripe from "stripe";

export const LAUNCH_OFFER_END = Date.parse("2026-11-07T02:59:00.000Z");
export const LAUNCH_OFFER_CODE = "OFERTA50OFF";
const PLANS = new Set(["starter", "basico", "professional", "empresa", "executivo"]);
const OPEN_STATUSES = new Set(["active", "trialing", "past_due", "unpaid", "paused", "incomplete"]);

export class LaunchOfferError extends Error {
  constructor(message: string, public readonly status = 409) { super(message); }
}

/** No provider mutations: validate the published catalog and existing offer.
 * The coupon is applied directly because the launch is for new subscriptions,
 * not exclusively a customer's first-ever transaction. Existing subscriptions
 * are checked independently below, including RevenueCat-backed profile state.
 */
export async function prepareLaunchOffer(input: {
  stripe: Stripe;
  plan: string;
  catalog: { price_cents: number; is_active: boolean; stripe_price_id: string | null };
  customerId: string;
  subscription: { subscriptionId: string | null; status: string | null };
  now?: number;
  promotionCode?: string;
}): Promise<{
  discounts: ({ coupon: string } | { promotion_code: string })[];
  metadata: Record<string, string>;
}> {
  const { stripe, plan, catalog, customerId, subscription, now = Date.now() } = input;
  if (now >= LAUNCH_OFFER_END) throw new LaunchOfferError("A oferta de lançamento foi encerrada.", 410);
  if (!PLANS.has(plan) || !catalog.is_active || !catalog.stripe_price_id || catalog.price_cents <= 0) {
    throw new LaunchOfferError("Este plano não está disponível na oferta.", 400);
  }
  if (subscription.subscriptionId && (!subscription.status || OPEN_STATUSES.has(subscription.status))) {
    throw new LaunchOfferError("A oferta é para novas assinaturas. Gerencie sua assinatura na página de planos.");
  }
  const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
  if (subscriptions.has_more || subscriptions.data.some(s => OPEN_STATUSES.has(s.status))) {
    throw new LaunchOfferError("Já existe uma assinatura ou contratação em andamento para esta conta.");
  }
  const price = await stripe.prices.retrieve(catalog.stripe_price_id);
  if (!price.active || price.currency !== "brl" || price.unit_amount !== catalog.price_cents
    || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1) {
    throw new LaunchOfferError("Não foi possível confirmar o preço mensal deste plano. Nenhum pagamento foi iniciado.", 503);
  }
  const code = input.promotionCode ?? LAUNCH_OFFER_CODE;
  const promotions = await stripe.promotionCodes.list({
    code, active: true, limit: 10, expand: ["data.promotion.coupon"],
  });
  const promotion = promotions.data.find(p => p.code.toUpperCase() === code
    && p.active && (!p.expires_at || p.expires_at * 1000 > now));
  const expanded = promotion?.promotion?.coupon;
  // Expanding promotion.coupon does not expand the coupon's applies_to field.
  // Never interpret an omitted field on that snapshot as an unrestricted coupon.
  const couponId = typeof expanded === "string" ? expanded : expanded?.id;
  const coupon = couponId
    ? await stripe.coupons.retrieve(couponId, { expand: ["applies_to"] })
    : undefined;
  if (!promotion || !coupon || !coupon.valid || coupon.percent_off !== 50 || coupon.amount_off !== null
    || !(coupon.duration === "once" || (coupon.duration === "repeating" && coupon.duration_in_months === 1))
    || (coupon.redeem_by && coupon.redeem_by * 1000 <= now)
    || !coupon.applies_to?.products?.includes(
      typeof price.product === "string" ? price.product : price.product.id)) {
    throw new LaunchOfferError("O desconto de lançamento está indisponível. Nenhum pagamento foi iniciado.", 503);
  }
  return {
    discounts: input.promotionCode ? [{ promotion_code: promotion.id }] : [{ coupon: coupon.id }],
    metadata: { campaign: "launch_2026", launch_offer: code },
  };
}
