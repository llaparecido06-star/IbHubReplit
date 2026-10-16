import { afterEach, describe, expect, it, vi } from "vitest";
import { createSubscriptionPurchaseFlow } from "../lib/subscriptionPurchaseFlow";

const info = { active: true, transaction: "fixture-transaction" };
function fixture(storage = { pending: false }) {
  const deps = {
    purchase: vi.fn(async (_pkg: string) => info), restore: vi.fn(async () => info),
    customerInfo: vi.fn(async () => info), authorizeStore: vi.fn(async () => {}),
    sync: vi.fn(async () => "empresa"), refresh: vi.fn(async () => {}),
    hasAccess: (value: typeof info) => value.active,
    loadPending: vi.fn(async () => storage.pending),
    savePending: vi.fn(async (pending: boolean) => { storage.pending = pending; }),
    onCustomerInfo: vi.fn(), onPending: vi.fn(), timeoutMs: 50,
  };
  return { deps, storage, flow: createSubscriptionPurchaseFlow(deps) };
}
afterEach(() => vi.useRealTimers());
describe("approved store purchase versus backend fulfillment", () => {
  it("preserves CustomerInfo before HTTP 502 and returns pending, not a purchase failure", async () => {
    const { deps, flow, storage } = fixture();
    deps.sync.mockRejectedValueOnce(new Error("HTTP 502"));
    expect(await flow.purchase("exclusive")).toEqual({ status: "pending", customerInfo: info, hasAccess: true });
    expect(deps.onCustomerInfo).toHaveBeenCalledWith(info);
    expect(deps.onCustomerInfo.mock.invocationCallOrder[0]).toBeLessThan(deps.sync.mock.invocationCallOrder[0]);
    expect(storage.pending).toBe(true);
  });
  it("recovers with synchronization only, even if purchase is invoked again", async () => {
    const { deps, flow, storage } = fixture();
    deps.sync.mockRejectedValueOnce(new Error("HTTP 502"));
    await flow.purchase("exclusive");
    expect((await flow.purchase("exclusive")).status).toBe("synced");
    expect(deps.purchase).toHaveBeenCalledTimes(1);
    expect(deps.sync).toHaveBeenCalledTimes(2);
    expect(deps.restore).not.toHaveBeenCalled();
    expect(deps.refresh).toHaveBeenCalledTimes(1);
    expect(storage.pending).toBe(false);
  });
  it("restores the recovery guard after restart without another payment", async () => {
    const { deps, flow, storage } = fixture({ pending: true });
    expect((await flow.purchase("exclusive")).status).toBe("synced");
    expect(deps.purchase).not.toHaveBeenCalled();
    expect(deps.customerInfo).toHaveBeenCalledTimes(1);
    expect(storage.pending).toBe(false);
  });
  it("bounds a stalled backend and retries without duplicating the purchase", async () => {
    vi.useFakeTimers();
    const { deps, flow } = fixture();
    deps.sync.mockImplementationOnce(() => new Promise<string>(() => {}));
    const purchase = flow.purchase("exclusive");
    await vi.advanceTimersByTimeAsync(51);
    expect((await purchase).status).toBe("pending");
    expect((await flow.retrySync()).status).toBe("synced");
    expect(deps.purchase).toHaveBeenCalledTimes(1);
  });
  it("does not purchase when authentication stalls", async () => {
    vi.useFakeTimers();
    const { deps, flow } = fixture();
    deps.authorizeStore.mockImplementationOnce(() => new Promise<void>(() => {}));
    const check = expect(flow.purchase("exclusive")).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(15_001);
    await check;
    expect(deps.purchase).not.toHaveBeenCalled();
  });
  it.each([
    ["cancelled", { userCancelled: true, code: "PURCHASE_CANCELLED_ERROR" }],
    ["real store failure", new Error("Store payment declined")],
  ])("preserves the original %s without claiming approval", async (_name, error) => {
    const { deps, flow, storage } = fixture();
    deps.purchase.mockRejectedValueOnce(error);
    await expect(flow.purchase("exclusive")).rejects.toBe(error);
    expect(deps.sync).not.toHaveBeenCalled();
    expect(deps.onCustomerInfo).not.toHaveBeenCalled();
    expect(storage.pending).toBe(false);
  });
  it("keeps pending until the backend observes the active entitlement", async () => {
    const { deps, flow } = fixture();
    deps.sync.mockResolvedValueOnce("gratuito");
    expect((await flow.purchase("exclusive")).status).toBe("pending");
    expect(deps.refresh).not.toHaveBeenCalled();
  });
  it("retains approval when profile/cache refresh fails", async () => {
    const { deps, flow } = fixture();
    deps.refresh.mockRejectedValueOnce(new Error("Refresh failed"));
    expect((await flow.purchase("exclusive")).status).toBe("pending");
    expect((await flow.retrySync()).status).toBe("synced");
    expect(deps.purchase).toHaveBeenCalledTimes(1);
  });
  it("restores and synchronizes without purchasePackage", async () => {
    const { deps, flow } = fixture();
    expect((await flow.restore()).status).toBe("synced");
    expect(deps.purchase).not.toHaveBeenCalled();
    expect(deps.restore).toHaveBeenCalledTimes(1);
  });
  it("rejects concurrent taps before another store call", async () => {
    const { deps, flow } = fixture();
    let approve!: (value: typeof info) => void;
    deps.purchase.mockImplementationOnce(() => new Promise(resolve => { approve = resolve; }));
    const first = flow.purchase("exclusive");
    await expect(flow.purchase("exclusive")).rejects.toThrow(/already in progress/);
    await vi.waitFor(() => expect(deps.purchase).toHaveBeenCalledTimes(1));
    approve(info); await first;
    expect(deps.purchase).toHaveBeenCalledTimes(1);
  });
  it("fails closed when persisted recovery state cannot be read", async () => {
    const { deps, flow } = fixture();
    deps.loadPending.mockRejectedValueOnce(new Error("Storage failed"));
    await expect(flow.purchase("exclusive")).rejects.toThrow(/Storage failed/);
    expect(deps.purchase).not.toHaveBeenCalled();
  });
});
