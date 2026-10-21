import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

export async function corporateBeneficiarySqlFixtures(db,Client,opts) {
  let checks=0;
  const check=(v,m)=>{assert.ok(v,m);checks++;};
  const sql=async(q,p=[]) => (await db.query(q,p)).rows;
  const fails=async(fn,code)=>{try{await fn();assert.fail("Expected rejection");}catch(e){check(e.code===code,`Expected ${code}, got ${e.code}: ${e.message}`);}};
  const legacy=(await sql("SELECT pg_get_functiondef('commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) d"))[0].d;
  await db.query(await readFile("supabase/migrations/v206_corporate_beneficiary_changes.sql","utf8"));
  check(legacy===(await sql("SELECT pg_get_functiondef('commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) d"))[0].d,"Legacy financial validator unchanged");
  const admin=(await sql("SELECT id FROM profiles WHERE is_admin LIMIT 1"))[0].id;
  const people=Array.from({length:5},()=>randomUUID());
  for(let n=0;n<people.length;n++){
    await sql("INSERT INTO profiles(id) VALUES($1)",[people[n]]);
    await sql("INSERT INTO auth.users VALUES($1,$2,now())",[people[n],`beneficiary-${n}@example.invalid`]);
  }
  await sql("UPDATE plans SET ai_search_credits=100,reveal_credits=10 WHERE id='executivo'");
  const terms={company_name:"Beneficiary Fixture",financial_contact_name:"Fixture",
    financial_contact_email:"finance@example.invalid",plan_id:"executivo",seat_count:3,
    unit_price_cents:10000,discount_bps:0,billing_interval:"month",
    starts_at:new Date(Date.now()-86400000).toISOString(),ends_at:new Date(Date.now()+100*86400000).toISOString(),commercial_terms:"Fixture"};
  const draft=async(action,cid,v,payload)=>(await sql("SELECT manage_corporate_draft($1,$2,$3,$4,$5,$6) d",[admin,randomUUID(),action,cid,v,payload]))[0].d;
  let c=await draft("create",null,null,terms);
  for(let n=0;n<3;n++)c=await draft("assign",c.id,c.version,{seat_number:n+1,user_id:people[n]});
  c=(await sql("SELECT activate_corporate_contract($1,$2,$3,$4) d",[admin,randomUUID(),c.id,c.version]))[0].d;
  const cid=c.id;
  const version=async()=>(await sql("SELECT current_version v FROM corporate_contracts WHERE id=$1",[cid]))[0].v;
  const member=async(u)=>(await sql("SELECT read_corporate_access($1,$2) d",[u,cid]))[0].d;
  const balances=async(kind="ai")=>(await sql("SELECT remaining FROM corporate_wallets WHERE contract_id=$1 AND credit_kind=$2 ORDER BY seat_number",[cid,kind])).map(x=>x.remaining);
  const sum=async(kind="ai")=>(await balances(kind)).reduce((a,b)=>a+b,0);
  const invite=async(action,seat,email,key=randomUUID())=>(await sql("SELECT manage_corporate_invitation($1,$2,$3,$4,NULL,$5,$6) d",
    [admin,key,action,cid,await version(),{seat_number:seat,email}]))[0].d;
  const accept=async(i,person,key=randomUUID())=>(await sql("SELECT manage_corporate_invitation($1,$2,'accept',NULL,$3,1,'{}') d",[person,key,i.invitation_id]))[0].d;
  const remove=async(seat,key=randomUUID(),v=null,client=db,actor=admin)=>(await client.query(
    "SELECT remove_corporate_beneficiary($1,$2,$3,$4,$5) d",[actor,key,cid,v??await version(),seat])).rows[0].d;
  const personal=JSON.stringify(await sql("SELECT * FROM ai_search_credits ORDER BY user_id"));
  const consume=async(u,kind="ai",record=null)=>(await sql("SELECT consume_corporate_credit($1,$2,$3,$4,$5) d",[u,cid,kind,record?"label":null,record]))[0].d;
  await sql("UPDATE corporate_wallets SET remaining=CASE seat_number WHEN 1 THEN 7 WHEN 2 THEN 8 ELSE 9 END WHERE contract_id=$1 AND credit_kind='ai'",[cid]);
  await sql("UPDATE corporate_wallets SET remaining=CASE seat_number WHEN 1 THEN 3 WHEN 2 THEN 4 ELSE 5 END WHERE contract_id=$1 AND credit_kind='reveal'",[cid]);
  const pending=await invite("replace",1,"beneficiary-3@example.invalid");
  check((await member(people[0])).ai.credits_remaining===7,"Sending replacement leaves old access and balance");
  await fails(()=>member(people[3]),"42501");
  await fails(()=>accept(pending,people[4]),"42501");
  await consume(people[0],"reveal","previous-holder-record");
  await consume(people[0]);
  const before=await sum(),beforeReveal=await sum("reveal");
  const acceptedKey=randomUUID();
  await accept(pending,people[3],acceptedKey);
  check((await member(people[3])).ai.credits_remaining===6,"New recipient gets actual unspent balance at accept");
  check(await sum()===before && await sum("reveal")===beforeReveal,"Replacement conserves both wallets");
  await fails(()=>member(people[0]),"42501");
  check((await accept(pending,people[3],acceptedKey)).replayed,"Acceptance replay does not transfer twice");
  check(!(await consume(people[3],"reveal","previous-holder-record")).already_revealed,"Another recipient cannot inherit free reveals");
  check((await consume(people[3],"reveal","previous-holder-record")).already_revealed,"Own repeat reveal remains free");
  const pendingCancel=await invite("replace",2,"beneficiary-0@example.invalid");
  await sql("SELECT manage_corporate_invitation($1,$2,'cancel',$3,$4,$5,'{}')",[admin,randomUUID(),cid,pendingCancel.invitation_id,await version()]);
  check((await member(people[1])).ai.credits_remaining===8,"Cancelling replacement keeps current beneficiary");
  const pendingRemoved=await invite("replace",1,"beneficiary-4@example.invalid");
  const key=randomUUID(),v=await version(),countBefore=(await sql("SELECT count(*) n FROM fixture_jobs"))[0].n;
  await remove(1,key,v);
  check(JSON.stringify(await balances())===JSON.stringify([0,11,12]),"Removal adds departing balance to remaining beneficiaries");
  check((await remove(1,key,v)).replayed,"Removal exact replay succeeds");
  const countAfter=(await sql("SELECT count(*) n FROM fixture_jobs"))[0].n;
  await remove(1,key,v);
  check((await sql("SELECT count(*) n FROM fixture_jobs"))[0].n===countAfter && Number(countAfter)>Number(countBefore),"Replay never enqueues duplicate notices");
  await fails(()=>remove(2,key,v),"23505");
  await fails(()=>accept(pendingRemoved,people[4]),"40001");
  await fails(()=>member(people[3]),"42501");
  // Consuming after distribution is never recovered from history.
  await consume(people[1]); // [0,10,12]
  const join=await invite("invite",1,"beneficiary-0@example.invalid");
  const lateTotal=await sum();
  await accept(join,people[0]);
  check(JSON.stringify(await balances())===JSON.stringify([8,7,7]),"Late entry splits only currently available pool, remainder by seat");
  check(await sum()===lateTotal,"Late entry conserves total after intervening consumption");
  check((await sql("SELECT bool_and(x.s=0) ok FROM (SELECT request_id,credit_kind,sum(delta) s FROM corporate_credit_movements GROUP BY 1,2)x"))[0].ok,"Every movement set conserves each credit type");
  // Remove all beneficiaries. The last keeps its balance reserved in the slot.
  await remove(1);await remove(2);const lastBefore=await balances();
  await remove(3);
  check(JSON.stringify(await balances())===JSON.stringify(lastBefore),"Last removal reserves without destroying balances");
  const last=await invite("invite",3,"beneficiary-2@example.invalid");
  await accept(last,people[2]);
  check((await member(people[2])).ai.credits_remaining===22,"Last reserved balance available on re-entry");
  // Vacant license after a new monthly cycle uses reserved quota, not old redistribution.
  await sql("UPDATE corporate_wallets SET cycle_start=cycle_start-interval '1 month',expires_at=now()-interval '1 hour' WHERE contract_id=$1",[cid]);
  await member(people[2]);
  const renewed=await invite("invite",1,"beneficiary-0@example.invalid");
  await accept(renewed,people[0]);
  check(JSON.stringify(await balances())===JSON.stringify([100,100,100]),"Monthly renewal reserves vacant licenses and avoids old-cycle rebalance");
  // Concurrent removals compete on version; exactly one commits.
  const concurrent=new Client(opts);await concurrent.connect();
  try {
    const cv=await version();
    const results=await Promise.allSettled([remove(1,randomUUID(),cv),remove(3,randomUUID(),cv,concurrent)]);
    check(results.filter(x=>x.status==="fulfilled").length===1,"Concurrent same-version operations commit once");
    check(results.some(x=>x.status==="rejected"&&x.reason.code==="40001"),"Losing concurrent removal conflicts");
  }finally{await concurrent.end();}
  // Failure of outbox after balance changes rolls back ALL effects.
  const occupied=(await sql("SELECT seat_number FROM corporate_seats WHERE contract_id=$1 AND assigned_user_id IS NOT NULL LIMIT 1",[cid]))[0].seat_number;
  const beforeRollback=JSON.stringify(await sql("SELECT * FROM corporate_wallets WHERE contract_id=$1 ORDER BY id",[cid]));
  const oldVersion=await version();
  await sql(`CREATE FUNCTION fixture_notice_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fixture'; END $$;
    CREATE TRIGGER fixture_notice_fail BEFORE INSERT ON corporate_benefit_notices FOR EACH ROW EXECUTE FUNCTION fixture_notice_fail()`);
  await fails(()=>remove(occupied),"P0001");
  await sql("DROP TRIGGER fixture_notice_fail ON corporate_benefit_notices");
  check(await version()===oldVersion && JSON.stringify(await sql("SELECT * FROM corporate_wallets WHERE contract_id=$1 ORDER BY id",[cid]))===beforeRollback,"Outbox failure rolls back rights/version/balances");
  check(personal===JSON.stringify(await sql("SELECT * FROM ai_search_credits ORDER BY user_id")),"Personal balances and extras untouched");
  await fails(()=>remove(occupied,randomUUID(),null,db,people[4]),"42501");
  for(const role of ["anon","authenticated","service_role"]) {
    check(!(await sql("SELECT has_table_privilege($1,'corporate_credit_movements','INSERT') p",[role]))[0].p,`${role} cannot forge ledger`);
    check(!(await sql("SELECT has_function_privilege($1,'redistribute_corporate_credit(uuid,uuid,uuid,integer)','EXECUTE') p",[role]))[0].p,`${role} cannot redistribute directly`);
  }
  console.log(`Corporate beneficiary SQL: ${checks} assertions passed; isolated PostgreSQL, no real users/providers.`);
}
