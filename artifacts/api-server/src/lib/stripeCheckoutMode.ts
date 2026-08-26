export type StripeCheckoutMode = "payment" | "subscription";

type StripePriceShape = {
  type?: string | null;
  recurring?: unknown | null;
};

/**
 * Stripe Checkout mode must match the Price object itself. Admin fields are
 * presentation hints and may be populated incorrectly, so the server always
 * trusts Stripe's price type before creating a checkout session.
 */
export function getStripeCheckoutMode(price: StripePriceShape): StripeCheckoutMode {
  return price.type === "recurring" || price.recurring != null
    ? "subscription"
    : "payment";
}