// Explicit schema-only installation on the application's EXTERNAL Supabase.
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
 const cert=await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",{signal:AbortSignal.timeout(15000)});
 if(!cert.ok)throw new Error("CA unavailable");
 db=new Client({connectionString:url.toString(),ssl:{ca:await cert.text(),rejectUnauthorized:true},
  connectionTimeoutMillis:12000,statement_timeout:30000});
 stage="connection";await db.connect();await db.query("BEGIN");await db.query("SET LOCAL lock_timeout='5s'");
 const financial=async()=>(await db.query(`SELECT
  pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) personal,
  pg_get_functiondef('public.commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) corporate`)).rows[0];
 stage="prerequisites";const before=await financial();
 const {rows:[state]}=await db.query(`SELECT
  to_regprocedure('public.manage_corporate_commercial(uuid,uuid,uuid,text,jsonb)') IS NOT NULL prerequisite,
  to_regprocedure('public.manage_corporate_lifecycle(uuid,uuid,uuid,text,jsonb)') IS NOT NULL installed`);
 if(!state.prerequisite)throw new Error("Missing prerequisite");
 if(!state.installed){stage="migration";await db.query(await readFile(new URL("../../supabase/migrations/v208_corporate_lifecycle.sql",import.meta.url),"utf8"));}
 stage="isolation";
 if(JSON.stringify(before)!==JSON.stringify(await financial()))throw new Error("Financial contract drift");
 const {rows:[acl]}=await db.query(`SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.corporate_terminations'::regclass) rls,
  has_table_privilege('authenticated','public.corporate_terminations','SELECT') public_read,
  has_table_privilege('service_role','public.corporate_terminations','INSERT') direct_write`);
 if(!acl.rls||acl.public_read||acl.direct_write)throw new Error("Table isolation failed");
 for(const fn of ["manage_corporate_lifecycle(uuid,uuid,uuid,text,jsonb)","read_corporate_lifecycle_state(uuid)","apply_corporate_lifecycle_due(uuid)"]){
  const {rows:[p]}=await db.query(`SELECT has_function_privilege('anon',$1,'EXECUTE') a,
   has_function_privilege('authenticated',$1,'EXECUTE') u,has_function_privilege('service_role',$1,'EXECUTE') s`,[`public.${fn}`]);
  if(p.a||p.u||!p.s)throw new Error("RPC isolation failed");
 }
 await db.query("COMMIT");
 console.log(JSON.stringify({installed:true,externalSupabase:true,financialFunctionsPreserved:true,
  contractsChanged:0,balancesChanged:0,messagesSent:0,charges:0}));
}catch{
 if(db)await db.query("ROLLBACK").catch(()=>{});
 console.error(`Corporate lifecycle installation failed at ${stage}; rolled back; no credentials or personal data logged.`);
 process.exitCode=1;
}finally{if(db)await db.end().catch(()=>{});}
