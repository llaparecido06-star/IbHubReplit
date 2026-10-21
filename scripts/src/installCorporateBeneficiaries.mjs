// Schema only, explicit authorization. No beneficiary changes or messages.
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
const {Client}=createRequire(new URL("../../artifacts/api-server/package.json",import.meta.url))("pg");
let db,stage="arguments";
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
  db=new Client({connectionString:url.toString(),ssl:{ca:await ca.text(),rejectUnauthorized:true},connectionTimeoutMillis:12000,statement_timeout:30000});
  stage="connection";await db.connect();await db.query("BEGIN");await db.query("SET LOCAL lock_timeout='5s'");
  stage="prerequisites";
  const {rows:[before]}=await db.query(`SELECT
    to_regprocedure('public.activate_corporate_contract(uuid,uuid,uuid,integer)') IS NOT NULL activation,
    to_regprocedure('public.remove_corporate_beneficiary(uuid,uuid,uuid,integer,integer)') IS NOT NULL installed,
    pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) legacy,
    pg_get_functiondef('public.commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) corporate`);
  if(!before.activation)throw new Error("Prerequisites missing");
  if(!before.installed){stage="migration";await db.query(await readFile(new URL("../../supabase/migrations/v206_corporate_beneficiary_changes.sql",import.meta.url),"utf8"));}
  stage="isolation";
  const {rows:[after]}=await db.query(`SELECT
    pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) legacy,
    pg_get_functiondef('public.commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) corporate`);
  if(before.legacy!==after.legacy||before.corporate!==after.corporate)throw new Error("Financial drift");
  for(const table of ["corporate_credit_movements","corporate_benefit_notices"]){
    const {rows:[acl]}=await db.query(`SELECT
      (SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass) rls,
      has_table_privilege('authenticated',$1,'SELECT') r,
      has_table_privilege('service_role',$1,'INSERT') w`,[`public.${table}`]);
    if(!acl.rls||acl.r||acl.w)throw new Error("Table isolation failed");
  }
  for(const signature of ["remove_corporate_beneficiary(uuid,uuid,uuid,integer,integer)","read_corporate_seat_labels(uuid)",
    "manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)","consume_corporate_credit(uuid,uuid,text,text,text)"]){
    const {rows:[acl]}=await db.query(`SELECT has_function_privilege('anon',$1,'EXECUTE') a,
      has_function_privilege('authenticated',$1,'EXECUTE') c,has_function_privilege('service_role',$1,'EXECUTE') s`,[`public.${signature}`]);
    if(acl.a||acl.c||!acl.s)throw new Error("RPC isolation failed");
  }
  await db.query("COMMIT");
  console.log(JSON.stringify({installed:true,externalSupabase:true,legacyFinancialFunctionsPreserved:true,
    beneficiariesChanged:0,balancesMoved:0,messagesSent:0,providersCharged:0}));
}catch{
  if(db)await db.query("ROLLBACK").catch(()=>{});
  console.error(`Corporate beneficiary schema installation failed at ${stage}; rolled back. No credentials or personal data logged.`);
  process.exitCode=1;
}finally{if(db)await db.end().catch(()=>{});}
