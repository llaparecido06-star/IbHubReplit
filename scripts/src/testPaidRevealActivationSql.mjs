// Isolated PostgreSQL fixtures; no application secrets or real customer rows.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const { Client } = createRequire(resolve("artifacts/api-server/package.json"))("pg");
const dir=await mkdtemp(join(tmpdir(),"ibhub-reveal-activation-"));
const db=new Client({host:dir,port:55442,user:"fixture",database:"postgres"});
let started=false,checks=0;
const legacySchema=process.argv.includes("--legacy");
const check=(v,label)=>{assert.ok(v,label);checks++;};
const fixture=async(plan="gratuito",override=null)=>{
  const id=randomUUID();
  await db.query("insert into profiles(id,plan,reveal_credits_override) values($1,$2,$3)",[id,plan,override]);
  return id;
};
const state=async id=>(await db.query(`select p.plan,p.reveal_credits_override override,
  p.reveal_credits_override_source source,c.credits_total total,c.credits_remaining remaining,
  coalesce((to_jsonb(c)->>'one_time_credits')::int,greatest(0,c.credits_remaining-c.credits_total)) extras
  from profiles p left join bi_reveal_credits c on c.user_id=p.id where p.id=$1`,[id])).rows[0];
const activate=async(id,plan="basico")=>db.query("update profiles set plan=$2 where id=$1",[id,plan]);
try{
  execFileSync("initdb",["-D",join(dir,"data"),"-U","fixture","-A","trust","--no-locale","-E","UTF8"],{stdio:"ignore"});
  execFileSync("pg_ctl",["-D",join(dir,"data"),"-l",join(dir,"postgres.log"),"-o",`-F -k ${dir} -p 55442 -c listen_addresses=''`,"-w","start"],{stdio:"ignore"});
  started=true;await db.connect();
  await db.query(`create role anon;create role authenticated;create role service_role;
    create table profiles(id uuid primary key,plan text,billing_day integer default 1,reveal_credits_override integer);
    create table plans(id text primary key,ai_search_credits integer,reveal_credits integer);
    create table bi_reveal_credits(user_id uuid primary key,credits_remaining integer not null,credits_total integer not null,
      period_start date not null,one_time_credits integer default 0,one_time_credits_expires_at timestamptz,updated_at timestamptz);
    create table ai_search_credits(like bi_reveal_credits including all);
    alter table ai_search_credits add column unified_wallet_migrated_at timestamptz;
    create table ai_ia_credits(like bi_reveal_credits including all);
    insert into plans values('gratuito',0,0),('basico',10,2),('professional',40,10),('starter',0,0);
  `);
  if(legacySchema)await db.query(`alter table bi_reveal_credits drop column one_time_credits,
    drop column one_time_credits_expires_at;alter table bi_reveal_credits add column id uuid default gen_random_uuid()`);
  const old=await readFile("supabase/migrations/v196_zero_free_credit_quotas.sql","utf8");
  const fn=old.match(/CREATE OR REPLACE FUNCTION public\.enforce_free_reveal_override\(\)[\s\S]*?\$\$;/)[0];
  await db.query(fn);
  await db.query(`create trigger enforce_free_reveal_override before insert or update of plan,reveal_credits_override
    on profiles for each row execute function enforce_free_reveal_override()`);
  const ai=await readFile("supabase/migrations/v180_unified_ai_credit_wallet.sql","utf8");
  await db.query(ai.match(/CREATE OR REPLACE FUNCTION public\.sync_paid_plan_ai_credits\([\s\S]*?\$\$;/)[0]);
  const legacyFree=await fixture(),legacyPaid=await fixture("basico",0);
  await db.query(await readFile("supabase/migrations/v212_paid_reveal_activation.sql","utf8"));
  if(legacySchema){
    const probe=await fixture();
    await assert.rejects(activate(probe),/has no field "one_time_credits"/);checks++;
    check((await state(probe)).plan==="gratuito","original published-schema failure rolls activation back");
  }
  await db.query(await readFile("supabase/migrations/v213_reveal_activation_published_schema.sql","utf8"));
  check((await state(legacyPaid)).override===0,"installation does not modify existing paid restrictions");
  check((await state(legacyFree)).total===null,"installation does not backfill wallets");
  await activate(legacyFree);
  let s=await state(legacyFree);
  check(s.override===null&&s.total===2&&s.remaining===2,"legacy free policy zero released on next paid activation");
  check((await db.query("select credits_remaining from ai_search_credits where user_id=$1",[legacyFree])).rows[0].credits_remaining===10,"same transaction activates canonical AI quota");
  await db.query("update bi_reveal_credits set credits_remaining=1 where user_id=$1",[legacyFree]);
  await db.query("update ai_search_credits set credits_remaining=7 where user_id=$1",[legacyFree]);
  await activate(legacyFree);await activate(legacyFree);
  check((await state(legacyFree)).remaining===1,"duplicate activation cannot reload spent reveal credits");
  check((await db.query("select credits_remaining from ai_search_credits where user_id=$1",[legacyFree])).rows[0].credits_remaining===7,"duplicate activation preserves AI usage");
  await activate(legacyPaid);
  check((await state(legacyPaid)).override===0&&(await state(legacyPaid)).total===0,"existing paid administrative zero preserved");
  const free=await fixture();
  check((await state(free)).source==="free_policy","new free policy records provenance");
  await db.query("update profiles set reveal_credits_override=0 where id=$1",[free]);
  await activate(free);
  check((await state(free)).source==="admin"&&(await state(free)).override===0&&(await state(free)).remaining===0,"explicit zero on free profile survives upgrade");
  const combined=await fixture();
  await db.query("update profiles set plan='basico',reveal_credits_override=0 where id=$1",[combined]);
  check((await state(combined)).override===0,"explicit zero in combined plan update is not cleared");
  const custom=await fixture();
  await db.query("update profiles set plan='basico',reveal_credits_override=4 where id=$1",[custom]);
  check((await state(custom)).total===4,"positive administrative quota preserved");
  const extras=await fixture();
  await db.query(`insert into bi_reveal_credits(user_id,credits_remaining,credits_total,period_start)
    values($1,5,0,date_trunc('month',now())::date)`,[extras]);
  await activate(extras);s=await state(extras);
  check(s.total===2&&s.remaining===7&&s.extras===5,"legacy purchased balance survives with exactly one paid monthly grant");
  await activate(extras);check((await state(extras)).remaining===7,"extra balance not duplicated on replay");
  if(!legacySchema){
  await db.query("update bi_reveal_credits set credits_remaining=3,one_time_credits=5 where user_id=$1",[extras]);
  await activate(extras);check((await state(extras)).remaining===3,"stale extra metadata cannot recreate already consumed extras");
  await db.query("update bi_reveal_credits set credits_remaining=4,one_time_credits=3,one_time_credits_expires_at=now()-interval '1 day' where user_id=$1",[extras]);
  await activate(extras);check((await state(extras)).remaining===1&&(await state(extras)).extras===0,"expired extras are not renewed");
  }
  await db.query("update bi_reveal_credits set period_start=period_start-interval '1 month',credits_remaining=0 where user_id=$1",[extras]);
  await activate(extras);check((await state(extras)).remaining===2,"new billing cycle gets the current quota once");
  await activate(extras);check((await state(extras)).remaining===2,"new-cycle retry does not add a second quota");
  const starter=await fixture();await activate(starter,"starter");
  check((await state(starter)).total===0,"Starter does not receive Basic revelations");
  const packs=await fixture();
  await db.query(`insert into ai_search_credits(user_id,credits_remaining,credits_total,period_start,
    one_time_credits,one_time_credits_expires_at) values($1,5,0,date_trunc('month',now())::date,5,now()+interval '1 year')`,[packs]);
  await activate(packs);await activate(packs);
  const packState=(await db.query("select credits_remaining,one_time_credits from ai_search_credits where user_id=$1",[packs])).rows[0];
  check(packState.credits_remaining===15&&packState.one_time_credits===5,"activation preserves AI packs without duplicating them");
  await activate(legacyFree,"professional");
  check((await state(legacyFree)).total===10&&(await state(legacyFree)).remaining===9,"paid upgrade adds only quota difference, preserving spent credit");
  await activate(legacyFree,"basico");
  check((await state(legacyFree)).remaining===1,"paid downgrade preserves the already consumed credit");
  const concurrent=await fixture();
  const second=new Client({host:dir,port:55442,user:"fixture",database:"postgres"});
  await second.connect();
  try {
    await Promise.all([
      activate(concurrent),
      second.query("update profiles set plan='basico' where id=$1",[concurrent]),
    ]);
  } finally { await second.end(); }
  check((await state(concurrent)).remaining===2,"concurrent activations grant the reveal quota only once");
  check((await db.query("select credits_remaining from ai_search_credits where user_id=$1",[concurrent])).rows[0].credits_remaining===10,"concurrent activations do not double the AI quota");
  const failing=await fixture();
  await db.query(`create function fail_fixture() returns trigger language plpgsql as $$begin
    if new.user_id='${failing}'::uuid then raise exception 'fixture write failure';end if;return new;end;$$;
    create trigger fail_fixture before insert or update on bi_reveal_credits for each row execute function fail_fixture()`);
  await assert.rejects(activate(failing),/fixture write failure/);checks++;
  check((await state(failing)).plan==="gratuito"&&(await state(failing)).override===0,"wallet failure rolls profile activation back");
  check((await db.query("select count(*)::int n from ai_search_credits where user_id=$1",[failing])).rows[0].n===0,"wallet failure rolls AI grant back too");
  await assert.rejects(activate(concurrent,"unknown_catalogue_plan"),/quota unavailable/);checks++;
  check((await state(concurrent)).plan==="basico","unavailable catalogue cannot partially change the profile");
  const acl=(await db.query(`select
    not has_column_privilege('authenticated','profiles','reveal_credits_override_source','UPDATE') protected_source,
    not has_function_privilege('authenticated','sync_paid_reveal_activation()','EXECUTE') private_activation,
    not has_function_privilege('anon','mark_explicit_reveal_override()','EXECUTE') private_marker`)).rows[0];
  check(Object.values(acl).every(Boolean),"new provenance and helper functions are protected");
  console.log(JSON.stringify({passed:true,assertions:checks,schema:legacySchema?"published-legacy":"explicit-extra-metadata",isolatedDatabase:true,realAccountsOrPurchases:0}));
}finally{
  await db.end().catch(()=>{});
  if(started)execFileSync("pg_ctl",["-D",join(dir,"data"),"-m","immediate","stop"],{stdio:"ignore"});
  await rm(dir,{recursive:true,force:true});
}
