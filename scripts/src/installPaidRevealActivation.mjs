// Authorized additive fix on the application's external Supabase.
// Installs future-activation rules only. Never updates existing customer rows.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const { Client }=createRequire(new URL("../../artifacts/api-server/package.json",import.meta.url))("pg");
let db,phase="arguments";
try{
  if(!["--check","--apply"].includes(process.argv[2]))throw Error("Explicit --check or --apply required");
  phase="verified-target";
  const url=new URL(process.env.SUPABASE_DB_URL);
  const ref=new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if(!(url.hostname===`db.${ref}.supabase.co`||decodeURIComponent(url.username).endsWith(`.${ref}`)))throw Error("External target mismatch");
  for(const k of [...url.searchParams.keys()])if(k.startsWith("ssl"))url.searchParams.delete(k);
  const ca=await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",{signal:AbortSignal.timeout(15000)});
  if(!ca.ok)throw Error("Verified CA unavailable");
  db=new Client({connectionString:url.toString(),ssl:{ca:await ca.text(),rejectUnauthorized:true},
    connectionTimeoutMillis:12000,statement_timeout:30000,application_name:"ibhub-paid-reveal-activation-install"});
  await db.connect();await db.query("begin isolation level repeatable read");
  await db.query("set local lock_timeout='5s'");
  phase="published-contract";
  const sql=await readFile(new URL("../../supabase/migrations/v212_paid_reveal_activation.sql",import.meta.url),"utf8");
  const compatibleSql=await readFile(new URL("../../supabase/migrations/v213_reveal_activation_published_schema.sql",import.meta.url),"utf8");
  const legacy=await readFile(new URL("../../supabase/migrations/v196_zero_free_credit_quotas.sql",import.meta.url),"utf8");
  const body=s=>s.match(/CREATE OR REPLACE FUNCTION public\.enforce_free_reveal_override\(\)[\s\S]*?AS \$\$([\s\S]*?)\$\$;/i)[1].replace(/\s+/g," ").trim();
  const live=(await db.query(`select prosrc,proowner,
    (select string_agg(x::text,',' order by x::text) from unnest(proacl) x) acl
    from pg_proc where oid='public.enforce_free_reveal_override()'::regprocedure`)).rows[0];
  const current=live.prosrc.replace(/\s+/g," ").trim();
  if(current!==body(legacy)&&current!==body(sql))throw Error("Published free-policy function differs; manual review required");
  const protectedDigest=async()=>{
    const p=(await db.query(`select md5(coalesce(string_agg(
      md5((to_jsonb(p)-'reveal_credits_override_source')::text),'' order by p.id),'')) digest
      from public.profiles p`)).rows[0].digest;
    const wallets={};
    for(const table of ["ai_search_credits","ai_ia_credits","bi_reveal_credits"])
      wallets[table]=(await db.query(`select md5(coalesce(string_agg(md5(to_jsonb(w)::text),'' order by user_id),'')) digest from public.${table} w`)).rows[0].digest;
    return JSON.stringify({p,wallets});
  };
  const aiDefinition=(await db.query("select pg_get_functiondef('public.sync_paid_plan_ai_credits(uuid)'::regprocedure) def")).rows[0].def;
  const before=await protectedDigest();
  if(process.argv[2]==="--check"){
    const activation=(await db.query("select prosrc from pg_proc where oid='public.sync_paid_reveal_activation()'::regprocedure")).rows[0]?.prosrc;
    const expected=compatibleSql.match(/AS \$\$([\s\S]*?)\$\$;/)[1];
    await db.query("rollback");console.log(JSON.stringify({preflightPassed:true,externalTargetMatched:true,verifiedTLS:true,publishedPolicyRecognized:true,alreadyInstalled:current===body(sql),activationCompatible:activation?.replace(/\s+/g," ").trim()===expected.replace(/\s+/g," ").trim(),dataMutations:0}));
  }else{
    phase="install";
    if(current!==body(sql))await db.query(sql.replace(/^BEGIN;\s*$/m,"").replace(/^COMMIT;\s*$/m,""));
    await db.query(compatibleSql.replace(/^BEGIN;\s*$/m,"").replace(/^COMMIT;\s*$/m,""));
    phase="invariants";
    if(before!==await protectedDigest())throw Error("Existing profile or wallet data changed");
    if(aiDefinition!==(await db.query("select pg_get_functiondef('public.sync_paid_plan_ai_credits(uuid)'::regprocedure) def")).rows[0].def)throw Error("Published AI authorization changed");
    const post=(await db.query(`select proowner,(select string_agg(x::text,',' order by x::text) from unnest(proacl) x) acl
      from pg_proc where oid='public.enforce_free_reveal_override()'::regprocedure`)).rows[0];
    if(post.proowner!==live.proowner||post.acl!==live.acl)throw Error("Published free-policy identity changed");
    const acl=(await db.query(`select
      not has_column_privilege('anon','public.profiles','reveal_credits_override_source','INSERT') anon_insert,
      not has_column_privilege('authenticated','public.profiles','reveal_credits_override_source','UPDATE') client_update,
      not has_column_privilege('authenticated','public.profiles','reveal_credits_override_source','INSERT') client_insert,
      not has_function_privilege('authenticated','public.sync_paid_reveal_activation()','EXECUTE') private_activation,
      not has_function_privilege('anon','public.mark_explicit_reveal_override()','EXECUTE') private_marker,
      (select count(*)=2 from pg_trigger where tgrelid='public.profiles'::regclass
        and tgname in ('a_mark_explicit_reveal_override','sync_paid_reveal_activation') and tgenabled='O') triggers_enabled`)).rows[0];
    if(!Object.values(acl).every(Boolean))throw Error("Protected activation ACL failed");
    await db.query("commit");
    console.log(JSON.stringify({installed:true,externalTargetMatched:true,verifiedTLS:true,
      existingProfilesAndBalancesUnchanged:true,publishedAiFunctionUnchanged:true,
      publishedFunctionOwnerAndAclPreserved:true,aclVerified:true,requiresRepublish:false,providerMutations:0}));
  }
}catch(e){
  if(db)await db.query("rollback").catch(()=>{});
  console.error(JSON.stringify({installed:false,phase,errorType:e.constructor?.name,code:e.code??null}));
  process.exitCode=1;
}finally{if(db)await db.end();}
