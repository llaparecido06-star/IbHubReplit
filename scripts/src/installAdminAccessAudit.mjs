// Explicit DB-first migration for the application's external Supabase.
// Schema only. Does not grant/revoke any real access or backfill inferred events.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");
let client;
try {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw new Error("Target mismatch");
  }
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const response = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Certificate unavailable");
  client = new Client({ connectionString: url.toString(), ssl: { ca: await response.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 20_000 });
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout='5s'");
  await client.query(await readFile(new URL("../../supabase/migrations/v200_admin_module_access_audit.sql", import.meta.url), "utf8"));
  const { rows: [acl] } = await client.query(`SELECT
    (SELECT relrowsecurity FROM pg_class WHERE oid='public.admin_module_access_audit'::regclass) AS rls,
    has_table_privilege('authenticated','public.admin_module_access_audit','SELECT') AS client_read,
    has_table_privilege('service_role','public.admin_module_access_audit','SELECT') AS server_read,
    has_table_privilege('service_role','public.admin_module_access_audit','DELETE') AS server_delete,
    has_table_privilege('service_role','public.admin_module_access_audit','INSERT') AS server_insert,
    has_table_privilege('service_role','public.admin_module_access_audit','UPDATE') AS server_update,
    has_function_privilege('authenticated','public.set_admin_module_access(uuid,uuid,text,boolean)','EXECUTE') AS client_rpc,
    has_function_privilege('anon','public.set_admin_module_access(uuid,uuid,text,boolean)','EXECUTE') AS anon_rpc,
    has_function_privilege('service_role','public.set_admin_module_access(uuid,uuid,text,boolean)','EXECUTE') AS server_rpc`);
  if (!acl.rls || acl.client_read || !acl.server_read || acl.server_delete || acl.server_insert
    || acl.server_update || acl.client_rpc || acl.anon_rpc || !acl.server_rpc) throw new Error("Invalid audit isolation");
  await client.query("NOTIFY pgrst, 'reload schema'");
  await client.query("COMMIT");
  console.log(JSON.stringify({ installed: true, rls: true, serverOnly: true, userDataModified: false }));
} catch {
  if (client) await client.query("ROLLBACK").catch(() => {});
  console.error("Access audit migration failed; no credentials or personal data logged.");
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
}
