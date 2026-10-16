import { providerTimeoutSignal } from "./providerTimeouts.js";

/**
 * The read-only v1 subscriber endpoint accepts the app's public SDK key.
 * Prefer it over a project secret, which may be scoped to API v2. A legacy
 * server key remains supported when no SDK key is configured.
 *
 * Do not send X-Platform: ios here: it marks this as an SDK request, causing
 * RevenueCat to reject server secrets with error 7243.
 */
export function fetchRevenueCatSubscriber(userId: string): Promise<Response> {
  const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY
    || process.env.REVENUECAT_SECRET_KEY;
  if (!apiKey) {
    throw new Error("RevenueCat subscriber verification is not configured");
  }

  return fetch(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: providerTimeoutSignal("revenueCat"),
    },
  );
}
