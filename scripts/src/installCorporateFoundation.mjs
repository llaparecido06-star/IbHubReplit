// Explicit schema-only installation in the external application Supabase.
// Never run on startup/build. No contracts, users, plans or balances are changed.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");
const tables = ["corporate_contracts", "corporate_contract_revisions", "corporate_seats",
  "corporate_wallets", "individual_guest_agreements", "access_foundation_events"];
let client;
try {
  if (process.argv.length !== 3 || process.argv[2] !== "--apply") throw new Error("Explicit apply required");
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw new Error("Target mismatch");
  }
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const response = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Certificate unavailable");
  client = new Client({
    connectionString: url.toString(), ssl: { ca: await response.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 20_000,
  });
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout='5s'");
  await client.query(await readFile(new URL("../../supabase/migrations/v201_corporate_access_foundation.sql", import.meta.url), "utf8"));
  for (const table of tables) {
    const { rows: [acl] } = await client.query(`SELECT
      (SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass) AS rls,
      has_table_privilege('anon',$1,'SELECT') AS anon_read,
      has_table_privilege('authenticated',$1,'SELECT') AS client_read,
      has_table_privilege('service_role',$1,'SELECT') AS server_read,
      has_table_privilege('service_role',$1,'INSERT') AS server_insert,
      has_table_privilege('service_role',$1,'UPDATE') AS server_update,
      has_table_privilege('service_role',$1,'DELETE') AS server_delete`, [`public.${table}`]);
    if (!acl.rls || acl.anon_read || acl.client_read || !acl.server_read
      || acl.server_insert || acl.server_update || acl.server_delete) throw new Error("Invalid table isolation");
    // Identifiers are constants above, never supplied by a user.
    const { rows: [{ count }] } = await client.query(`SELECT count(*)::integer AS count FROM public.${table}`);
    if (count !== 0) throw new Error("Unexpected foundation data");
  }
  for (const rpc of ["manage_corporate_draft(uuid,uuid,text,uuid,integer,jsonb)", "create_individual_guest_draft(uuid,uuid,jsonb)"]) {
    const { rows: [acl] } = await client.query(`SELECT
      has_function_privilege('anon',$1,'EXECUTE') AS anon_rpc,
      has_function_privilege('authenticated',$1,'EXECUTE') AS client_rpc,
      has_function_privilege('service_role',$1,'EXECUTE') AS server_rpc`, [`public.${rpc}`]);
    if (acl.anon_rpc || acl.client_rpc || !acl.server_rpc) throw new Error("Invalid RPC isolation");
  }
  for (const rpc of ["assert_access_foundation_admin(uuid)", "access_foundation_plan_snapshot(text)"]) {
    const { rows: [acl] } = await client.query(`SELECT
      has_function_privilege('anon',$1,'EXECUTE') AS anon_rpc,
      has_function_privilege('authenticated',$1,'EXECUTE') AS client_rpc,
      has_function_privilege('service_role',$1,'EXECUTE') AS server_rpc`, [`public.${rpc}`]);
    if (acl.anon_rpc || acl.client_rpc || acl.server_rpc) throw new Error("Invalid helper isolation");
  }
  await client.query("NOTIFY pgrst, 'reload schema'");
  await client.query("COMMIT");
  console.log(JSON.stringify({ installed: true, tables: tables.length, serverOnly: true,
    draftOnlyOperations: true, contractsCreated: 0, creditsGranted: 0, existingAccountsModified: false }));
} catch {
  if (client) await client.query("ROLLBACK").catch(() => {});
  console.error("Corporate foundation installation failed; no credentials or personal data logged.");
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
}
