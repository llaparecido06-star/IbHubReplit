// Schema-only installation on the application's external Supabase.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");
let db, phase = "arguments";
try {
  if (process.argv[2] !== "--apply") throw Error("Explicit --apply required");
  phase = "target";
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw Error("External database target mismatch");
  }
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const cert = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15000) });
  if (!cert.ok) throw Error("Trusted CA unavailable");
  db = new Client({ connectionString: url.toString(), ssl: { ca: await cert.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12000, statement_timeout: 45000, application_name: "ibhub-stripe-schema-install" });
  await db.connect();
  await db.query("begin isolation level repeatable read");
  await db.query("set local lock_timeout='5s'");
  const profileDigest = async () => (await db.query(`select md5(coalesce(string_agg(
    md5((to_jsonb(p)-array['stripe_new_customer_id','stripe_subscription_account','stripe_annual_account'])::text),
    '' order by p.id),'')) digest from public.profiles p`)).rows[0].digest;
  const oldPrivileges = async () => (await db.query(`select r, a.attname,
    has_column_privilege(r,'public.profiles',a.attname,'INSERT') ins,
    has_column_privilege(r,'public.profiles',a.attname,'UPDATE') upd
    from pg_attribute a cross join unnest(array['anon','authenticated']) r
    where a.attrelid='public.profiles'::regclass and a.attnum>0 and not a.attisdropped
    and a.attname not in ('stripe_new_customer_id','stripe_subscription_account','stripe_annual_account')
    order by r,a.attnum`)).rows;
  phase = "preflight";
  const before = await profileDigest();
  const privileges = JSON.stringify(await oldPrivileges());
  const { rows: [state] } = await db.query(`select
    to_regclass('public.stripe_checkout_reservations') is not null reservation,
    to_regclass('public.stripe_account_events') is not null events`);
  if (state.reservation !== state.events) throw Error("Partial installation requires inspection");
  if (!state.reservation) {
    phase = "migration";
    const sql = (await readFile(new URL("../../supabase/migrations/v210_stripe_account_transition.sql", import.meta.url),"utf8"))
      .replace(/^begin;\s*$/m, "").replace(/^commit;\s*$/m, "");
    await db.query(sql);
  }
  phase = "validate";
  if (before !== await profileDigest()) throw Error("Existing profile data changed");
  if (privileges !== JSON.stringify(await oldPrivileges())) throw Error("Legacy column privileges changed");
  const { rows: [acl] } = await db.query(`select
    (select bool_and(c.relrowsecurity) from pg_class c where c.oid in (
      'public.stripe_checkout_reservations'::regclass,'public.stripe_account_events'::regclass)) rls,
    not exists(select 1 from unnest(array['anon','authenticated']) r
      cross join unnest(array['stripe_new_customer_id','stripe_subscription_account','stripe_annual_account']) col
      where has_column_privilege(r,'public.profiles',col,'UPDATE')
      or has_column_privilege(r,'public.profiles',col,'INSERT')) owner_columns_protected,
    not exists(select 1 from unnest(array['anon','authenticated']) r
      cross join unnest(array['public.stripe_checkout_reservations','public.stripe_account_events']) t
      where has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE')) tables_protected,
    not exists(select 1 from unnest(array['anon','authenticated']) r
      cross join unnest(array['public.reserve_stripe_checkout(uuid,text,text)',
        'public.claim_stripe_account_event(text,text,uuid,uuid)',
        'public.finish_stripe_account_event(text,text,uuid,boolean)']) f
      where has_function_privilege(r,f,'EXECUTE')) functions_protected,
    has_function_privilege('service_role','public.reserve_stripe_checkout(uuid,text,text)','EXECUTE')
      and has_function_privilege('service_role','public.claim_stripe_account_event(text,text,uuid,uuid)','EXECUTE')
      and has_function_privilege('service_role','public.finish_stripe_account_event(text,text,uuid,boolean)','EXECUTE') service_rpc`);
  if (!Object.values(acl).every(x => x === true)) throw Error("ACL validation failed");
  await db.query("commit");
  console.log(JSON.stringify({ schemaInstalled: true, newlyApplied: !state.reservation,
    externalTargetMatched: true, verifiedTLS: true, profileDataUnchanged: true,
    legacyPrivilegesUnchanged: true, ...acl }));
} catch (error) {
  if (db) await db.query("rollback").catch(() => {});
  console.error(JSON.stringify({ schemaInstalled: false, phase,
    errorType: error.code ?? error.name, reason: error.code ? "Database operation failed; transaction rolled back" : error.message }));
  process.exitCode = 1;
} finally { if (db) await db.end(); }
