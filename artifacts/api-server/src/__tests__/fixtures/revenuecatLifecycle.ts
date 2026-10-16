export const USER = "11111111-1111-4111-8111-111111111111";
export const OTHER_USER = "22222222-2222-4222-8222-222222222222";
export const WEBHOOK_AUTH = "Bearer fixture-only-webhook-authorization-00000000";
export function storeSnapshot(observedAt: number, entitlement: string | null = "exclusivo", options: { sandbox?: boolean; expired?: boolean } = {}) {
  const product = `ibhub_${entitlement}_monthly`;
  return {
    request_date_ms: observedAt,
    subscriber: {
      entitlements: entitlement ? {
        [entitlement]: { product_identifier: product, expires_date: options.expired ? "2000-01-01T00:00:00Z" : "2999-01-01T00:00:00Z" },
      } : {},
      subscriptions: entitlement ? { [product]: {
        store: "app_store", is_sandbox: !!options.sandbox,
        purchase_date: options.expired ? "1999-12-01T00:00:00Z" : "2026-01-01T00:00:00Z",
        original_purchase_date: "1999-12-01T00:00:00Z",
        expires_date: options.expired ? "2000-01-01T00:00:00Z" : "2999-01-01T00:00:00Z",
      } } : {},
    },
  };
}
export function storeEvent(id: string, type = "INITIAL_PURCHASE", changes: Record<string, unknown> = {}) {
  return { api_version: "1.0", event: {
    id, type, app_user_id: USER, original_app_user_id: "$RCAnonymousID:fixture",
    aliases: [USER], environment: "PRODUCTION", store: "APP_STORE",
    ...changes,
  } };
}
