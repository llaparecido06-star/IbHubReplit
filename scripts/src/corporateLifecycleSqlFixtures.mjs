import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";

/** Only the throwaway Unix-socket database; no application config or credentials. */
export async function corporateLifecycleSqlFixtures(db,Client,opts){
 let assertions=0;
 const sql=async(q,p=[])=>(await db.query(q,p)).rows;
 const check=(ok,message)=>{assert.ok(ok,message);assertions++;};
 const reject=async(fn,code)=>{try{await fn();assert.fail("Expected rejection");}catch(e){check(e.code===code,`${code}: ${e.message}`);}};
 const financial=async()=>(await sql(`SELECT
   pg_get_functiondef('commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) personal,
   pg_get_functiondef('commit_market_ai_corporate_v1(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) corporate`))[0];
 const before=await financial();
 await db.query(await readFile("supabase/migrations/v208_corporate_lifecycle.sql","utf8"));
 check(JSON.stringify(before)===JSON.stringify(await financial()),"Both financial validators unchanged");
 for(const {src} of await sql(`SELECT pg_get_functiondef(p.oid) src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname IN ('manage_corporate_lifecycle','apply_corporate_lifecycle_due')`))
   await db.query(src.replaceAll("clock_timestamp()","public.fixture_commercial_now()"));
 const time=async(at)=>sql("UPDATE fixture_commercial_clock SET at=$1",[at]);
 await time("2026-10-15T12:00:00Z");
 const admin=(await sql("SELECT id FROM profiles WHERE is_admin LIMIT 1"))[0].id;
 const setup=async()=>{
   const users=[randomUUID(),randomUUID()];
   for(const id of users){
     await sql("INSERT INTO profiles(id) VALUES($1)",[id]);
     await sql("INSERT INTO auth.users VALUES($1,$2,now())",[id,`${id}@example.invalid`]);
   }
   const terms={company_name:"Lifecycle Fixture",financial_contact_name:"Finance",
     financial_contact_email:"finance@example.invalid",plan_id:"executivo",seat_count:2,
     unit_price_cents:10000,discount_bps:0,billing_interval:"year",
     starts_at:"2026-10-01T00:00:00Z",ends_at:"2027-10-01T00:00:00Z",commercial_terms:"Synthetic only"};
   const made=(await sql("SELECT manage_corporate_draft($1,$2,'create',null,null,$3) d",[admin,randomUUID(),terms]))[0].d;
   await sql("UPDATE corporate_seats SET assigned_user_id=CASE seat_number WHEN 1 THEN $2::uuid ELSE $3::uuid END WHERE contract_id=$1",[made.id,...users]);
   await sql("SELECT activate_corporate_contract($1,$2,$3,1)",[admin,randomUUID(),made.id]);
   await sql("UPDATE corporate_wallets SET remaining=CASE WHEN credit_kind='ai' THEN 6 ELSE 2 END WHERE contract_id=$1",[made.id]);
   return {id:made.id,users,terms};
 };
 const {id,users,terms}=await setup();
 const version=async(cid=id)=>(await sql("SELECT current_version v FROM corporate_contracts WHERE id=$1",[cid]))[0].v;
 const state=async(cid=id)=>(await sql("SELECT state FROM corporate_contracts WHERE id=$1",[cid]))[0].state;
 const wallets=async(cid=id)=>sql("SELECT id,quota,remaining,cycle_start,expires_at FROM corporate_wallets WHERE contract_id=$1 ORDER BY id",[cid]);
 const call=async(action,payload,key=null,cid=id,actor=admin,client=db)=>
   (await client.query("SELECT manage_corporate_lifecycle($1,$2,$3,$4,$5) d",[actor,key,cid,action,payload])).rows[0].d;
 const preview=async(action,date=null,cid=id)=>call("preview",{expected_version:await version(cid),action,effective_at:date},null,cid);
 const confirm=async(p,key=randomUUID(),cid=id)=>call("confirm",{input:p.input,preview_hash:p.preview_hash},key,cid);
 const personal=JSON.stringify(await sql("SELECT to_jsonb(p) d FROM profiles p WHERE id=ANY($1) ORDER BY id",[users]));
 const saved=JSON.stringify(await wallets());
 const pause=await preview("suspend");
 check(pause.credit_effect==="preserve"&&pause.beneficiaries===2,"Suspension preview preserves balances");
 check(saved===JSON.stringify(await wallets())&&await state()==="active"&&await version()===2,"Preview cannot mutate");
 const pauseKey=randomUUID(),paused=await confirm(pause,pauseKey);
 check(paused.state==="suspended"&&saved===JSON.stringify(await wallets()),"Suspension changes state only");
 check((await confirm(pause,pauseKey)).replayed,"Suspend replay is exact");
 await reject(()=>call("confirm",{input:{...pause.input,action:"end"},preview_hash:pause.preview_hash},pauseKey),"23505");
 await reject(()=>sql("SELECT consume_corporate_credit($1,$2,'ai')",[users[0],id]),"42501");
 await reject(async()=>call("preview",{expected_version:await version(),action:"resume",effective_at:null},null,id,users[0]),"42501");
 await time("2026-10-20T12:00:00Z");
 const resume=await preview("resume");
 check(resume.credit_effect==="preserve","Same monthly cycle preserves remaining");
 const rk=randomUUID();await confirm(resume,rk);
 check((await wallets()).every(w=>w.remaining===(w.quota===100?6:2)),"Resume does not duplicate quotas");
 await sql("SELECT consume_corporate_credit($1,$2,'ai')",[users[0],id]);
 const spent=JSON.stringify(await wallets());
 await confirm(resume,rk);
 check(spent===JSON.stringify(await wallets()),"Resume retry after spending cannot refill");
 await confirm(await preview("suspend"));
 await time("2027-01-15T12:00:00Z");
 const later=await preview("resume");
 check(later.credit_effect==="current_cycle"&&new Date(later.cycle_start).toISOString()==="2027-01-01T00:00:00.000Z","Skipped cycles do not accumulate, annual invoice keeps monthly anchor");
 const lk=randomUUID();await confirm(later,lk);
 check((await wallets()).every(w=>w.remaining===w.quota),"New-cycle resume issues only one full current quota");
 await sql("SELECT consume_corporate_credit($1,$2,'ai')",[users[0],id]);
 const afterSpend=JSON.stringify(await wallets());await confirm(later,lk);
 check(afterSpend===JSON.stringify(await wallets()),"Full quota granted only once");
 const scheduled=await confirm(await preview("end","2027-02-01T00:00:00Z"));
 check(scheduled.status==="pending"&&await state()==="active","Future end does not revoke early");
 await sql("SELECT apply_corporate_lifecycle_due($1)",[id]);
 check(await state()==="active","Early worker is harmless");
 const ck=randomUUID(),cancelBody={expected_version:await version(),change_id:scheduled.change_id};
 const cancel=await call("cancel",cancelBody,ck);
 check(cancel.status==="cancelled"&&(await call("cancel",cancelBody,ck)).replayed,"Future end can be cancelled idempotently");
 await sql("SELECT apply_corporate_lifecycle_due($1)",[id]);check(await state()==="active","Cancelled scheduled job does nothing");
 const commerceInput={expected_version:await version(),terms:{...terms,unit_price_cents:9000},effective_at:"2027-02-10T00:00:00Z",remove_seats:[]};
 const cp=(await sql("SELECT manage_corporate_commercial($1,null,$2,'preview',$3) d",[admin,id,commerceInput]))[0].d;
 await sql("SELECT manage_corporate_commercial($1,$2,$3,'confirm',$4)",[admin,randomUUID(),id,{input:cp.input,preview_hash:cp.preview_hash}]);
 await reject(()=>preview("suspend"),"40001");
 const ep=await preview("end","2027-02-01T00:00:00Z");
 check(ep.commercial_cancellations===1,"Preview discloses cancellation of remaining commercial phases");
 const endScheduled=await confirm(ep);
 await reject(async()=>sql("SELECT manage_corporate_commercial($1,null,$2,'preview',$3)",[admin,id,{...commerceInput,expected_version:await version()}]),"40001");
 await time("2027-02-12T12:00:00Z");
 // Delayed commercial job must process approved termination first.
 await sql("SELECT apply_corporate_commercial_due($1)",[id]);
 check(await state()==="ended"&&(await wallets()).every(w=>w.remaining===0),"Delayed jobs cannot refill a terminated contract");
 check((await sql("SELECT count(*) n FROM corporate_seats WHERE contract_id=$1 AND assigned_user_id IS NOT NULL",[id]))[0].n==="0","End frees user links without deleting license history");
 check((await sql("SELECT status FROM corporate_commercial_changes WHERE contract_id=$1",[id]))[0].status==="cancelled","End cancels future commercial phases");
 const movements=(await sql("SELECT count(*) n FROM corporate_credit_movements WHERE contract_id=$1 AND reason='contract_ended'",[id]))[0].n;
 await sql("SELECT apply_corporate_lifecycle_due($1)",[id]);await sql("SELECT apply_corporate_commercial_due($1)",[id]);
 check((await sql("SELECT count(*) n FROM corporate_credit_movements WHERE contract_id=$1 AND reason='contract_ended'",[id]))[0].n===movements,"Duplicate workers do not duplicate ledger");
 check((await sql("SELECT count(*) n FROM corporate_benefit_notices WHERE contract_id=$1 AND event='ended'",[id]))[0].n==="2","Each beneficiary has one durable end notice");
 await reject(()=>preview("resume"),"22023");
 await reject(async()=>call("cancel",{expected_version:await version(),change_id:endScheduled.change_id},randomUUID()),"40001");
 check(personal===JSON.stringify(await sql("SELECT to_jsonb(p) d FROM profiles p WHERE id=ANY($1) ORDER BY id",[users])),"Individual profiles remain untouched");
 await time("2026-10-15T12:00:00Z");
 const fresh=await setup();
 const bad=await preview("suspend",null,fresh.id);
 await reject(()=>confirm({...bad,preview_hash:"0".repeat(64)},randomUUID(),fresh.id),"40001");
 const queueSrc=(await sql("SELECT pg_get_functiondef('enqueue_artifact(text,jsonb,text,integer,integer,timestamptz)'::regprocedure) d"))[0].d;
 await sql(`CREATE OR REPLACE FUNCTION enqueue_artifact(p_type text,p_payload jsonb,p_idempotency_key text,
  p_priority integer DEFAULT 0,p_max_attempts integer DEFAULT 5,p_available_at timestamptz DEFAULT now())
  RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fixture outage'; END $$;`);
 await reject(()=>confirm(bad,randomUUID(),fresh.id),"P0001");
 check(await state(fresh.id)==="active"&&await version(fresh.id)===2,"Notification outbox failure rolls back suspension");
 await sql(queueSrc);
 const peer=new Client(opts);await peer.connect();
 try{
   const pp=await preview("suspend",null,fresh.id),body={input:pp.input,preview_hash:pp.preview_hash};
   const results=await Promise.allSettled([call("confirm",body,randomUUID(),fresh.id),call("confirm",body,randomUUID(),fresh.id,admin,peer)]);
   check(results.filter(x=>x.status==="fulfilled").length===1&&results.some(x=>x.status==="rejected"&&x.reason.code==="40001"),"Concurrent administrators cannot apply twice");
 }finally{await peer.end();}
 const closed=await setup();
 await sql("SELECT manage_corporate_invitation($1,$2,'replace',$3,null,2,$4)",
   [admin,randomUUID(),closed.id,{seat_number:1,email:"replacement@example.invalid"}]);
 await confirm(await preview("suspend",null,closed.id),randomUUID(),closed.id);
 const endPaused=await preview("end",null,closed.id);
 check(endPaused.from_state==="suspended"&&endPaused.credit_effect==="zero"&&endPaused.pending_invitations===1,
   "Paused contract can end immediately; preview includes pending replacement");
 await confirm(endPaused,randomUUID(),closed.id);
 check(await state(closed.id)==="ended"&&(await wallets(closed.id)).every(w=>w.remaining===0),
   "Immediate end of suspended contract zeros both corporate pools");
 check((await sql("SELECT count(*) n FROM corporate_invitations WHERE contract_id=$1 AND state='pending'",[closed.id]))[0].n==="0",
   "Pending replacements are cancelled at end, not silently transferred");
 const expired=await setup();
 await confirm(await preview("suspend",null,expired.id),randomUUID(),expired.id);
 await time("2027-10-02T12:00:00Z");
 await reject(()=>preview("resume",null,expired.id),"22023");
 await confirm(await preview("end",null,expired.id),randomUUID(),expired.id);
 check(await state(expired.id)==="ended","Expired paused contract can still be explicitly archived");
 for(const role of ["anon","authenticated","service_role"]){
   const a=(await sql("SELECT has_table_privilege($1,'corporate_terminations','SELECT') r,has_table_privilege($1,'corporate_terminations','INSERT') w,has_function_privilege($1,'manage_corporate_lifecycle(uuid,uuid,uuid,text,jsonb)','EXECUTE') x",[role]))[0];
   check(!a.w&&a.r===(role==="service_role")&&a.x===(role==="service_role"),`${role} isolation`);
 }
 console.log(JSON.stringify({lifecycle:true,passed:true,assertions,isolatedPostgres:true,realAccounts:false,charges:0,messagesSent:0}));
}
