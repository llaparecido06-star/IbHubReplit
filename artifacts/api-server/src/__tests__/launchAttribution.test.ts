import { describe, it, expect, vi, beforeEach } from "vitest";
import { parseLaunchReferral, resolveLaunchAttribution, recordLaunchInvoice, recordLaunchRefund } from "../lib/launchAttribution.js";

const state = {
  origin: "jeanstelmach", active: true, error: null as unknown,
  ledger: new Map<string, any>(), refunded: 0,
};
const db: any = {
  from(table: string) {
    const filters: Record<string, string> = {};
    const q: any = {
      select: () => q, eq: (k: string, v: string) => { filters[k] = v; return q; },
      order: () => q, limit: () => q,
      maybeSingle: async () => ({
        data: table === "launch_sales_payments" ? ([...state.ledger.values()].find(x => x.initial_payment) ?? null)
          : table === "event_registrations" ? { referral_link_id: "origin-id" }
          : filters.id ? { id: filters.id, code: state.origin }
          : { id: "link-" + filters.code, code: filters.code, active: state.active },
        error: state.error,
      }),
      upsert: vi.fn(async (row: any, options: any) => {
        if (state.error) return { error: state.error };
        expect(options).toEqual({ onConflict: "account,invoice_id", ignoreDuplicates: true });
        if (!state.ledger.has(row.invoice_id)) state.ledger.set(row.invoice_id, row);
        return { error: null };
      }),
    };
    return q;
  },
  rpc: vi.fn(async (_name: string, args: any) => {
    state.refunded = Math.max(state.refunded, args.p_cents);
    return { error: state.error };
  }),
};
const invoice: any = {
  id: "in_fixture", status: "paid", amount_paid: 7500, currency: "brl", customer: "cus_fixture",
  parent: { subscription_details: { subscription: "sub_fixture" } }, discounts: [],
  billing_reason: "subscription_create", status_transitions: { paid_at: 1793200000 }, created: 1793200000,
};
const sub: any = {
  id: "sub_fixture", customer: "cus_fixture",
  metadata: { supabase_user_id: "fixture-user", launch_sale_ref: "bruno", launch_source_ref: "jeanstelmach", launch_referral_basis: "link" },
  items: { data: [{ price: { recurring: { interval: "month" } } }] },
};
const stripe: any = {
  invoices: { retrieve: vi.fn() }, subscriptions: { retrieve: vi.fn() },
  invoicePayments: { list: vi.fn(async () => ({ data: [{ payment: { payment_intent: "pi_fixture" } }], has_more: false })) },
  promotionCodes: { retrieve: vi.fn(async () => ({ code: "KARINE50" })) },
  charges: { retrieve: vi.fn() },
};
const input = () => ({
  stripe, db, account: "new", invoiceId: invoice.id,
  resolveOwner: vi.fn(async () => "fixture-user"), resolvePlan: () => "basico",
});
beforeEach(() => {
  state.ledger.clear(); state.active = true; state.error = null; state.refunded = 0;
  vi.clearAllMocks();
  stripe.invoices.retrieve.mockResolvedValue(structuredClone(invoice));
  stripe.subscriptions.retrieve.mockResolvedValue(structuredClone(sub));
});
describe("launch attribution", () => {
  it("validates codes without accepting metadata or arbitrary input", () => {
    expect(parseLaunchReferral("Bruno")).toBe("bruno");
    expect(parseLaunchReferral("jean50", true)).toBe("JEAN50");
    expect(() => parseLaunchReferral({ code: "bruno" })).toThrow();
    expect(() => parseLaunchReferral("<script>")).toThrow();
  });
  it("preserves registration origin when an explicit coupon wins", async () => {
    const result = await resolveLaunchAttribution(db, { email: "fixture@example.test", referralCode: "bruno", referralCoupon: "karine50" });
    expect(result.promotionCode).toBe("KARINE50");
    expect(result.metadata).toMatchObject({ launch_sale_ref: "karinekds", launch_source_ref: "jeanstelmach", launch_referral_basis: "coupon" });
  });
  it("uses the registration link when the buyer returns without a link", async () => {
    expect((await resolveLaunchAttribution(db, { email: "fixture@example.test" })).metadata.launch_sale_ref).toBe("jeanstelmach");
  });
  it("rejects unknown coupons, inactive links and database failures", async () => {
    await expect(resolveLaunchAttribution(db, { email: null, referralCoupon: "OTHER50" })).rejects.toThrow();
    state.active = false;
    await expect(resolveLaunchAttribution(db, { email: null, referralCode: "bruno" })).rejects.toThrow();
    state.error = new Error("unavailable");
    await expect(resolveLaunchAttribution(db, { email: null, referralCode: "bruno" })).rejects.toThrow("unavailable");
  });
  it("records actual paid amount only once, with no credits or profile writes", async () => {
    await recordLaunchInvoice(input()); await recordLaunchInvoice(input());
    expect(state.ledger.size).toBe(1);
    expect(state.ledger.get(invoice.id)).toMatchObject({ paid_cents: 7500, initial_payment: true, plan: "basico", source_ref: "jeanstelmach" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("uses the provider-confirmed coupon over the link", async () => {
    stripe.invoices.retrieve.mockResolvedValue({ ...invoice, discounts: [{ promotion_code: "promo_fixture" }] });
    await recordLaunchInvoice(input());
    expect(state.ledger.get(invoice.id).referral_link_id).toBe("link-karinekds");
  });
  it("separates renewals and annual amounts without multiplying them", async () => {
    stripe.invoices.retrieve.mockResolvedValue({ ...invoice, billing_reason: "subscription_cycle", amount_paid: 149999 });
    stripe.subscriptions.retrieve.mockResolvedValue({ ...sub, items: { data: [{ price: { recurring: { interval: "year" } } }] } });
    await recordLaunchInvoice(input());
    expect(state.ledger.get(invoice.id)).toMatchObject({ initial_payment: false, renewal_payment: true, billing_interval: "year", paid_cents: 149999 });
  });
  it("keeps the closing representative on renewal even when a manually entered promo is no longer present", async () => {
    stripe.invoices.retrieve.mockResolvedValue({ ...invoice, discounts: [{ promotion_code: "promo_fixture" }] });
    await recordLaunchInvoice(input());
    stripe.invoices.retrieve.mockResolvedValue({ ...invoice, id: "in_renewal", billing_reason: "subscription_cycle", discounts: [] });
    stripe.subscriptions.retrieve.mockResolvedValue({ ...sub, metadata: {} });
    await recordLaunchInvoice(input());
    expect(state.ledger.get("in_renewal")).toMatchObject({ referral_link_id: "link-karinekds", coupon_code: "KARINE50" });
  });
  it("does not count pending invoices, other accounts, mismatched customers or one-off purchases", async () => {
    await recordLaunchInvoice({ ...input(), account: "legacy" });
    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
    for (const fixture of [{ ...invoice, status: "open" }, { ...invoice, parent: null }, { ...invoice, customer: "cus_other" }]) {
      stripe.invoices.retrieve.mockResolvedValue(fixture);
      await recordLaunchInvoice(input());
    }
    expect(state.ledger.size).toBe(0);
  });
  it("fails visibly if provider, ownership or persistence cannot be confirmed", async () => {
    await expect(recordLaunchInvoice({ ...input(), resolveOwner: async () => null })).rejects.toThrow("not linked");
    state.error = new Error("database unavailable");
    await expect(recordLaunchInvoice(input())).rejects.toThrow();
    stripe.invoices.retrieve.mockRejectedValue(new Error("provider timeout"));
    await expect(recordLaunchInvoice(input())).rejects.toThrow("provider timeout");
  });
  it("keeps refunds monotonic when events repeat or arrive out of order, including before payment", async () => {
    for (const amount of [5000, 5000, 1000]) {
      stripe.charges.retrieve.mockResolvedValue({ id: "ch_fixture", payment_intent: "pi_fixture", currency: "brl", amount_refunded: amount });
      await recordLaunchRefund(stripe, db, "new", "ch_fixture");
    }
    expect(state.refunded).toBe(5000);
    await recordLaunchInvoice(input());
    expect(state.ledger.size).toBe(1);
    expect(state.ledger.get(invoice.id).payment_intents).toEqual(["pi_fixture"]);
  });
});
