// Fully isolated PostgreSQL fixture. Unix socket only; no application credentials.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const require = createRequire(resolve("artifacts/api-server/package.json"));
const { Client } = require("pg");
const dir = await mkdtemp(join(tmpdir(), "ibhub-guest-sql-"));
let started = false;
const c = new Client({ host: dir, port: 55439, user: "fixture", database: "postgres" });
let assertions = 0;
const check = (condition, message) => { assert.ok(condition, message); assertions++; };
try {
  execFileSync("initdb", ["-D", join(dir,"data"), "-U", "fixture", "-A", "trust", "--no-locale", "-E", "UTF8"], { stdio: "ignore" });
  execFileSync("pg_ctl", ["-D",join(dir,"data"),"-l",join(dir,"postgres.log"),"-o",`-F -k ${dir} -p 55439 -c listen_addresses=''`,"-w","start"], { stdio:"ignore" });
  started = true;
  await c.connect();
  await c.query(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE profiles(id uuid PRIMARY KEY,username text,plan text,is_admin boolean DEFAULT false,
      courtesy_until timestamptz,stripe_subscription_id text,stripe_subscription_status text,
      reveal_credits_override integer,annual_plan text,annual_plan_expires_at timestamptz);
    CREATE TABLE plans(id text PRIMARY KEY,name text,features text[],ai_search_credits integer,
      reveal_credits integer,delivery_strategy text,is_active boolean,price_cents integer);
    CREATE TABLE admin_user_roles(user_id uuid,role_id uuid);
    CREATE TABLE admin_role_permissions(role_id uuid,permission_key text);
    CREATE TABLE company_pages(id uuid PRIMARY KEY,owner_id uuid);
    CREATE TABLE company_ai_wallet_shares(company_id uuid PRIMARY KEY,owner_id uuid,enabled boolean);
    CREATE TABLE company_page_admins(company_id uuid,user_id uuid);
    CREATE TABLE bi_reveal_credits(user_id uuid PRIMARY KEY,credits_remaining integer,credits_total integer,
      period_start date,one_time_credits integer DEFAULT 0,one_time_credits_expires_at timestamptz,updated_at timestamptz);
    CREATE TABLE ai_search_credits(LIKE bi_reveal_credits INCLUDING ALL);
    CREATE TABLE ai_credit_usage_log(user_id uuid,credit_type text,credits_used integer);
    CREATE TABLE bi_reveal_log(user_id uuid,record_type text,record_key text,created_at timestamptz DEFAULT now());
    CREATE FUNCTION sync_paid_plan_ai_credits(p_user_id uuid) RETURNS jsonb LANGUAGE sql AS
      'SELECT jsonb_build_object(''search_period_start'',date_trunc(''month'',now())::date)';
    INSERT INTO plans VALUES('executivo','Enterprise',ARRAY['mercado:idealbi','mercado:apresentacoes'],100,10,'all',true,100);
  `);
  await c.query(await readFile("supabase/migrations/v201_corporate_access_foundation.sql","utf8"));
  const oldSource=await readFile("supabase/migrations/v188_company_ai_wallet_transactional_authorization.sql","utf8");
  await c.query(oldSource.match(/CREATE OR REPLACE FUNCTION public\.resolve_company_ai_wallet[\s\S]*?\$\$;/)[0]);
  const oldPolicy=(await c.query("SELECT prosrc FROM pg_proc WHERE oid='resolve_company_ai_wallet(uuid,uuid)'::regprocedure")).rows[0].prosrc;
  await c.query(await readFile("supabase/migrations/v202_individual_guest_lifecycle.sql","utf8"));
  await c.query(`CREATE TABLE fixture_jobs(type text,payload jsonb,idempotency_key text UNIQUE);
    CREATE FUNCTION public.enqueue_artifact(p_type text,p_payload jsonb,p_idempotency_key text,
      p_priority integer DEFAULT 0,p_max_attempts integer DEFAULT 5,p_available_at timestamptz DEFAULT now())
      RETURNS jsonb LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO fixture_jobs VALUES(p_type,p_payload,p_idempotency_key) ON CONFLICT DO NOTHING;
        RETURN '{}'::jsonb;
      END $$;`);
  await c.query(await readFile("supabase/migrations/v203_individual_guest_notifications.sql","utf8"));
  check((await c.query("SELECT prosrc FROM pg_proc WHERE oid='resolve_company_ai_wallet_legacy_before_individual(uuid,uuid)'::regprocedure")).rows[0].prosrc===oldPolicy,"Published legacy policy copied byte-for-byte");
  const owner=randomUUID(), guest=randomUUID(), replacement=randomUUID(), stranger=randomUUID(), admin=randomUUID();
  for (const [user,name,plan,isAdmin] of [[owner,"owner","executivo",false],[guest,"guest_one","gratuito",false],
    [replacement,"guest_two","gratuito",false],[stranger,"stranger","gratuito",false],[admin,"admin","gratuito",true]]) {
    await c.query("INSERT INTO profiles(id,username,plan,is_admin,stripe_subscription_id,stripe_subscription_status) VALUES($1,$2,$3,$4,'sub_fixture','active')",[user,name,plan,isAdmin]);
  }
  const call = async (actor,action,agreement,payload,proof=null,key=randomUUID()) =>
    (await c.query("SELECT manage_individual_guest($1,$2,$3,$4,$5,$6) AS r",[actor,key,action,agreement,payload,proof])).rows[0].r;
  const rejects = async (fn,code) => {
    try { await fn(); assert.fail("Expected rejection"); } catch(e) { check(e.code===code,`Expected ${code}, got ${e.code}: ${e.message}`); }
  };
  const proof = () => ({provider:"stripe",plan_id:"executivo",profile_subscription_id:"sub_fixture",
    started_at:new Date().toISOString(),access_until:new Date(Date.now()+86400000).toISOString()});
  const terms={owner_user_id:owner,eligibility_source:"new_individual",source_reference:"internal_fixture"};
  const company=randomUUID();
  await c.query("INSERT INTO company_pages VALUES($1,$2);",[company,owner]);
  await c.query("INSERT INTO company_ai_wallet_shares VALUES($1,$2,true)",[company,owner]);
  await c.query("INSERT INTO company_page_admins VALUES($1,$2)",[company,stranger]);
  check((await c.query("SELECT resolve_company_ai_wallet($1,$2) id",[stranger,company])).rows[0].id===owner,"Legacy membership authorization still works while program disabled");
  await rejects(()=>c.query("SELECT resolve_company_ai_wallet($1,$2)",[guest,company]),"P0001");
  await rejects(()=>call(admin,"authorize",null,terms,proof()),"42501"); // Dormant by default.
  await rejects(()=>call(stranger,"program",null,{enabled:true}),"42501");
  await call(admin,"program",null,{enabled:true});
  await rejects(()=>call(admin,"authorize",null,terms,{...proof(),started_at:"2000-01-01T00:00:00Z"}),"42501");
  await rejects(()=>call(admin,"self_authorize",null,terms,proof()),"42501"); // Cannot sponsor a different actor.
  const key=randomUUID(), p=proof();
  let a=await call(owner,"self_authorize",null,terms,p,key);
  check(a.state==="ready","New paid purchase prepares only an empty guest slot");
  const replay=await call(owner,"self_authorize",null,terms,p,key);
  check(replay.replayed && replay.version===a.version,"Authorization replay does not duplicate anything");
  await rejects(()=>call(owner,"self_authorize",null,{...terms,source_reference:"other"},p,key),"23505");
  await rejects(()=>call(stranger,"invite",a.id,{expected_version:a.version,guest_username:"guest_one"},p),"42501");
  const inviteKey=randomUUID(),inviteVersion=a.version;
  a=await call(owner,"invite",a.id,{expected_version:inviteVersion,guest_username:"guest_one"},p,inviteKey);
  check((await c.query("SELECT count(*)::int n FROM fixture_jobs")).rows[0].n===3,"Invite atomically enqueues email, app and web push");
  await call(owner,"invite",a.id,{expected_version:inviteVersion,guest_username:"guest_one"},p,inviteKey);
  check((await c.query("SELECT count(*)::int n FROM fixture_jobs")).rows[0].n===3,"Invitation replay never duplicates notification jobs");
  await rejects(()=>call(owner,"accept",a.id,{expected_version:a.version},p),"40001");
  const acceptKey=randomUUID(), acceptVersion=a.version;
  a=await call(guest,"accept",a.id,{expected_version:acceptVersion},p,acceptKey);
  check(a.state==="active","Acceptance activates exactly one guest");
  check((await call(guest,"accept",a.id,{expected_version:acceptVersion},p,acceptKey)).replayed,"Acceptance replay");
  await rejects(()=>call(owner,"invite",a.id,{expected_version:a.version,guest_username:"guest_two"},p),"40001");
  const balance=(await c.query("SELECT count(*)::int n FROM bi_reveal_credits")).rows[0].n;
  check(balance===0,"Authorization/invite/accept grant zero credits");
  await c.query("INSERT INTO bi_reveal_credits VALUES($1,15,10,date_trunc('month',now()),5,now()+interval '30 days',now())",[owner]);
  const reveal=async(actor,wallet,key)=> (await c.query("SELECT consume_bi_reveal_credit_v2($1,$2,'retail_price',$3) r",[actor,wallet,key])).rows[0].r;
  let r=await reveal(guest,a.id,"fixture_product");
  check(r.ok && r.credits_remaining===14,"Guest debits owner wallet");
  check((await reveal(guest,a.id,"fixture_product")).credits_remaining===14,"Repeated reveal is free");
  const rows=await c.query("SELECT one_time_credits FROM bi_reveal_credits WHERE user_id=$1",[owner]);
  check(rows.rows[0].one_time_credits===5,"Unspent extras preserved");
  check((await c.query("SELECT plan FROM profiles WHERE id=$1",[guest])).rows[0].plan==="gratuito","Personal plan unchanged");
  await rejects(()=>reveal(stranger,a.id,"forbidden"),"42501");
  a=await call(owner,"revoke",a.id,{expected_version:a.version});
  await rejects(()=>reveal(guest,a.id,"after_revoke"),"42501");
  a=await call(owner,"invite",a.id,{expected_version:a.version,guest_username:"guest_two"},proof());
  a=await call(replacement,"accept",a.id,{expected_version:a.version},proof());
  check((await reveal(replacement,a.id,"replacement_product")).credits_remaining===13,"Replacement gets remaining shared pool, no new quota");
  await c.query("UPDATE profiles SET stripe_subscription_status='canceled' WHERE id=$1",[owner]);
  await rejects(()=>reveal(replacement,a.id,"expired"),"42501");
  await c.query("UPDATE profiles SET stripe_subscription_status='active' WHERE id=$1",[owner]);
  // Two connections, one remaining credit, personal owner + shared guest.
  await c.query("UPDATE bi_reveal_credits SET credits_remaining=1,one_time_credits=0 WHERE user_id=$1",[owner]);
  const second=new Client({host:dir,port:55439,user:"fixture",database:"postgres"});
  await second.connect();
  const [one,two]=await Promise.all([reveal(owner,null,"concurrent_owner"),second.query(
    "SELECT consume_bi_reveal_credit_v2($1,$2,'retail_price','concurrent_guest') r",[replacement,a.id]).then(x=>x.rows[0].r)]);
  await second.end();
  check(Number(one.ok)+Number(two.ok)===1,"Concurrent owner/guest cannot overspend or lose debit");
  a=await call(replacement,"leave",a.id,{expected_version:a.version});
  check(a.state==="ready","Leaving releases the slot, not the money");
  await c.query("ALTER TABLE fixture_jobs ADD CONSTRAINT simulate_queue_failure CHECK(false) NOT VALID");
  await rejects(()=>call(owner,"invite",a.id,{expected_version:a.version,guest_username:"guest_one"},proof()),"23514");
  check((await c.query("SELECT state,version FROM individual_guest_agreements WHERE id=$1",[a.id])).rows[0].state==="ready","Queue failure rolls back invitation and audit event");
  await c.query("ALTER TABLE fixture_jobs DROP CONSTRAINT simulate_queue_failure");
  a=await call(owner,"invite",a.id,{expected_version:a.version,guest_username:"guest_one"},proof());
  await c.query("UPDATE individual_guest_agreements SET invitation_expires_at=now()-interval '1 second' WHERE id=$1",[a.id]);
  await rejects(()=>call(guest,"accept",a.id,{expected_version:a.version},proof()),"40001");
  a=await call(guest,"decline",a.id,{expected_version:a.version});
  check(a.state==="ready","Expired invitation can be declined or revoked");
  await call(admin,"program",null,{enabled:false});
  const opened=(await c.query("SELECT opened_at FROM individual_guest_program")).rows[0].opened_at.toISOString();
  await call(admin,"program",null,{enabled:true});
  check((await c.query("SELECT opened_at FROM individual_guest_program")).rows[0].opened_at.toISOString()===opened,"Reopening cannot backdate eligibility");
  for (const role of ["anon","authenticated"]) {
    const access=(await c.query("SELECT has_function_privilege($1,'manage_individual_guest(uuid,uuid,text,uuid,jsonb,jsonb)','EXECUTE') ok",[role])).rows[0].ok;
    check(!access,`${role} cannot forge provider proof through RPC`);
  }
  check((await c.query("SELECT count(*)::int n FROM corporate_contracts")).rows[0].n===0,"Corporate contracts untouched");
  console.log(JSON.stringify({passed:true,assertions,isolatedLocalDatabase:true,realAccountsUsed:0}));
} finally {
  await c.end().catch(()=>{});
  if(started) execFileSync("pg_ctl",["-D",join(dir,"data"),"-m","immediate","-w","stop"],{stdio:"ignore"});
  await rm(dir,{recursive:true,force:true});
}
