import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";

/** Called only from the isolated invitation fixture cluster. No application env. */
export async function corporateActivationSqlFixtures(db, Client, opts) {
  let assertions=0;
  const check=(value,message)=>{assert.ok(value,message);assertions++;};
  const sql=async(q,p=[]) => (await db.query(q,p)).rows;
  const fails=async(fn,code)=>{try{await fn();assert.fail("Expected rejection");}catch(e){check(e.code===code,`Expected ${code}, got ${e.code}: ${e.message}`);}};
  await db.query(`
    CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'service_role'::text $$;
    CREATE TABLE market_ai_sessions(id uuid PRIMARY KEY,user_id uuid,filtros jsonb DEFAULT '{}',updated_at timestamptz,title text);
    CREATE TABLE market_ai_paid_turns(turn_id uuid PRIMARY KEY,user_id uuid,session_id uuid,plan_hash text,
      execution_plan jsonb,receipt jsonb,answer_content text);
    CREATE TABLE market_ai_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid,role text,content text);
    CREATE TABLE ai_credit_usage_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,credit_type text,
      credits_used integer,session_id uuid,paid_turn_id uuid,created_at timestamptz DEFAULT now(),wallet_owner_id uuid,company_id uuid);
    CREATE TABLE ai_search_credits(user_id uuid PRIMARY KEY,credits_remaining integer,credits_total integer,
      one_time_credits integer,one_time_credits_expires_at timestamptz,updated_at timestamptz);
    CREATE TABLE ai_ia_credits(LIKE ai_search_credits INCLUDING ALL);
    CREATE FUNCTION sync_paid_plan_ai_credits(uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Personal credits must not be touched'; END $$;
    CREATE FUNCTION resolve_company_ai_wallet(uuid,uuid) RETURNS uuid LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Legacy company wallet must not be touched'; END $$;
  `);
  const legacy=await readFile("supabase/migrations/v187_company_ai_wallet.sql","utf8");
  const core=legacy.match(/CREATE OR REPLACE FUNCTION public\.commit_market_ai_paid_turn_v5\([\s\S]*?END; \$\$;/)?.[0];
  assert.ok(core,"Real validator fixture source required");
  await db.query(core.replace("FUNCTION public.commit_market_ai_paid_turn_v5(","FUNCTION public.commit_market_ai_paid_turn_v5_unlocked("));
  await db.query(await readFile("supabase/migrations/v189_market_ai_paid_message_identity.sql","utf8"));
  await db.query(await readFile("supabase/migrations/v195_market_ai_data_delivery_billing.sql","utf8"));
  const original=(await sql(`SELECT pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) d`))[0].d;
  await db.query(await readFile("supabase/migrations/v205_corporate_activation.sql","utf8"));
  check(original===(await sql(`SELECT pg_get_functiondef('public.commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) d`))[0].d,"Legacy financial function unchanged");
  const admin=randomUUID(), user=randomUUID(), second=randomUUID(), outsider=randomUUID();
  await sql("INSERT INTO profiles(id,is_admin) VALUES($1,true),($2,false),($3,false),($4,false)",[admin,user,second,outsider]);
  await sql("INSERT INTO auth.users VALUES($1,'corp-first@example.invalid',now()),($2,'corp-second@example.invalid',now())",[user,second]);
  await sql("UPDATE plans SET ai_search_credits=11,reveal_credits=4,features=ARRAY['mercado:idealbi','mercado:apresentacoes'] WHERE id='executivo'");
  await sql("INSERT INTO ai_search_credits VALUES($1,7,4,3,now()+interval '1 year',now())",[user]);
  await sql("INSERT INTO ai_ia_credits SELECT * FROM ai_search_credits");
  const personal=JSON.stringify(await sql("SELECT * FROM ai_search_credits"));
  const start=new Date(Date.now()-7*86400000).toISOString(),end=new Date(Date.now()+150*86400000).toISOString();
  const terms={company_name:"Fixture Corporation",financial_contact_name:"Finance Fixture",
    financial_contact_email:"finance@example.invalid",plan_id:"executivo",seat_count:2,unit_price_cents:10000,
    discount_bps:0,billing_interval:"year",starts_at:start,ends_at:end,commercial_terms:"Fixtures only"};
  const mutation=async(action,cid,version,payload)=> (await sql(
    "SELECT manage_corporate_draft($1,$2,$3,$4,$5,$6) d",[admin,randomUUID(),action,cid,version,payload]))[0].d;
  const draft=await mutation("create",null,null,terms);
  const cid=draft.id;
  check((await sql("SELECT read_corporate_access($1) d",[user]))[0].d===null,"Draft does not grant membership");
  await fails(()=>sql("SELECT read_corporate_access($1,$2)",[user,cid]),"42501");
  await mutation("assign",cid,1,{seat_number:1,user_id:user});
  const key=randomUUID();
  await fails(()=>sql("SELECT activate_corporate_contract($1,$2,$3,2)",[outsider,key,cid]),"42501");
  await fails(()=>sql("SELECT activate_corporate_contract($1,$2,$3,1)",[admin,key,cid]),"40001");
  const activate=async(actor=admin,k=key,id=cid,version=2)=>(await sql(
    "SELECT activate_corporate_contract($1,$2,$3,$4) d",[actor,k,id,version]))[0].d;
  const active=await activate();
  check(active.state==="active" && active.version===3 && !active.replayed,"Explicit activation");
  check((await activate()).replayed,"Activation exact replay");
  check((await sql("SELECT count(*)::int n FROM access_foundation_events WHERE action='corporate_activate'"))[0].n===1,"Activation audited once");
  await fails(()=>activate(admin,key,cid,3),"23505");
  await fails(()=>activate(admin,randomUUID(),cid,3),"40001");
  await fails(()=>mutation("revise",cid,3,terms),"40001");
  const membership=async(actor=user,id=cid)=>(await sql("SELECT read_corporate_access($1,$2) d",[actor,id]))[0].d;
  let m=await membership();
  check(m.ai.credits_remaining===11 && m.reveal.credits_remaining===4,"Plan quotas minted separately");
  check(!("financial_contact_email" in m) && m.features.includes("mercado:apresentacoes"),"Only own rights, no commercial PII");
  check((await sql("SELECT remaining FROM corporate_wallets WHERE contract_id=$1 AND seat_number=2 AND credit_kind='ai'",[cid]))[0].remaining===11,"Vacant quota reserved");
  await fails(()=>membership(outsider),"42501");
  const invite=(await sql("SELECT manage_corporate_invitation($1,$2,'invite',$3,NULL,3,$4) d",
    [admin,randomUUID(),cid,{seat_number:2,email:"corp-second@example.invalid"}]))[0].d;
  check(invite.state==="active","Active contract invitation");
  const incoming=(await sql("SELECT read_my_corporate_invitations($1) d",[second]))[0].d;
  check(incoming[0].contract_state==="active","Recipient sees active invitation");
  const accepted=(await sql("SELECT manage_corporate_invitation($1,$2,'accept',NULL,$3,1,'{}') d",
    [second,randomUUID(),invite.invitation_id]))[0].d;
  check(accepted.state==="active" && (await membership(second)).ai.credits_remaining===11,"Late acceptance receives reserved credits");
  const consume=async(actor,kind="ai",record=null)=>(await sql(
    "SELECT consume_corporate_credit($1,$2,$3,$4,$5) d",[actor,cid,kind,record?"importador":null,record]))[0].d;
  check((await consume(user)).credits_remaining===10,"Corporate search debits only own seat");
  check((await membership(second)).ai.credits_remaining===11,"Another beneficiary unaffected");
  check((await consume(user,"reveal","fixture-record")).credits_remaining===3,"Corporate reveal debit");
  const reveal=await consume(user,"reveal","fixture-record");
  check(reveal.already_revealed && reveal.credits_remaining===3,"Repeat reveal idempotent");
  // Exercise the real immutable-plan + linked-message + delivered-data stack.
  const sid=randomUUID(),question="Fixture paid research",answer="Fixture source data";
  await sql("INSERT INTO market_ai_sessions(id,user_id) VALUES($1,$2)",[sid,user]);
  const canonical={version:1,table_name:"market_brasil_retail",question,execution:{required_blocks:["ranking"]}};
  const text=JSON.stringify(canonical),hash=s=>createHash("sha256").update(s).digest("hex");
  const plan={...canonical,canonical_payload:text,plan_hash:hash(text)};
  const receipt={turn_id:randomUUID(),pre_ok:false,post_ok:false,charged:true,plan_version:1,plan_hash:plan.plan_hash,
    table_name:canonical.table_name,question,answer_hash:hash(answer),billing_policy:"data_returned",billing_validated:true,
    evidence:{used_tools:true,tool_returned_data:true,executed_blocks:["ranking"]}};
  const paid=async(r=receipt,a=answer)=>(await sql("SELECT commit_market_ai_corporate_v1($1,$2,$3,$4,$5,$6,$7) d",
    [user,cid,sid,question,a,plan,r]))[0].d;
  const first=await paid();
  check(first.credits_remaining===9 && first.assistant_message_id && first.usage_log_id,"Atomic corporate AI commit links messages/debit");
  check((await paid()).replayed && (await membership()).ai.credits_remaining===9,"Paid turn replay does not debit twice");
  await fails(()=>paid({...receipt,turn_id:randomUUID(),billing_validated:false}),"P0001");
  await fails(()=>paid(receipt,"Different answer"),"P0001");
  check((await sql("SELECT count(*)::int n FROM market_ai_messages WHERE session_id=$1",[sid]))[0].n===2,"Exactly one paid message pair");
  check((await sql("SELECT corporate_wallet_id FROM ai_credit_usage_log WHERE paid_turn_id=$1",[receipt.turn_id]))[0].corporate_wallet_id===m.ai.id,"Corporate attribution retained");
  check((await sql("SELECT receipt->>'post_ok' p FROM market_ai_paid_turns WHERE turn_id=$1",[receipt.turn_id]))[0].p==="false","Wrong data delivered is billed, review preserved");
  await db.query(`CREATE FUNCTION fixture_fail_usage() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Fixture unavailable'; END $$;
    CREATE TRIGGER fixture_fail_usage BEFORE INSERT ON ai_credit_usage_log FOR EACH ROW EXECUTE FUNCTION fixture_fail_usage();`);
  await fails(()=>paid({...receipt,turn_id:randomUUID()}),"P0001");
  check((await membership()).ai.credits_remaining===9,"Failed commit rolls back debit");
  await db.query("DROP TRIGGER fixture_fail_usage ON ai_credit_usage_log");
  await sql("UPDATE corporate_wallets SET remaining=1 WHERE id=$1",[m.ai.id]);
  const other=new Client(opts);await other.connect();
  try {
    const result=await Promise.all([consume(user),other.query("SELECT consume_corporate_credit($1,$2,'ai') d",[user,cid]).then(r=>r.rows[0].d)]);
    check(result.filter(x=>x.ok).length===1,"Concurrent last-credit spend has one winner");
  } finally {await other.end();}
  await sql("UPDATE corporate_wallets SET cycle_start=cycle_start-interval '2 months',expires_at=expires_at-interval '2 months' WHERE contract_id=$1",[cid]);
  m=await membership();
  check(m.ai.credits_remaining===11 && (await membership()).ai.credits_remaining===11,"Monthly renewal once, no skipped-month accumulation");
  const anchor=(await sql("SELECT * FROM corporate_cycle_window('2026-01-31T15:00Z','2027-01-31T15:00Z','2026-03-31T16:00Z')"))[0];
  check(anchor.cycle_start.toISOString()==="2026-03-31T15:00:00.000Z","Monthly anchor does not drift after February");
  check(personal===JSON.stringify(await sql("SELECT * FROM ai_search_credits")),"Personal balance and extras untouched");
  check((await sql("SELECT credits_remaining FROM ai_ia_credits WHERE user_id=$1",[user]))[0].credits_remaining===7,"Personal IA mirror unchanged");
  await sql("UPDATE corporate_contract_revisions SET terms=jsonb_set(terms,'{ends_at}',to_jsonb((now()-interval '1 day')::text)) WHERE contract_id=$1",[cid]);
  check((await sql("SELECT read_corporate_access($1) d",[user]))[0].d===null,"Expiry removes corporate entitlement only");
  await fails(()=>consume(user),"42501");
  check((await sql("SELECT has_function_privilege('authenticated','public.commit_market_ai_corporate_core(uuid,uuid,uuid,text,text,jsonb,jsonb)','EXECUTE') p"))[0].p===false,"Financial core not client callable");
  console.log(`Corporate activation SQL: ${assertions} assertions passed; isolated fixtures, no real users/providers.`);
}
