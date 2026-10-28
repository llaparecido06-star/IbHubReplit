// Explicitly authorized campaign setup; no customers, charges or subscriptions.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const { Client } = require("pg");
const Stripe = require("stripe");
const reps = [
  ["jeanstelmach", "JEAN50", "Jean Stelmach"], ["bruno", "BRUNO50", "Bruno Florence"],
  ["prowine", "PROWINE50", "prowine"], ["karinekds", "KARINE50", "Karine KDS FOOD WINES"],
  ["absrs", "ABSRS50", "ABSRS"],
];
let db, phase = "arguments";
try {
  if (process.argv[2] !== "--apply") throw Error("Explicit --apply required");
  phase = "provider-preflight";
  const stripe = new Stripe(process.env.STRIPE_NEW_SECRET_KEY, { apiVersion: "2026-03-25.dahlia", timeout: 20000, maxNetworkRetries: 1 });
  const account = await stripe.accounts.retrieve();
  if (account.id !== "acct_1UQTTwQm4E2r8Aup" || !account.charges_enabled) throw Error("Account mismatch");
  const promotions = await stripe.promotionCodes.list({ code: "OFERTA50OFF", active: true, limit: 10 });
  const base = promotions.data.find(p => p.code === "OFERTA50OFF");
  const couponId = typeof base?.promotion.coupon === "string" ? base.promotion.coupon : base?.promotion.coupon?.id;
  if (!base || !couponId) throw Error("Base promotion missing");
  const coupon = await stripe.coupons.retrieve(couponId, { expand: ["applies_to"] });
  const deadline = Math.floor(Date.parse("2026-11-07T02:59:00Z") / 1000);
  if (!coupon.valid || coupon.percent_off !== 50 || coupon.amount_off !== null
    || !(coupon.duration === "once" || (coupon.duration === "repeating" && coupon.duration_in_months === 1))
    || base.expires_at !== deadline || coupon.redeem_by !== deadline) throw Error("Offer rules mismatch");
  const prices = await Promise.all([
    "price_1UVXrFQm4E2r8Aup6UpVi0FF","price_1UVXroQm4E2r8Aup3Ndets5L",
    "price_1UVXsDQm4E2r8AupoIqQNDYQ","price_1UVXsZQm4E2r8AupeAfvMmWS",
    "price_1UVXsrQm4E2r8AupBNjCC7El",
  ].map(p => stripe.prices.retrieve(p)));
  const products = prices.map(p => typeof p.product === "string" ? p.product : p.product.id).sort();
  if (JSON.stringify(products) !== JSON.stringify([...(coupon.applies_to?.products ?? [])].sort())
    || prices.some(p => !p.active || p.currency !== "brl" || p.recurring?.interval !== "month")) throw Error("Product restriction mismatch");

  phase = "database-target";
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) throw Error("Database target mismatch");
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const cert = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt", { signal: AbortSignal.timeout(15000) });
  if (!cert.ok) throw Error("Trusted CA unavailable");
  db = new Client({ connectionString: url.toString(), ssl: { ca: await cert.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12000, statement_timeout: 30000, application_name: "ibhub-launch-attribution-setup" });
  await db.connect();
  phase = "schema";
  const exists = (await db.query("select to_regclass('public.launch_sales_payments') is not null installed")).rows[0].installed;
  if (!exists) await db.query(await readFile(new URL("../../supabase/migrations/v211_launch_sales_attribution.sql", import.meta.url), "utf8"));
  phase = "links";
  for (const [code, , name] of reps) {
    const current = await db.query("select id,active from public.event_referral_links where event_slug=$1 and code=$2",
      ["ibhub-lancamento-outubro-2026", code]);
    if (!current.rowCount) {
      await db.query("insert into public.event_referral_links(event_slug,code,display_name,role,active) values($1,$2,$3,'representative',true)",
        ["ibhub-lancamento-outubro-2026", code, name]);
    } else if (!current.rows[0].active) throw Error("Representative inactive; manual review required");
  }
  phase = "promotion-codes";
  for (const [referral, code] of reps) {
    const existing = await stripe.promotionCodes.list({ code, active: true, limit: 10 });
    let promotion = existing.data.find(p => p.code.toUpperCase() === code);
    if (!promotion) promotion = await stripe.promotionCodes.create({
      code, promotion: { type: "coupon", coupon: coupon.id }, expires_at: deadline,
      metadata: { campaign: "launch_2026", referral_code: referral },
    }, { idempotencyKey: `ibhub-launch-2026:${referral}:${coupon.id}` });
    const actualCoupon = typeof promotion.promotion.coupon === "string" ? promotion.promotion.coupon : promotion.promotion.coupon.id;
    if (actualCoupon !== coupon.id || !promotion.active || promotion.expires_at !== deadline
      || promotion.restrictions.first_time_transaction) throw Error("Representative promotion mismatch");
    console.log(JSON.stringify({ representative: referral, code, active: true, percentOff: 50, firstMonthOnly: true }));
  }
  phase = "webhook";
  const endpoints = await stripe.webhookEndpoints.list({ limit: 100 });
  const endpoint = endpoints.data.find(e => e.url === "https://www.ibhub.com.br/api/stripe/webhook" && e.status === "enabled");
  if (!endpoint) throw Error("Production webhook missing");
  if (!endpoint.enabled_events.includes("*") && !endpoint.enabled_events.includes("charge.refunded")) {
    await stripe.webhookEndpoints.update(endpoint.id, { enabled_events: [...endpoint.enabled_events, "invoice.paid", "charge.refunded"] });
  }
  phase = "acl-validation";
  const acl = (await db.query(`select
    not has_table_privilege('authenticated','public.launch_sales_payments','SELECT') private_ledger,
    not has_function_privilege('authenticated','public.launch_sales_summary()','EXECUTE') private_summary,
    has_function_privilege('service_role','public.launch_sales_summary()','EXECUTE') server_summary,
    (select relrowsecurity from pg_class where oid='public.launch_sales_payments'::regclass) rls`)).rows[0];
  if (!Object.values(acl).every(Boolean)) throw Error("ACL verification failed");
  console.log(JSON.stringify({ schemaReady: true, aclVerified: true, newRepresentatives: 5, financialOperations: 0, requiresRepublish: true }));
} catch (error) {
  if (db) { try { await db.query("rollback"); } catch {} }
  console.error(JSON.stringify({ failedPhase: phase, errorType: error?.constructor?.name, code: error?.code }));
  process.exitCode = 1;
} finally { if (db) await db.end(); }
