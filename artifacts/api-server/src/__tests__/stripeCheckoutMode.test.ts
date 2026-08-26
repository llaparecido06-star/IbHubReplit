import { describe, expect, it } from "vitest";
import { getStripeCheckoutMode } from "../lib/stripeCheckoutMode.js";

describe("Stripe checkout price mode", () => {
  it("uses subscription mode for recurring prices", () => {
    expect(getStripeCheckoutMode({
      type: "recurring",
      recurring: { interval: "year" },
    })).toBe("subscription");
  });

  it("uses payment mode for one-time prices", () => {
    expect(getStripeCheckoutMode({
      type: "one_time",
      recurring: null,
    })).toBe("payment");
  });

  it("treats recurring metadata as authoritative when type is unavailable", () => {
    expect(getStripeCheckoutMode({
      recurring: { interval: "month" },
    })).toBe("subscription");
  });
});