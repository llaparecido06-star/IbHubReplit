import { describe, expect, it, vi } from "vitest";
import { makePayoutDiscovery } from "../lib/omiePayouts.js";
import * as accounts from "../lib/stripeAccounts.js";

const query = { start_date: "2026-11-01", end_date: "2026-11-05" };
const payout = (id = "po_fixture", status = "paid") => ({
  id, status, livemode: true, amount: 19400, currency: "brl",
  created: Date.parse("2026-11-05T23:59:59Z") / 1000,
  arrival_date: Date.parse("2026-11-07T00:00:00Z") / 1000,
});
function fixture() {
  const identity = { id: accounts.NEW_STRIPE_ACCOUNT_ID, charges_enabled: true };
  const page = { data: [payout()], has_more: false };
  const stripe = {
    accounts: { retrieve: vi.fn(async () => identity) },
    payouts: { list: vi.fn(async () => page) },
  };
  return { identity, page, stripe, discover: makePayoutDiscovery({ stripe: stripe as any }) };
}
describe("Payout discovery — synthetic Stripe only, no Omie or database", () => {
  it("verifies the new merchant and reads exactly one bounded page with inclusive UTC dates", async () => {
    const h = fixture();
    expect(await h.discover(query)).toEqual({
      payouts: [{ id: "po_fixture", status: "paid", amountCents: 19400, currency: "brl",
        createdDate: "2026-11-05", arrivalDate: "2026-11-07" }],
      hasMore: false, nextCursor: null,
    });
    expect(h.stripe.accounts.retrieve).toHaveBeenCalledWith(null);
    expect(h.stripe.payouts.list).toHaveBeenCalledExactlyOnceWith({
      created: { gte: Date.parse("2026-11-01T00:00:00Z") / 1000, lt: Date.parse("2026-11-06T00:00:00Z") / 1000 }, limit: 25,
    });
    expect(h.stripe.accounts.retrieve.mock.invocationCallOrder[0]).toBeLessThan(h.stripe.payouts.list.mock.invocationCallOrder[0]!);
  });
  it("selects only the new-account client by default, never legacy", async () => {
    const h = fixture();
    const spy = vi.spyOn(accounts, "stripeClient").mockReturnValue(h.stripe as any);
    try {
      await makePayoutDiscovery()(query);
      expect(spy).toHaveBeenCalledExactlyOnceWith("new");
    } finally { spy.mockRestore(); }
  });
  it.each(["pending", "paid", "in_transit", "failed", "canceled"])("shows %s without interpreting bank evidence", async status => {
    const h = fixture(); h.page.data = [payout("po_fixture", status)];
    const result = await h.discover(query);
    expect(result.payouts[0]?.status).toBe(status);
    expect(result.payouts[0]).not.toHaveProperty("bankCreditCents");
    expect(result.payouts[0]).not.toHaveProperty("transfer");
  });
  it("supports empty periods and explicit next cursors without auto-pagination", async () => {
    const h = fixture(); h.page.has_more = true;
    expect((await h.discover({ ...query, starting_after: "po_previous", limit: "1" })).nextCursor).toBe("po_fixture");
    expect(h.stripe.payouts.list).toHaveBeenCalledTimes(1);
    expect(h.stripe.payouts.list).toHaveBeenCalledWith(expect.objectContaining({ starting_after: "po_previous", limit: 1 }));
    h.page.has_more = false; h.page.data = [];
    expect(await h.discover(query)).toEqual({ payouts: [], hasMore: false, nextCursor: null });
  });
  it.each([
    {}, { ...query, start_date: "2026-02-30" }, { ...query, end_date: "2026-10-31" },
    { ...query, start_date: "2026-01-01" }, { ...query, limit: "51" }, { ...query, limit: "0" },
    { ...query, limit: "1.5" }, { ...query, starting_after: "acct_other" },
    { ...query, account: "legacy" }, { ...query, start_date: ["2026-11-01"] },
  ])("rejects invalid queries before any external read: %j", async invalid => {
    const h = fixture();
    await expect(h.discover(invalid)).rejects.toMatchObject({ code: "invalid_request", status: 400 });
    expect(h.stripe.accounts.retrieve).not.toHaveBeenCalled();
    expect(h.stripe.payouts.list).not.toHaveBeenCalled();
  });
  it("accepts a same-day period and the 92-day maximum", async () => {
    const h = fixture(); h.page.data = [];
    await h.discover({ start_date: "2026-11-05", end_date: "2026-11-05", limit: 50 });
    await h.discover({ start_date: "2026-08-06", end_date: "2026-11-05" });
  });
  it("fails closed before listing for a different merchant or disabled account", async () => {
    const h = fixture(); h.identity.id = "acct_legacyFixture";
    await expect(h.discover(query)).rejects.toThrow();
    h.identity.id = accounts.NEW_STRIPE_ACCOUNT_ID; h.identity.charges_enabled = false;
    await expect(h.discover(query)).rejects.toThrow();
    expect(h.stripe.payouts.list).not.toHaveBeenCalled();
  });
  it("rejects non-live, repeated, out-of-period and oversized responses", async () => {
    for (const rows of [[{ ...payout(), livemode: false }], [payout(), payout()],
      [{ ...payout(), created: 1 }], [payout("po_a"), payout("po_b")]]) {
      const h = fixture(); h.page.data = rows;
      await expect(h.discover({ ...query, limit: 1 })).rejects.toMatchObject({ code: "payout_identity_invalid" });
    }
    const h = fixture();
    await expect(h.discover({ ...query, starting_after: "po_fixture" })).rejects.toMatchObject({ code: "payout_identity_invalid" });
    h.page.data = []; h.page.has_more = true;
    await expect(h.discover(query)).rejects.toMatchObject({ code: "payout_pagination_incomplete" });
  });
});
