// Explicit schema-only install. Never executed by startup/build; no user activation.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json",import.meta.url))("pg");
let client;
let stage="arguments";
try {
  if (process.argv[2]!=="--apply" || ![3,4].includes(process.argv.length)
    || process.argv.length===4 && process.argv[3]!=="--notifications") throw new Error("Explicit apply required");
  const notifications=process.argv[3]==="--notifications";
  stage="target";
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname===`db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) throw new Error("Target mismatch");
  for (const key of [...url.searchParams.keys()]) if(key.startsWith("ssl")) url.searchParams.delete(key);
  stage="certificate";
  const ca = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",{signal:AbortSignal.timeout(15_000)});
  if(!ca.ok) throw new Error("Certificate unavailable");
  client = new Client({connectionString:url.toString(),ssl:{ca:await ca.text(),rejectUnauthorized:true},
    connectionTimeoutMillis:12_000,statement_timeout:25_000});
  stage="connection";
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout='5s'");
  const installed=(await client.query("SELECT to_regclass('public.individual_guest_program') IS NOT NULL installed")).rows[0].installed;
  if(!installed) {
    stage="legacy_policy";
    const legacy = (await client.query("SELECT prosrc,proowner,prosecdef FROM pg_proc WHERE oid='public.resolve_company_ai_wallet(uuid,uuid)'::regprocedure")).rows[0];
    if(!legacy?.prosecdef) throw new Error("Unexpected legacy security mode");
    const migration = (await readFile(new URL("../../supabase/migrations/v202_individual_guest_lifecycle.sql",import.meta.url),"utf8"))
      .replace(/^BEGIN;$/m,"").replace(/^COMMIT;$/m,"");
    stage="migration";
    await client.query(migration);
    const preserved=(await client.query("SELECT prosrc,proowner FROM pg_proc WHERE oid='public.resolve_company_ai_wallet_legacy_before_individual(uuid,uuid)'::regprocedure")).rows[0];
    if(preserved.prosrc!==legacy.prosrc || preserved.proowner!==legacy.proowner) throw new Error("Legacy policy not preserved exactly");
    const program = (await client.query("SELECT enabled,opened_at FROM public.individual_guest_program")).rows[0];
    if(program.enabled || program.opened_at!==null) throw new Error("Unexpected activation");
  }
  stage="permissions";
  const table=(await client.query(`SELECT
    (SELECT relrowsecurity FROM pg_class WHERE oid='public.individual_guest_program'::regclass) rls,
    has_table_privilege('anon','public.individual_guest_program','SELECT') public_read,
    has_table_privilege('authenticated','public.individual_guest_program','SELECT') client_read,
    has_table_privilege('service_role','public.individual_guest_program','UPDATE') direct_write`)).rows[0];
  if(!table.rls || table.public_read || table.client_read || table.direct_write) throw new Error("Program isolation failed");
  for(const signature of ["manage_individual_guest(uuid,uuid,text,uuid,jsonb,jsonb)",
    "refresh_individual_guest_proof(uuid,uuid,jsonb)","resolve_individual_guest_wallet(uuid,uuid)",
    "consume_bi_reveal_credit_v2(uuid,uuid,text,text)","resolve_company_ai_wallet(uuid,uuid)"]) {
    const acl=(await client.query(`SELECT has_function_privilege('anon',$1,'EXECUTE') public_exec,
      has_function_privilege('authenticated',$1,'EXECUTE') client_exec,
      has_function_privilege('service_role',$1,'EXECUTE') server_exec`,[`public.${signature}`])).rows[0];
    if(acl.public_exec || acl.client_exec || !acl.server_exec) throw new Error("RPC isolation failed");
  }
  const helper=(await client.query(`SELECT has_function_privilege('service_role','public.assert_individual_guest_proof(uuid,text,jsonb)','EXECUTE')
    OR has_function_privilege('service_role','public.resolve_company_ai_wallet_legacy_before_individual(uuid,uuid)','EXECUTE') allowed`)).rows[0];
  if(helper.allowed) throw new Error("Private helper exposed");
  if(notifications) {
    stage="notification_prerequisites";
    const prereq=(await client.query(`SELECT
      EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='claim_supported_artifacts'
        AND proargnames @> ARRAY['p_supported_types']) typed_claim,
      EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='enqueue_artifact'
        AND proargnames @> ARRAY['p_type','p_payload','p_idempotency_key','p_priority','p_max_attempts','p_available_at']) enqueue`)).rows[0];
    if(!prereq.typed_claim || !prereq.enqueue) throw new Error("Durable typed queue required");
    const exists=(await client.query("SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.access_foundation_events'::regclass AND tgname='individual_guest_invitation_outbox') installed")).rows[0].installed;
    if(!exists) {
      stage="notification_migration";
      const sql=(await readFile(new URL("../../supabase/migrations/v203_individual_guest_notifications.sql",import.meta.url),"utf8"))
        .replace(/^BEGIN;$/m,"").replace(/^COMMIT;$/m,"");
      await client.query(sql);
    }
    const exposed=(await client.query(`SELECT
      has_function_privilege('anon','public.enqueue_individual_guest_invitation()','EXECUTE')
      OR has_function_privilege('authenticated','public.enqueue_individual_guest_invitation()','EXECUTE')
      OR has_function_privilege('service_role','public.enqueue_individual_guest_invitation()','EXECUTE') exposed`)).rows[0].exposed;
    if(exposed) throw new Error("Notification trigger exposed");
  }
  await client.query("NOTIFY pgrst,'reload schema'");
  await client.query("COMMIT");
  console.log(JSON.stringify({installed:true,alreadyInstalled:installed,schemaOnly:true,
    usersActivated:0,invitationsSent:0,creditsChanged:0,legacyPolicyVerified:!installed,notificationOutboxInstalled:notifications}));
} catch(error) {
  if(client) await client.query("ROLLBACK").catch(()=>{});
  console.error(JSON.stringify({installed:false,rolledBack:true,stage,code:/^[A-Z0-9]{5}$/.test(error?.code??"")?error.code:"PRECONDITION_OR_CONNECTION_FAILED"}));
  process.exitCode=1;
} finally { if(client) await client.end().catch(()=>{}); }
