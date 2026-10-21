// Schema-only explicit deployment to the external application Supabase.
// No invitations, users, contracts, balances, queued messages or legacy data written.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json",import.meta.url))("pg");
let client, stage = "arguments";
try {
  if (process.argv.length !== 3 || process.argv[2] !== "--apply") throw new Error("Explicit apply required");
  stage = "target";
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) throw new Error("Target mismatch");
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  stage = "certificate";
  const ca = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15000) });
  if (!ca.ok) throw new Error("Certificate unavailable");
  client = new Client({ connectionString: url.toString(), ssl: { ca: await ca.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12000, statement_timeout: 25000 });
  stage = "connection"; await client.connect();
  await client.query("BEGIN"); await client.query("SET LOCAL lock_timeout='5s'");
  stage = "prerequisites";
  const { rows: [prerequisites] } = await client.query(`SELECT
    to_regclass('public.corporate_contracts') IS NOT NULL foundation,
    EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='enqueue_artifact') outbox,
    EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='claim_supported_artifacts'
      AND proargnames @> ARRAY['p_supported_types']) typed_claim,
    to_regclass('public.corporate_invitations') IS NOT NULL installed`);
  if (!prerequisites.foundation || !prerequisites.outbox || !prerequisites.typed_claim) throw new Error("Missing prerequisites");
  if (!prerequisites.installed) {
    stage = "migration";
    await client.query(await readFile(new URL("../../supabase/migrations/v204_corporate_invitations.sql",import.meta.url),"utf8"));
  }
  stage = "permissions";
  const { rows: [table] } = await client.query(`SELECT
    (SELECT relrowsecurity FROM pg_class WHERE oid='public.corporate_invitations'::regclass) rls,
    has_table_privilege('anon','public.corporate_invitations','SELECT') anon_read,
    has_table_privilege('authenticated','public.corporate_invitations','SELECT') client_read,
    has_table_privilege('service_role','public.corporate_invitations','SELECT') server_read,
    has_table_privilege('service_role','public.corporate_invitations','INSERT') direct_insert,
    has_table_privilege('service_role','public.corporate_invitations','UPDATE') direct_update,
    has_table_privilege('service_role','public.corporate_invitations','DELETE') direct_delete`);
  if (!table.rls || table.anon_read || table.client_read || !table.server_read
    || table.direct_insert || table.direct_update || table.direct_delete) throw new Error("Table isolation failed");
  for (const signature of ["manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)","read_my_corporate_invitations(uuid)"]) {
    const { rows: [acl] } = await client.query(`SELECT
      has_function_privilege('anon',$1,'EXECUTE') a,
      has_function_privilege('authenticated',$1,'EXECUTE') c,
      has_function_privilege('service_role',$1,'EXECUTE') s`,[`public.${signature}`]);
    if (acl.a || acl.c || !acl.s) throw new Error("RPC isolation failed");
  }
  for (const signature of ["protect_corporate_invitation_seat()","protect_corporate_invitation_plan()"]) {
    const { rows: [acl] } = await client.query(`SELECT
      has_function_privilege('anon',$1,'EXECUTE') OR has_function_privilege('authenticated',$1,'EXECUTE')
        OR has_function_privilege('service_role',$1,'EXECUTE') exposed`,[`public.${signature}`]);
    if (acl.exposed) throw new Error("Trigger helper exposed");
  }
  await client.query("NOTIFY pgrst,'reload schema'"); await client.query("COMMIT");
  console.log(JSON.stringify({ installed: true, externalSupabase: true, serverOnly: true,
    reservationsOnly: true, existingContractsModified: false, creditsChanged: false, messagesQueued: 0 }));
} catch {
  if (client) await client.query("ROLLBACK").catch(()=>{});
  console.error(`Corporate invitation schema installation failed at ${stage}; no credentials or personal data logged.`);
  process.exitCode=1;
} finally { if (client) await client.end().catch(()=>{}); }
