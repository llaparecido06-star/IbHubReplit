// Explicit schema-only installer for the external application Supabase.
// Never call this from build/start; no account, contract or wallet is activated.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const {Client}=createRequire(new URL("../../artifacts/api-server/package.json",import.meta.url))("pg");
let client,stage="arguments";
try{
  if(process.argv.length!==3||process.argv[2]!=="--apply")throw new Error("Explicit apply required");
  stage="target";
  const url=new URL(process.env.SUPABASE_DB_URL);
  const ref=new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if(!(url.hostname===`db.${ref}.supabase.co`||decodeURIComponent(url.username).endsWith(`.${ref}`)))throw new Error("Target mismatch");
  for(const key of [...url.searchParams.keys()])if(key.startsWith("ssl"))url.searchParams.delete(key);
  stage="certificate";
  const ca=await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",{signal:AbortSignal.timeout(15000)});
  if(!ca.ok)throw new Error("Certificate unavailable");
  client=new Client({connectionString:url.toString(),ssl:{ca:await ca.text(),rejectUnauthorized:true},
    connectionTimeoutMillis:12000,statement_timeout:30000});
  stage="connection";await client.connect();
  await client.query("BEGIN");await client.query("SET LOCAL lock_timeout='5s'");
  stage="prerequisites";
  const {rows:[before]}=await client.query(`SELECT
    to_regclass('public.corporate_invitations') IS NOT NULL invitations,
    to_regprocedure('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)') IS NOT NULL paid,
    to_regprocedure('public.activate_corporate_contract(uuid,uuid,uuid,integer)') IS NOT NULL installed,
    pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) legacy`);
  if(!before.invitations||!before.paid)throw new Error("Prerequisites missing");
  if(!before.installed){
    stage="migration";
    await client.query(await readFile(new URL("../../supabase/migrations/v205_corporate_activation.sql",import.meta.url),"utf8"));
  }
  stage="isolation";
  const {rows:[after]}=await client.query(`SELECT
    pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) legacy,
    (SELECT relrowsecurity FROM pg_class WHERE oid='public.corporate_revealed_records'::regclass) rls,
    has_table_privilege('authenticated','public.corporate_revealed_records','SELECT') client_read,
    has_table_privilege('service_role','public.corporate_wallets','UPDATE') direct_write`);
  if(before.legacy!==after.legacy||!after.rls||after.client_read||after.direct_write)throw new Error("Isolation failed");
  for(const signature of ["read_corporate_access(uuid,uuid)","activate_corporate_contract(uuid,uuid,uuid,integer)",
    "consume_corporate_credit(uuid,uuid,text,text,text)","commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb)"]){
    const {rows:[acl]}=await client.query(`SELECT has_function_privilege('anon',$1,'EXECUTE') a,
      has_function_privilege('authenticated',$1,'EXECUTE') c,has_function_privilege('service_role',$1,'EXECUTE') s`,[`public.${signature}`]);
    if(acl.a||acl.c||!acl.s)throw new Error("RPC isolation failed");
  }
  await client.query("COMMIT");
  console.log(JSON.stringify({installed:true,externalSupabase:true,legacyPreserved:true,
    contractsActivated:0,realDebits:0,providersCharged:0,messagesSent:0}));
}catch{
  if(client)await client.query("ROLLBACK").catch(()=>{});
  console.error(`Corporate activation schema installation failed at ${stage}; transaction rolled back, no credentials or personal data logged.`);
  process.exitCode=1;
}finally{if(client)await client.end().catch(()=>{});}
