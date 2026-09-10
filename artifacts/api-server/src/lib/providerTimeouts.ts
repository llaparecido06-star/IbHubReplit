/**
 * Explicit budgets for outbound provider requests.
 *
 * Keep upload/socket timeouts out of this module: those are intentionally
 * long-lived and are configured at the route/socket level.
 */
export const PROVIDER_TIMEOUTS_MS = {
  revenueCat: 5_000,
  expoPush: 15_000,
  brevo: 30_000,
  brevoBulk: 120_000,
  objectStorageControlPlane: 30_000,
  openAi: 120_000,
  stripe: 30_000,
  internalRender: 10_000,
} as const;

export type ProviderTimeout = keyof typeof PROVIDER_TIMEOUTS_MS;

/** Construct a fresh signal for each request (signals cannot be reused). */
export function providerTimeoutSignal(provider: ProviderTimeout): AbortSignal {
  return AbortSignal.timeout(PROVIDER_TIMEOUTS_MS[provider]);
}