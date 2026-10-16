/**
 * Read-only production audit. Prints pseudonymous references, never customer
 * names, emails, provider customer IDs, connection strings or credentials.
 * No application modules are imported: some initialize workers or write caches.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const apiRequire = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const scriptRequire = createRequire(new URL("../package.json", import.meta.url));
const { Client } = apiRequire("pg");
const { ReplitConnectors } = await import(scriptRequire.resolve("@replit/connectors-sdk"));

function wallet(row) {
  return row ? {
    total: row.credits_total, remaining: row.credits_remaining,
    extra: row.one_time_credits ?? null,
    extraExpires: row.one_time_credits_expires_at ?? null,
    period: row.period_start,
  } : null;
}

function canonical(plan) {
  return plan === "profissional" ? "professional" : plan;
}

async function main() {
  const observedAt = new Date().toISOString();
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co`
    || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw new Error("Database identity mismatch");
  }
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("ssl")) url.searchParams.delete(key);
  }
  const certificate = await fetch(
    "https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!certificate.ok) throw new Error("Trusted certificate unavailable");
  const client = new Client({
    connectionString: url.toString(),
    ssl: { ca: await certificate.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 20_000,
    application_name: "ibhub-read-only-paid-subscription-audit",
  });
  let profiles, plans, databaseObservedAt;
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const readOnly = (await client.query("SHOW transaction_read_only")).rows[0];
    if (readOnly.transaction_read_only !== "on") throw new Error("Read-only protection unavailable");
    databaseObservedAt = (await client.query("SELECT now() AS observed_at")).rows[0].observed_at;
    plans = (await client.query(`SELECT id,name,is_active,ai_search_credits,ia_credits,
      reveal_credits,stripe_price_id,stripe_price_id_annual_recurring,
      stripe_price_id_annual_onetime FROM public.plans`)).rows;
    profiles = (await client.query(`
      SELECT p.id,p.plan,p.is_admin,p.billing_day,p.reveal_credits_override,
        p.stripe_customer_id,p.stripe_subscription_id,p.stripe_subscription_status,
        p.stripe_current_period_end,p.annual_plan,p.annual_plan_expires_at,
        to_jsonb(s)-'user_id' AS shared,to_jsonb(i)-'user_id' AS mirror,
        to_jsonb(r)-'user_id' AS reveal
      FROM public.profiles p
      LEFT JOIN public.ai_search_credits s ON s.user_id=p.id
      LEFT JOIN public.ai_ia_credits i ON i.user_id=p.id
      LEFT JOIN public.bi_reveal_credits r ON r.user_id=p.id
      WHERE lower(btrim(coalesce(p.plan,''))) NOT IN ('','free','gratuito')
        OR (coalesce(p.stripe_subscription_id,'') <> ''
          AND p.stripe_subscription_status IN ('active','trialing','past_due','unpaid','paused'))
      ORDER BY p.id`)).rows;
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }

  const unavailable = [];
  const stripeCache = new Map();
  async function stripeGet(path) {
    if (stripeCache.has(path)) return stripeCache.get(path);
    if (!process.env.STRIPE_SECRET_KEY) return { unavailable: "credential_missing" };
    const result = (async () => {
      try {
        const response = await fetch(`https://api.stripe.com/v1${path}`, {
          headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) return { unavailable: `http_${response.status}` };
        return await response.json();
      } catch { return { unavailable: "network_or_timeout" }; }
    })();
    stripeCache.set(path, result);
    return result;
  }

  let stripeSubscriptions = [], stripeListComplete = true;
  for (let after = ""; ;) {
    const page = await stripeGet(`/subscriptions?status=all&limit=100${after ? `&starting_after=${encodeURIComponent(after)}` : ""}`);
    if (page.unavailable || !Array.isArray(page.data)) {
      unavailable.push({ provider: "stripe", operation: "list_subscriptions", reason: page.unavailable ?? "invalid_response" });
      stripeListComplete = false;
      break;
    }
    stripeSubscriptions.push(...page.data);
    if (!page.has_more) break;
    if (!page.data.length) { stripeListComplete = false; break; }
    after = page.data.at(-1).id;
  }

  const connectors = new ReplitConnectors();
  async function rcGet(path) {
    try {
      const response = await connectors.proxy("revenuecat", path, { method: "GET" });
      if (!response.ok) return { unavailable: `http_${response.status}` };
      return await response.json();
    } catch { return { unavailable: "network_or_timeout" }; }
  }
  const rcProjects = await rcGet("/v2/projects?limit=100");
  const candidates = rcProjects.items?.filter(p => /ibhub/i.test(p.name)) ?? [];
  const rcProject = candidates.length === 1 && !rcProjects.next_page ? candidates[0].id : null;
  if (!rcProject) unavailable.push({
    provider: "revenuecat", operation: "resolve_project",
    reason: rcProjects.unavailable ?? "ambiguous_or_incomplete_projects",
  });
  const rcProducts = new Map();
  const entitlementPlans = { premium: "professional", exclusivo: "empresa", business: "executivo" };
  const priority = ["business", "exclusivo", "premium"];
  const reports = [];
  for (let index = 0; index < profiles.length; index++) {
    const p = profiles[index], reference = `P${String(index + 1).padStart(2, "0")}`;
    const catalog = plans.find(plan => canonical(plan.id) === canonical(p.plan));
    const linkedStripe = p.stripe_subscription_id?.startsWith("sub_");
    const linkedRC = p.stripe_subscription_id?.startsWith("revenuecat:");
    let matches = stripeSubscriptions.filter(s => s.id === p.stripe_subscription_id
      || s.metadata?.supabase_user_id === p.id
      || (p.stripe_customer_id && (typeof s.customer === "string" ? s.customer : s.customer?.id) === p.stripe_customer_id));
    if (linkedStripe && !matches.some(s => s.id === p.stripe_subscription_id)) {
      const direct = await stripeGet(`/subscriptions/${encodeURIComponent(p.stripe_subscription_id)}`);
      if (!direct.unavailable) matches = [...matches, direct];
      else unavailable.push({ reference, provider: "stripe", operation: "linked_subscription", reason: direct.unavailable });
    }
    const stripe = [];
    for (const sub of matches) {
      const items = sub.items?.data ?? [];
      const priceIds = items.map(i => i.price?.id).filter(Boolean);
      const mapped = [...new Set(plans.filter(plan => [
        plan.stripe_price_id, plan.stripe_price_id_annual_recurring,
        plan.stripe_price_id_annual_onetime,
      ].some(price => price && priceIds.includes(price))).map(plan => canonical(plan.id)))];
      const end = sub.current_period_end ?? (items.length === 1 ? items[0].current_period_end : null);
      const start = sub.current_period_start ?? (items.length === 1 ? items[0].current_period_start : null);
      const invoiceId = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice?.id;
      let invoice = null;
      if (invoiceId && (sub.status === "active" || sub.id === p.stripe_subscription_id)) {
        const data = await stripeGet(`/invoices/${encodeURIComponent(invoiceId)}`);
        invoice = data.unavailable ? { unavailable: data.unavailable } : {
          paid: data.paid, status: data.status, amountDue: data.amount_due,
          amountPaid: data.amount_paid, currency: data.currency,
        };
        if (data.unavailable) unavailable.push({ reference, provider: "stripe", operation: "latest_invoice", reason: data.unavailable });
      }
      stripe.push({
        isLinked: sub.id === p.stripe_subscription_id,
        metadataAccountMatches: sub.metadata?.supabase_user_id ? sub.metadata.supabase_user_id === p.id : null,
        customerMatches: p.stripe_customer_id ? sub.customer === p.stripe_customer_id : null,
        live: sub.livemode, status: sub.status,
        planByPrices: mapped, planByMetadata: sub.metadata?.plan ?? null,
        startsAt: start ? new Date(start * 1000).toISOString() : null,
        endsAt: end ? new Date(end * 1000).toISOString() : null,
        cancelAtPeriodEnd: sub.cancel_at_period_end, invoice,
      });
    }
    let rc = { unavailable: "project_unavailable" };
    if (rcProject) {
      const path = `/v2/projects/${encodeURIComponent(rcProject)}/customers/${encodeURIComponent(p.id)}/subscriptions`;
      const all = [];
      let next = `${path}?environment=production&limit=100`, failed = null;
      while (next) {
        const page = await rcGet(next);
        if (page.unavailable) { failed = page.unavailable; break; }
        if (!Array.isArray(page.items)) { failed = "invalid_response"; break; }
        all.push(...page.items);
        next = page.next_page ?? null;
      }
      if (failed) {
        rc = { unavailable: failed, customerAbsent: failed === "http_404" };
        if (failed !== "http_404" || linkedRC) unavailable.push({ reference, provider: "revenuecat", operation: "subscriptions", reason: failed });
      } else {
        const subscriptions = [];
        for (const sub of all) {
          let product = rcProducts.get(sub.product_id);
          if (!product) {
            product = await rcGet(`/v2/projects/${encodeURIComponent(rcProject)}/products/${encodeURIComponent(sub.product_id)}`);
            rcProducts.set(sub.product_id, product);
          }
          const keys = sub.entitlements?.items?.map(e => e.lookup_key) ?? [];
          const role = priority.find(key => keys.includes(key));
          subscriptions.push({
            environment: sub.environment, store: sub.store, status: sub.status,
            givesAccess: sub.gives_access, pendingPayment: sub.pending_payment,
            renewal: sub.auto_renewal_status, ownership: sub.ownership,
            product: product.store_identifier ?? null, productUnavailable: product.unavailable ?? null,
            mappedPlan: role ? entitlementPlans[role] : null,
            entitlementsComplete: !sub.entitlements?.next_page,
            startsAt: sub.current_period_starts_at ? new Date(sub.current_period_starts_at).toISOString() : null,
            endsAt: sub.current_period_ends_at ? new Date(sub.current_period_ends_at).toISOString() : null,
          });
        }
        rc = { subscriptions };
      }
    }
    let annualCheckout = null;
    if (p.annual_plan && p.stripe_customer_id && !linkedStripe) {
      const sessions = [], failures = [];
      for (let after = ""; ;) {
        const page = await stripeGet(`/checkout/sessions?customer=${encodeURIComponent(p.stripe_customer_id)}&limit=100${after ? `&starting_after=${encodeURIComponent(after)}` : ""}`);
        if (page.unavailable || !Array.isArray(page.data)) { failures.push(page.unavailable ?? "invalid_response"); break; }
        sessions.push(...page.data.filter(s => s.metadata?.annual_mode === "onetime"));
        if (!page.has_more) break;
        if (!page.data.length) { failures.push("invalid_pagination"); break; }
        after = page.data.at(-1).id;
      }
      annualCheckout = {
        failures,
        sessions: sessions.map(s => ({
          paid: s.payment_status === "paid", status: s.status, live: s.livemode,
          plan: s.metadata?.plan, accountMatches: s.metadata?.supabase_user_id === p.id,
          createdAt: new Date(s.created * 1000).toISOString(),
        })),
      };
    }
    reports.push({
      reference, plan: p.plan, admin: p.is_admin, provider: linkedRC ? "revenuecat" : linkedStripe ? "stripe" : "unlinked",
      localStatus: p.stripe_subscription_status, localEnd: p.stripe_current_period_end,
      billingDay: p.billing_day, override: p.reveal_credits_override,
      annualPlan: p.annual_plan, annualEnd: p.annual_plan_expires_at,
      catalog: catalog ? { ai: catalog.ai_search_credits, legacyIa: catalog.ia_credits, reveal: catalog.reveal_credits, active: catalog.is_active } : null,
      shared: wallet(p.shared), mirror: wallet(p.mirror), reveal: wallet(p.reveal),
      stripe, revenuecat: rc, annualCheckout,
    });
  }
  console.log(JSON.stringify({
    observedAt, databaseObservedAt, readOnly: true, accountCount: reports.length,
    stripeListComplete, stripeSubscriptionCount: stripeSubscriptions.length,
    unavailable, accounts: reports,
  }, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error("Read-only audit failed. Error details omitted to protect credentials.");
    process.exitCode = 1;
  });
}
