import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRevenueCatSubscriber } from "../lib/revenuecatClient.js";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  vi.stubEnv("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY", "");
  vi.stubEnv("REVENUECAT_SECRET_KEY", "");
  mockFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("server-side RevenueCat subscriber verification", () => {
  it("uses the read-only SDK key instead of a potentially v2-only secret", async () => {
    vi.stubEnv("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY", "appl_fixture");
    vi.stubEnv("REVENUECAT_SECRET_KEY", "sk_v2_fixture");
    const response = new Response("{}", { status: 200 });
    mockFetch.mockResolvedValue(response);

    expect(await fetchRevenueCatSubscriber("customer/with space")).toBe(response);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.revenuecat.com/v1/subscribers/customer%2Fwith%20space");
    expect(options.headers).toEqual({
      Authorization: "Bearer appl_fixture",
      "Content-Type": "application/json",
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("supports a legacy server key without declaring an iOS SDK request", async () => {
    vi.stubEnv("REVENUECAT_SECRET_KEY", "legacy_server_fixture");
    mockFetch.mockResolvedValue(new Response("{}", { status: 200 }));

    await fetchRevenueCatSubscriber("customer");

    expect(mockFetch.mock.calls[0][1].headers).toEqual({
      Authorization: "Bearer legacy_server_fixture",
      "Content-Type": "application/json",
    });
  });

  it("fails explicitly without credentials and does not contact the provider", () => {
    expect(() => fetchRevenueCatSubscriber("customer")).toThrow(/not configured/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("does not retry a provider rejection using another identity or key", async () => {
    vi.stubEnv("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY", "appl_fixture");
    const rejection = new Response("{}", { status: 403 });
    mockFetch.mockResolvedValue(rejection);

    expect(await fetchRevenueCatSubscriber("customer")).toBe(rejection);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
