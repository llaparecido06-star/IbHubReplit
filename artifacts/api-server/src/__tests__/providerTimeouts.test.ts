import { describe, expect, it } from "vitest";
import { PROVIDER_TIMEOUTS_MS, providerTimeoutSignal } from "../lib/providerTimeouts.js";

describe("provider timeout budgets", () => {
  it("keeps named provider budgets explicit", () => {
    expect(PROVIDER_TIMEOUTS_MS.revenueCat).toBe(5_000);
    expect(PROVIDER_TIMEOUTS_MS.expoPush).toBe(15_000);
    expect(PROVIDER_TIMEOUTS_MS.brevoBulk).toBe(120_000);
    expect(PROVIDER_TIMEOUTS_MS.objectStorageControlPlane).toBe(30_000);
  });

  it("creates an already-configured abort signal per request", () => {
    const signal = providerTimeoutSignal("revenueCat");
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
  });
});