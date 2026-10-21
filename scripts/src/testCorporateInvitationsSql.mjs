// Isolated PostgreSQL fixtures on a Unix socket. Never use application credentials.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { corporateActivationSqlFixtures } from "./corporateActivationSqlFixtures.mjs";
import { corporateBeneficiarySqlFixtures } from "./corporateBeneficiarySqlFixtures.mjs";
import { corporateCommercialSqlFixtures } from "./corporateCommercialSqlFixtures.mjs";
import { corporateLifecycleSqlFixtures } from "./corporateLifecycleSqlFixtures.mjs";
const { Client } = createRequire(resolve("artifacts/api-server/package.json"))("pg");
const dir = await mkdtemp(join(tmpdir(), "ibhub-corporate-sql-"));
const opts = { host: dir, port: 55441, user: "fixture", database: "postgres" };
const db = new Client(opts);
let started = false, assertions = 0;
const check = (ok, message) => { assert.ok(ok, message); assertions++; };
const sql = async (q, params=[]) => (await db.query(q, params)).rows;
const rejected = async (fn, code) => {
  try { await fn(); assert.fail(`Expected ${code}`); }
  catch(e) { check(e.code === code, `Expected ${code}, got ${e.code}: ${e.message}`); }
};
try {
  execFileSync("initdb", ["-D", join(dir, "data"), "-U", "fixture", "-A", "trust", "--no-locale", "-E", "UTF8"], { stdio: "ignore" });
  execFileSync("pg_ctl", ["-D", join(dir,"data"), "-l", join(dir,"postgres.log"),
    "-o", `-F -k ${dir} -p 55441 -c listen_addresses=''`, "-w", "start"], { stdio:"ignore" });
  started = true; await db.connect();
  await db.query(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
    CREATE TABLE profiles(id uuid PRIMARY KEY,is_admin boolean DEFAULT false,plan text DEFAULT 'gratuito');
    CREATE TABLE plans(id text PRIMARY KEY,name text,features text[],ai_search_credits integer,
      reveal_credits integer,delivery_strategy text,is_active boolean,price_cents integer);
    CREATE TABLE admin_user_roles(user_id uuid,role_id uuid);
    CREATE TABLE admin_role_permissions(role_id uuid,permission_key text);
    CREATE TABLE fixture_jobs(type text,payload jsonb,idempotency_key text UNIQUE);
    CREATE FUNCTION enqueue_artifact(p_type text,p_payload jsonb,p_idempotency_key text,
      p_priority integer DEFAULT 0,p_max_attempts integer DEFAULT 5,p_available_at timestamptz DEFAULT now())
      RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN
      INSERT INTO fixture_jobs VALUES(p_type,p_payload,p_idempotency_key) ON CONFLICT DO NOTHING;
      RETURN '{}'::jsonb; END $$;
    INSERT INTO plans VALUES('executivo','Enterprise',ARRAY['mercado:idealbi'],100,10,'all',true,100),
      ('basico','Basic',ARRAY[]::text[],10,1,'none',true,50);
  `);
  await db.query(await readFile("supabase/migrations/v201_corporate_access_foundation.sql","utf8"));
  await db.query(await readFile("supabase/migrations/v204_corporate_invitations.sql","utf8"));
  const admin = randomUUID(), user = randomUUID(), other = randomUUID(), unverified = randomUUID();
  for (const [id,email,verified,isAdmin] of [
    [admin,"admin@example.invalid",true,true],[user,"user@example.invalid",true,false],
    [other,"other@example.invalid",true,false],[unverified,"unverified@example.invalid",false,false],
  ]) {
    await sql("INSERT INTO profiles(id,is_admin) VALUES($1,$2)",[id,isAdmin]);
    await sql("INSERT INTO auth.users VALUES($1,$2,$3)",[id,email,verified ? new Date() : null]);
  }
  const terms = { company_name:"Fixture company", financial_contact_name:"Fixture finance",
    financial_contact_email:"finance@example.invalid",plan_id:"executivo",seat_count:2,
    unit_price_cents:37499,discount_bps:1025,billing_interval:"month",
    starts_at:new Date().toISOString(),ends_at:new Date(Date.now()+90*86400000).toISOString(),commercial_terms:"Fixture only" };
  const draft = async (action,cid,version,payload,key=randomUUID()) =>
    (await sql("SELECT manage_corporate_draft($1,$2,$3,$4,$5,$6) r",[admin,key,action,cid,version,payload]))[0].r;
  const create = () => draft("create",null,null,terms);
  const call = async (action,cid,iid,version,payload={},actor=admin,key=randomUUID(),client=db) =>
    (await client.query("SELECT manage_corporate_invitation($1,$2,$3,$4,$5,$6,$7) r",
      [actor,key,action,cid,iid,version,payload])).rows[0].r;
  const invitations = async actor => (await sql("SELECT read_my_corporate_invitations($1) r",[actor]))[0].r;
  let c = await create();
  const key = randomUUID(), payload = {seat_number:1,email:"USER@example.invalid"};
  const first = await call("invite",c.id,null,1,payload,admin,key);
  check(first.version===2 && first.state==="draft","Invite changes draft revision only");
  check((await sql("SELECT count(*) n FROM fixture_jobs"))[0].n==="3","Transactional outbox has three channels");
  check((await sql("SELECT * FROM corporate_invitations WHERE id=$1",[first.invitation_id]))[0].email==="user@example.invalid","Canonical email");
  const replay = await call("invite",c.id,null,1,payload,admin,key);
  check(replay.replayed && replay.version===2,"Same request safely replays");
  check((await sql("SELECT count(*) n FROM fixture_jobs"))[0].n==="3","Replay does not enqueue again");
  await rejected(()=>call("invite",c.id,null,2,{seat_number:2,email:"new@example.invalid"},admin,key),"23505");
  await rejected(()=>call("invite",c.id,null,1,{seat_number:2,email:"new@example.invalid"}),"40001");
  await rejected(()=>call("invite",c.id,null,2,{seat_number:2,email:"new@example.invalid"},other),"42501");
  await rejected(()=>call("invite",c.id,null,2,{seat_number:1,email:"new@example.invalid"}),"23505");
  await rejected(()=>draft("assign",c.id,2,{seat_number:1,user_id:other}),"40001");
  await rejected(()=>draft("revise",c.id,2,{...terms,plan_id:"basico"}),"40001");
  check((await invitations(user)).length===1 && (await invitations(other)).length===0,"Only verified target sees invitation");
  await rejected(()=>call("accept",null,first.invitation_id,1,{},other),"42501");
  const acceptedKey = randomUUID();
  const accepted = await call("accept",null,first.invitation_id,1,{},user,acceptedKey);
  check(accepted.version===3,"Acceptance records contract revision and audit");
  check((await call("accept",null,first.invitation_id,1,{},user,acceptedKey)).replayed,"Acceptance safely replays");
  check((await invitations(user)).length===0,"Accepted invitation no longer pending");
  check((await sql("SELECT assigned_user_id FROM corporate_seats WHERE contract_id=$1 AND seat_number=1",[c.id]))[0].assigned_user_id===user,"Acceptance reserves correct seat");
  check((await sql("SELECT plan FROM profiles WHERE id=$1",[user]))[0].plan==="gratuito","Personal plan unchanged");
  check((await sql("SELECT bool_and(remaining=0 AND cycle_start IS NULL AND expires_at IS NULL) ok FROM corporate_wallets"))[0].ok,"No credits activated");
  await rejected(()=>call("cancel",c.id,first.invitation_id,3),"40001");
  let c2 = await create();
  await rejected(()=>call("invite",c2.id,null,1,{seat_number:1,email:"user@example.invalid"}),"23505");
  const pending = await call("invite",c2.id,null,1,{seat_number:2,email:"unknown@example.invalid"});
  check((await sql("SELECT recipient_user_id FROM corporate_invitations WHERE id=$1",[pending.invitation_id]))[0].recipient_user_id===null,"Unknown user may receive email invite");
  await rejected(()=>draft("revise",c2.id,2,{...terms,seat_count:1}),"40001");
  await rejected(()=>call("resend",c2.id,pending.invitation_id,2),"40001");
  await sql("UPDATE corporate_invitations SET updated_at=now()-interval '2 minutes' WHERE id=$1",[pending.invitation_id]);
  const resent = await call("resend",c2.id,pending.invitation_id,2);
  check(resent.version===3,"Resend creates a new auditable version");
  check((await sql("SELECT version FROM corporate_invitations WHERE id=$1",[pending.invitation_id]))[0].version===2,"Old queued notifications become stale");
  const cancelKey = randomUUID();
  await call("cancel",c2.id,pending.invitation_id,3,{},admin,cancelKey);
  check((await call("cancel",c2.id,pending.invitation_id,3,{},admin,cancelKey)).replayed,"Cancellation replays");
  check((await sql("SELECT count(*) n FROM fixture_jobs"))[0].n==="9","Cancellation queues no mail or push");
  await rejected(()=>call("accept",null,pending.invitation_id,2,{},other),"40001");
  await draft("revise",c2.id,4,{...terms,seat_count:1});
  check((await sql("SELECT count(*) n FROM corporate_invitations WHERE id=$1",[pending.invitation_id]))[0].n==="1","Shrinking retains cancelled invitation history");
  // Account creation after invitation; verified email is required on acceptance.
  let c3 = await create();
  const later = await call("invite",c3.id,null,1,{seat_number:1,email:"later@example.invalid"});
  await sql("INSERT INTO profiles(id) VALUES($1)",[randomUUID()]); // unrelated account cannot claim
  const laterUser = randomUUID();
  await sql("INSERT INTO profiles(id) VALUES($1)",[laterUser]);
  await sql("INSERT INTO auth.users VALUES($1,'later@example.invalid',NULL)",[laterUser]);
  check((await invitations(laterUser)).length===0,"Unverified email cannot list");
  await rejected(()=>call("accept",null,later.invitation_id,1,{},laterUser),"42501");
  await sql("UPDATE auth.users SET email_confirmed_at=now() WHERE id=$1",[laterUser]);
  check((await invitations(laterUser)).length===1,"Verified new signup sees own invitation");
  await sql("UPDATE corporate_invitations SET expires_at=now()-interval '1 minute' WHERE id=$1",[later.invitation_id]);
  await rejected(()=>call("accept",null,later.invitation_id,1,{},laterUser),"40001");
  check((await invitations(laterUser)).length===0,"Expired invitations hidden from recipient");
  // Outbox failure must roll back seat, revision, audit and invitation together.
  const before = (await sql("SELECT current_version FROM corporate_contracts WHERE id=$1",[c3.id]))[0].current_version;
  await db.query(`CREATE OR REPLACE FUNCTION enqueue_artifact(p_type text,p_payload jsonb,p_idempotency_key text,
    p_priority integer DEFAULT 0,p_max_attempts integer DEFAULT 5,p_available_at timestamptz DEFAULT now())
    RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fixture outage'; END $$;`);
  await rejected(()=>call("invite",c3.id,null,before,{seat_number:2,email:"outage@example.invalid"}),"P0001");
  check((await sql("SELECT current_version FROM corporate_contracts WHERE id=$1",[c3.id]))[0].current_version===before,"Outbox failure rolls back revision");
  check((await sql("SELECT count(*) n FROM corporate_invitations WHERE email='outage@example.invalid'"))[0].n==="0","Outbox failure rolls back invitation");
  // Real overlapping calls: single seat must not be allocated twice.
  await db.query(`CREATE OR REPLACE FUNCTION enqueue_artifact(p_type text,p_payload jsonb,p_idempotency_key text,
    p_priority integer DEFAULT 0,p_max_attempts integer DEFAULT 5,p_available_at timestamptz DEFAULT now())
    RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN
    INSERT INTO fixture_jobs VALUES(p_type,p_payload,p_idempotency_key) ON CONFLICT DO NOTHING; RETURN '{}'::jsonb; END $$;`);
  const concurrent = new Client(opts); await concurrent.connect();
  try {
    const attempts = await Promise.allSettled([
      call("invite",c3.id,null,before,{seat_number:2,email:"race1@example.invalid"}),
      call("invite",c3.id,null,before,{seat_number:2,email:"race2@example.invalid"},admin,randomUUID(),concurrent),
    ]);
    check(attempts.filter(a=>a.status==="fulfilled").length===1,"Concurrent invites allocate once");
    check(attempts.filter(a=>a.status==="rejected" && a.reason.code==="40001").length===1,"Losing writer receives version conflict");
  } finally { await concurrent.end(); }
  for (const role of ["anon","authenticated","service_role"]) {
    const acl = (await sql(`SELECT has_table_privilege($1,'corporate_invitations','INSERT') w,
      has_table_privilege($1,'corporate_invitations','SELECT') r,
      has_function_privilege($1,'manage_corporate_invitation(uuid,uuid,text,uuid,uuid,integer,jsonb)','EXECUTE') x`,[role]))[0];
    check(!acl.w && acl.r===(role==="service_role") && acl.x===(role==="service_role"),`${role} isolated permissions`);
  }
  check((await sql("SELECT count(*) n FROM corporate_contracts WHERE state<>'draft'"))[0].n==="0","No contract activated");
  console.log(JSON.stringify({ passed:true,assertions,isolatedPostgres:true,realAccounts:false,messagesSent:0 }));
  if (process.argv.includes("--activation") || process.argv.includes("--beneficiaries") || process.argv.includes("--commercial") || process.argv.includes("--lifecycle")) await corporateActivationSqlFixtures(db, Client, opts);
  if (process.argv.includes("--beneficiaries") || process.argv.includes("--commercial") || process.argv.includes("--lifecycle")) await corporateBeneficiarySqlFixtures(db, Client, opts);
  if (process.argv.includes("--commercial") || process.argv.includes("--lifecycle")) await corporateCommercialSqlFixtures(db, Client, opts);
  if (process.argv.includes("--lifecycle")) await corporateLifecycleSqlFixtures(db, Client, opts);
} finally {
  await db.end().catch(()=>{});
  if(started) execFileSync("pg_ctl",["-D",join(dir,"data"),"-m","immediate","stop"],{stdio:"ignore"});
  await rm(dir,{recursive:true,force:true});
}
