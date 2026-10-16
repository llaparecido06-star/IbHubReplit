/**
 * Run only after publishing the new API. Credentials stay in Secrets and are
 * never printed. Default is inspection; --apply creates/updates one integration.
 */
import { ReplitConnectors } from "@replit/connectors-sdk";

class SafeSetupError extends Error {}
const projectId = "proj68916daa";
const appId = "app80ee814b19";
const endpoint = "https://www.ibhub.com.br/api/revenuecat/webhook";
const path = `/v2/projects/${projectId}/integrations/webhooks`;

async function main() {
  const apply = process.argv.includes("--apply");
  const connectors = new ReplitConnectors();
  async function provider<T>(route: string, method = "GET", body?: unknown): Promise<T> {
    const response = await connectors.proxy("revenuecat", route, {
      method, ...(body === undefined ? {} : { body, headers: { "Content-Type": "application/json" } }),
    });
    if (!response.ok) throw new SafeSetupError(`RevenueCat configuration request failed (HTTP ${response.status}).`);
    return response.json() as Promise<T>;
  }
  type Webhook = { id: string; url: string; app_id?: string | null; environment?: string | null };
  const all: Webhook[] = [];
  let next: string | null = `${path}?limit=100`;
  while (next) {
    const page: { items: Webhook[]; next_page?: string | null } = await provider(next);
    all.push(...page.items);
    next = page.next_page ?? null;
  }
  const related = all.filter(hook => hook.environment !== "sandbox" && (!hook.app_id || hook.app_id === appId));
  const exact = related.filter(hook => hook.url === endpoint);
  if (exact.length > 1 || related.some(hook => hook.url !== endpoint)) {
    throw new SafeSetupError("An existing production webhook requires review. No duplicate was created.");
  }
  const existing = exact[0];
  if (!apply) {
    console.log(JSON.stringify({ action: existing ? "update" : "create", webhookId: existing?.id ?? null, endpoint, applied: false }));
    return;
  }
  const authorization = process.env.REVENUECAT_WEBHOOK_AUTHORIZATION;
  if (!authorization || authorization.length < 32) {
    throw new SafeSetupError("Set REVENUECAT_WEBHOOK_AUTHORIZATION in Secrets before applying.");
  }
  // Refuse to activate delivery against the old API, an SPA, or a deployment
  // with a different secret. TEST cannot grant access or debit a customer.
  const probe = await fetch(endpoint, {
    method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({ event: { id: "ibhub-webhook-setup-probe", type: "TEST" } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!probe.ok || (await probe.json() as { ok?: boolean }).ok !== true) {
    throw new SafeSetupError("The published API is not ready or its webhook secret differs. Publish first; nothing was configured.");
  }
  const result = await provider<Webhook>(existing ? `${path}/${encodeURIComponent(existing.id)}` : path, "POST", {
    name: "ibhub production subscription lifecycle",
    url: endpoint,
    authorization_header: authorization,
    environment: "production",
    app_id: appId,
    event_types: null,
  });
  console.log(JSON.stringify({ webhookId: result.id, endpoint, applied: true }));
}
main().catch(error => {
  console.error(error instanceof SafeSetupError ? error.message : "Webhook setup failed; provider response omitted to protect credentials.");
  process.exitCode = 1;
});
