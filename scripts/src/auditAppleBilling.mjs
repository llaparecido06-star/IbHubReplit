/** Read-only production Apple/RevenueCat audit. Never grants access or writes finance. */
import { createRequire } from "node:module";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { fetchRevenueCatSubscriber } from "../../artifacts/api-server/src/lib/revenuecatClient.ts";
import { createOmieReader } from "../../artifacts/api-server/src/lib/omieReadOnly.mjs";
import { operatorConfirmedOmieCompany } from "../../artifacts/api-server/src/lib/omieFinanceConfig.ts";
import { parseAppleFinance } from "../../artifacts/api-server/src/lib/appleFinance.ts";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");

let db, phase = "database";
try {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw new Error("Target mismatch");
  }
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const cert = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt", {
    signal: AbortSignal.timeout(15_000),
  });
  if (!cert.ok) throw new Error("Certificate unavailable");
  db = new Client({ connectionString: url.toString(), ssl: { ca: await cert.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 20_000 });
  await db.connect();
  await db.query("BEGIN READ ONLY");
  const accounts = (await db.query(`SELECT p.id,p.full_name,u.email,p.plan,p.stripe_subscription_status,p.billing_day,
    s.observed_at_ms,s.access_until FROM public.profiles p
    LEFT JOIN public.revenuecat_subscription_snapshots s ON s.user_id=p.id
    LEFT JOIN auth.users u ON u.id=p.id
    WHERE p.stripe_subscription_id LIKE 'revenuecat:%' ORDER BY p.created_at LIMIT 20`)).rows;
  const queues = (await db.query(`SELECT status,count(*)::int AS count,min(created_at) AS first_created,
    max(created_at) AS last_created,max(completed_at) AS last_completed,
    array_remove(array_agg(DISTINCT CASE
      WHEN last_error LIKE '%not exist%' THEN 'missing_database_contract'
      WHEN last_error LIKE '%permission denied%' THEN 'permission_denied'
      WHEN last_error LIKE '%verification unavailable%' THEN 'provider_verification_unavailable'
      WHEN last_error IS NOT NULL THEN 'other_sanitized_error' END),NULL) AS error_classes
    FROM public.artifact_queue WHERE type='revenuecatSubscriptionSync' GROUP BY status`)).rows;
  const events = (await db.query(`SELECT count(*)::int AS count,min(created_at) AS first_recorded,
    max(created_at) AS last_recorded FROM public.revenuecat_subscription_events`)).rows;
  const tables = (await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='public'
    AND (table_name LIKE '%revenuecat%' OR table_name LIKE '%omie%') ORDER BY table_name`)).rows;
  const failures = (await db.query(`SELECT attempts,max_attempts,last_error,created_at
    FROM public.artifact_queue WHERE type='revenuecatSubscriptionSync' AND status='dead' LIMIT 10`)).rows.map(row => ({
    attempts: row.attempts, maxAttempts: row.max_attempts, createdAt: row.created_at,
    error: String(row.last_error ?? "").replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, "[reference]")
      .replace(/[^\s@]+@[^\s@]+/g, "[email]").replace(/https?:\/\/\S+/g, "[URL]").slice(0, 240),
  }));
  await db.query("ROLLBACK");

  const customers = [];
  phase = "subscribers";
  for (const account of accounts) {
    const response = await fetchRevenueCatSubscriber(account.id);
    if (!response.ok) { customers.push({ plan: account.plan, providerStatus: response.status }); continue; }
    const raw = await response.json(), { subscriber } = raw;
    customers.push({
      account: `${account.id.slice(0, 4)}…${account.id.slice(-4)}`,
      plan: account.plan, status: account.stripe_subscription_status, billingDay: account.billing_day,
      snapshotRecorded: account.observed_at_ms != null, accessUntil: account.access_until,
      financialPreview: parseAppleFinance(raw, account.plan),
      entitlements: Object.keys(subscriber.entitlements ?? {}),
      subscriptions: Object.entries(subscriber.subscriptions ?? {}).map(([product, value]) => ({
        product, store: value.store, sandbox: value.is_sandbox, purchasedAt: value.purchase_date,
        expiresAt: value.expires_date, refunded: value.refunded_at != null,
        financialFieldsAvailable: Object.keys(value).filter(k => /price|currency|tax|commission|revenue|proceeds/.test(k)),
        price: value.price ?? null,
      })),
    });
  }
  const projectId = process.env.REVENUECAT_PROJECT_ID;
  if (!projectId) throw new Error("Project identity unavailable");
  const connectors = new ReplitConnectors();
  async function provider(path) {
    const response = await connectors.proxy("revenuecat", path, { method: "GET" });
    if (!response.ok) return { unavailable: true, status: response.status };
    return response.json();
  }
  const hooks = await provider(`/v2/projects/${encodeURIComponent(projectId)}/integrations/webhooks?limit=100`);
  const apps = await provider(`/v2/projects/${encodeURIComponent(projectId)}/apps?limit=100`);
  const transactions = [];
  phase = "transactions";
  for (let i = 0; i < accounts.length; i++) {
    const subs = await provider(`/v2/projects/${encodeURIComponent(projectId)}/customers/${encodeURIComponent(accounts[i].id)}/subscriptions?limit=20`);
    for (const sub of subs.items ?? []) {
      const txs = await provider(`/v2/projects/${encodeURIComponent(projectId)}/subscriptions/${encodeURIComponent(sub.id)}/transactions?limit=20`);
      transactions.push({
        account: customers[i].account, environment: sub.environment, store: sub.store,
        appId: sub.app_id, status: sub.status, pendingPayment: sub.pending_payment, givesAccess: sub.gives_access,
        paginationComplete: !subs.next_page && !txs.next_page,
        items: txs.items?.map(tx => ({ purchasedAt: Number.isFinite(tx.purchased_at) ? new Date(tx.purchased_at).toISOString() : null,
          availableFields: Object.keys(tx),
          product: tx.product_store_identifier, localRevenue: tx.revenue_in_local_currency,
          usdRevenue: tx.revenue_in_usd, expiresAt: tx.expiration_date ? new Date(tx.expiration_date).toISOString() : null })) ?? txs,
      });
    }
  }
  const webhooks = hooks.items?.map(hook => ({
    id: hook.id, createdAt: hook.created_at, environment: hook.environment,
    appId: hook.app_id, eventTypes: hook.event_types,
    route: hook.url ? new URL(hook.url).pathname : null,
    enabled: hook.is_enabled ?? hook.enabled ?? null,
  })) ?? hooks;
  let omie;
  if (process.argv.includes("--omie")) try {
    phase = "omie";
    const read = createOmieReader({ deadlineMs: Date.now() + 90_000 });
    const [companies, clearingAccounts, clients, receivables] = await Promise.all(
      ["companies", "accounts", "clients", "receivables"].map(resource => read(resource)),
    );
    omie = {
      companyMatchesApprovedFingerprint: companies.some(operatorConfirmedOmieCompany),
      appleAccounts: clearingAccounts.filter(row => /apple|app store/i.test(`${row.descricao} ${row.cCodCCInt}`))
        .map(row => ({ id: row.nCodCC, name: row.descricao, active: row.inativo === "N" })),
      customers: accounts.map((account, i) => {
        const candidates = clients.filter(row => account.email && String(row.email ?? "").trim().toLowerCase() === account.email.toLowerCase());
        return { account: customers[i].account, profileName: account.full_name, candidates: candidates.map(row => ({
          id: row.codigo_cliente_omie, name: row.razao_social, documentPresent: !!row.cnpj_cpf,
          receivables: receivables.filter(title => title.codigo_cliente_fornecedor === row.codigo_cliente_omie)
            .map(title => ({ amount: title.valor_documento, status: title.status_titulo, emitted: title.data_emissao,
              hasIntegrationReference: !!title.codigo_lancamento_integracao })),
        })) };
      }),
    };
  } catch (error) { omie = { unavailable: true, reason: error?.code ?? "read_unavailable" }; }
  console.log(JSON.stringify({ readOnly: true, customers, queues, failures, events, tables, transactions, omie,
    webhooks, apps: apps.items?.map(app => ({ id: app.id, name: app.name, type: app.type })) ?? apps }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ failed: true, phase, errorClass: error?.name,
    reason: "Read-only Apple audit unavailable; details withheld" }));
  process.exitCode = 1;
} finally {
  if (db) await db.end().catch(() => {});
}
