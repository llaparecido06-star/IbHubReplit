import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";

/** Unix-socket throwaway PostgreSQL only; never imports app config/credentials. */
export async function corporateCommercialSqlFixtures(db,Client,opts) {
  let checks=0;
  const sql=async(q,p=[]) => (await db.query(q,p)).rows;
  const check=(v,m)=>{assert.ok(v,m);checks++;};
  const rejected=async(fn,code)=>{try{await fn();assert.fail("Expected rejection");}catch(e){check(e.code===code,`${code}: ${e.message}`);}};
  const legacy=(await sql("SELECT pg_get_functiondef('commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) d"))[0].d;
  await db.query(await readFile("supabase/migrations/v207_corporate_commercial_changes.sql","utf8"));
  check(legacy===(await sql("SELECT pg_get_functiondef('commit_market_ai_paid_turn_v7(uuid,uuid,uuid,text,text,jsonb,jsonb)'::regprocedure) d"))[0].d,"Personal financial SQL unchanged");
  // Deterministic passage of time, confined to this disposable cluster.
  await sql(`CREATE TABLE fixture_commercial_clock(at timestamptz);
    INSERT INTO fixture_commercial_clock VALUES('2026-10-15T12:00:00Z');
    CREATE FUNCTION public.fixture_commercial_now() RETURNS timestamptz
      LANGUAGE sql VOLATILE AS 'SELECT at FROM public.fixture_commercial_clock';`);
  // PostgreSQL builtin OIDs cannot be mocked by replacing their catalog entry.
  // Substitute only these function bodies INSIDE the disposable database.
  const timed=await sql(`SELECT pg_get_functiondef(p.oid) src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('manage_corporate_commercial','apply_corporate_commercial_due',
      'read_corporate_commercial_state','read_corporate_access_before_commercial','manage_corporate_draft',
      'activate_corporate_contract','consume_corporate_credit')`);
  for(const {src} of timed) await sql(src.replaceAll("clock_timestamp()","public.fixture_commercial_now()"));
  const time=async(at)=>sql("UPDATE fixture_commercial_clock SET at=$1",[at]);
  const admin=(await sql("SELECT id FROM profiles WHERE is_admin LIMIT 1"))[0].id;
  await sql("UPDATE plans SET ai_search_credits=100,reveal_credits=10 WHERE id='executivo'");
  await sql("UPDATE plans SET ai_search_credits=20,reveal_credits=3 WHERE id='basico'");
  const setup=async()=>{
    const users=[randomUUID(),randomUUID()];
    for(const id of users) {
      await sql("INSERT INTO profiles(id) VALUES($1)",[id]);
      await sql("INSERT INTO auth.users VALUES($1,$2,now())",[id,`${id}@example.invalid`]);
    }
    const terms={company_name:"Commercial Fixture",financial_contact_name:"Fixture",
      financial_contact_email:"finance@example.invalid",plan_id:"executivo",seat_count:2,
      unit_price_cents:10000,discount_bps:0,billing_interval:"year",
      starts_at:"2026-10-01T00:00:00Z",ends_at:"2027-10-01T00:00:00Z",commercial_terms:"No automatic charge"};
    const made=(await sql("SELECT manage_corporate_draft($1,$2,'create',null,null,$3) d",[admin,randomUUID(),terms]))[0].d;
    await sql("UPDATE corporate_seats SET assigned_user_id=CASE seat_number WHEN 1 THEN $2::uuid ELSE $3::uuid END WHERE contract_id=$1",[made.id,...users]);
    await sql("SELECT activate_corporate_contract($1,$2,$3,1)",[admin,randomUUID(),made.id]);
    return {cid:made.id,users,terms};
  };
  const {cid,users,terms}=await setup();
  const version=async(id=cid)=>(await sql("SELECT current_version v FROM corporate_contracts WHERE id=$1",[id]))[0].v;
  const call=async(action,payload,key=null,id=cid,actor=admin,client=db)=>
    (await client.query("SELECT manage_corporate_commercial($1,$2,$3,$4,$5) d",[actor,key,id,action,payload])).rows[0].d;
  const input=async(t,remove=[],date=null,id=cid)=>({expected_version:await version(id),terms:t,effective_at:date,remove_seats:remove});
  const preview=async(t,remove=[],date=null,id=cid)=>call("preview",await input(t,remove,date,id),null,id);
  const confirm=async(p,key=randomUUID(),id=cid)=>call("confirm",{input:p.input,preview_hash:p.preview_hash},key,id);
  const due=async(id=cid)=>sql("SELECT apply_corporate_commercial_due($1)",[id]);
  const wallets=async(id=cid)=>(await sql("SELECT seat_number,credit_kind,quota,remaining,retired_at FROM corporate_wallets WHERE contract_id=$1 ORDER BY seat_number,credit_kind",[id]));
  await sql("UPDATE corporate_wallets SET remaining=CASE WHEN credit_kind='ai' THEN CASE seat_number WHEN 1 THEN 6 ELSE 4 END ELSE CASE seat_number WHEN 1 THEN 2 ELSE 3 END END WHERE contract_id=$1",[cid]);
  const before=await wallets();
  const expanded={...terms,seat_count:3,discount_bps:500,financial_contact_name:"New Finance"};
  const p=await preview(expanded);
  check(p.added_seats===1&&p.new_total_cents===28500,"Server quotes negotiated total and increase");
  check(JSON.stringify(before)===JSON.stringify(await wallets())&&await version()===2,"Preview cannot mint or mutate");
  const key=randomUUID(),done=await confirm(p,key);
  check(done.status==="applied"&&await version()===4,"Immediate approval and execution are separately audited");
  const current=await wallets();
  check(current.find(w=>w.seat_number===3&&w.credit_kind==="ai").remaining===100
    &&current.find(w=>w.seat_number===3&&w.credit_kind==="reveal").remaining===10,"Midcycle new license gets FULL both quotas even with annual billing");
  check(current.filter(w=>w.seat_number<3).every((w,i)=>w.remaining===before[i].remaining),"Price/contact/count change does not refill existing licenses");
  check((await confirm(p,key)).replayed&&JSON.stringify(current)===JSON.stringify(await wallets()),"Exact confirmation replay cannot mint twice");
  await rejected(()=>call("confirm",{input:{...p.input,terms:{...expanded,seat_count:4}},preview_hash:p.preview_hash},key),"23505");
  await rejected(async()=>confirm({...await preview({...expanded,unit_price_cents:9000}),preview_hash:"0".repeat(64)}),"40001");
  await rejected(()=>preview({...expanded,starts_at:"2026-10-02T00:00:00Z"}),"22023");
  await rejected(()=>preview({...expanded,seat_count:2},[]),"22023");
  await rejected(()=>preview({...expanded,seat_count:2},[1,1]),"22023");
  await rejected(()=>preview({...expanded,seat_count:2},[99]),"22023");
  await rejected(async()=>call("preview",await input({...expanded,unit_price_cents:8000}),null,cid,users[0]),"42501");
  const change=await preview({...expanded,plan_id:"basico",unit_price_cents:9500});
  check(new Date(change.plan_effective_at).toISOString()==="2026-11-01T00:00:00.000Z","Plan waits for monthly cycle, not annual invoice");
  const pending=await confirm(change);
  check(pending.status==="pending"&&(await sql("SELECT plan_snapshot->>'id' id FROM corporate_contract_revisions WHERE contract_id=$1 AND version=$2",[cid,await version()]))[0].id==="executivo","Current plan remains until next cycle");
  await rejected(()=>preview({...expanded,unit_price_cents:8000}),"40001");
  const cancelKey=randomUUID();
  const cancelled=await call("cancel",{expected_version:await version(),change_id:pending.change_id},cancelKey);
  check(cancelled.status==="cancelled"&&(await sql("SELECT terms->>'unit_price_cents' p FROM corporate_contract_revisions WHERE contract_id=$1 AND version=$2",[cid,await version()]))[0].p==="9500","Cancellation preserves already-applied commercial phase");
  check((await call("cancel",{expected_version:cancelled.version-1,change_id:pending.change_id},cancelKey)).replayed,"Cancellation safely replays");
  const revised={...expanded,unit_price_cents:9500,seat_count:2};
  const reduction=await preview(revised,[1],"2026-10-20T00:00:00Z");
  const scheduled=await confirm(reduction);
  check(scheduled.status==="pending"&&(await wallets())[0].remaining===6,"Future retirement does not revoke early");
  await sql("SELECT consume_corporate_credit($1,$2,'ai',null,null)",[users[0],cid]);
  await time("2026-10-20T00:00:00Z");
  await due();
  const reduced=await wallets();
  check(reduced.filter(w=>w.seat_number===1).every(w=>w.remaining===0&&w.quota===0&&w.retired_at),"Chosen license loses both balances completely");
  check(reduced.find(w=>w.seat_number===2&&w.credit_kind==="ai").remaining===4,"Retirement never redistributes to other holders");
  await rejected(()=>sql("SELECT read_corporate_access($1,$2)",[users[0],cid]),"42501");
  check((await sql("SELECT count(*) n FROM corporate_credit_movements WHERE contract_id=$1 AND reason='license_removed' AND delta=-5",[cid]))[0].n==="1","Retirement audits actual remaining after intervening consumption");
  const reincrease=await preview({...revised,seat_count:3});
  await confirm(reincrease);
  const restored=await wallets();
  check(restored.filter(w=>w.seat_number===1).every(w=>!w.retired_at&&w.remaining===w.quota),"Re-expansion safely reuses vacant retired license with full quota");
  const plan=await preview({...revised,seat_count:3,plan_id:"basico"});
  await confirm(plan);
  await due();
  check((await wallets()).find(w=>w.seat_number===2&&w.credit_kind==="ai").remaining===4,"Early worker retry cannot apply plan before boundary");
  await time("2026-11-01T00:00:00Z");
  await sql("SELECT read_corporate_access($1,$2)",[users[1],cid]);
  check((await wallets()).every(w=>w.remaining===(w.credit_kind==="ai"?20:3)&&w.quota===w.remaining),"Authorization applies due plan BEFORE renewing or consuming");
  await sql("SELECT consume_corporate_credit($1,$2,'ai',null,null)",[users[1],cid]);
  await due();await due();
  check((await wallets()).find(w=>w.seat_number===2&&w.credit_kind==="ai").remaining===19,"Delayed/repeated worker cannot refill new plan twice");
  await time("2026-12-01T00:00:00Z");
  await sql("SELECT read_corporate_access($1,$2)",[users[1],cid]);
  check((await wallets()).find(w=>w.seat_number===2&&w.credit_kind==="ai").remaining===20,"Following monthly renewal uses NEW plan quota");
  // Opposite phase order: plan first, then seats/price, even if both jobs arrive late.
  await time("2026-10-15T12:00:00Z");
  const second=await setup();
  const delayed=await preview({...second.terms,plan_id:"basico",seat_count:3},[],"2026-11-10T00:00:00Z",second.cid);
  await confirm(delayed,randomUUID(),second.cid);
  await time("2026-11-15T00:00:00Z");
  await due(second.cid);
  check((await wallets(second.cid)).every(w=>w.quota===(w.credit_kind==="ai"?20:3)&&w.remaining===w.quota),"Late jobs execute chronologically; new licenses get CURRENT plan not stale snapshot");
  const secondRev=(await sql("SELECT plan_snapshot->>'id' id FROM corporate_contract_revisions WHERE contract_id=$1 ORDER BY version DESC LIMIT 1",[second.cid]))[0];
  check(secondRev.id==="basico","Late commercial terms cannot revert the new plan");
  // Transaction failure rolls back approval, ledger and all balances.
  const failPreview=await preview({...revised,seat_count:4,plan_id:"basico"},[],null,cid);
  const snapshot=JSON.stringify(await wallets());
  await sql(`CREATE FUNCTION fixture_commercial_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.type='corporateCommercialApply' THEN RAISE EXCEPTION 'fixture'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fixture_commercial_failure BEFORE INSERT ON fixture_jobs FOR EACH ROW EXECUTE FUNCTION fixture_commercial_failure();`);
  await rejected(()=>confirm(failPreview),"P0001");
  check(snapshot===JSON.stringify(await wallets()),"Queue failure cannot leave minted credits or partial retirement");
  await sql("DROP TRIGGER fixture_commercial_failure ON fixture_jobs");
  // Two reviewed proposals race for the same version; exactly one can execute.
  const pa=await preview({...revised,seat_count:3,plan_id:"basico",unit_price_cents:10000});
  const pb=await preview({...revised,seat_count:3,plan_id:"basico",unit_price_cents:11000});
  const other=new Client(opts);await other.connect();
  try{
    const raced=await Promise.allSettled([confirm(pa),call("confirm",{input:pb.input,preview_hash:pb.preview_hash},randomUUID(),cid,admin,other)]);
    check(raced.filter(v=>v.status==="fulfilled").length===1&&raced.filter(v=>v.status==="rejected"&&v.reason.code==="40001").length===1,"Concurrent approvals serialize at exact contract version");
  }finally{await other.end();}
  for(const role of ["anon","authenticated","service_role"]){
    const acl=(await sql(`SELECT has_table_privilege($1,'corporate_commercial_changes','INSERT') w,
      has_function_privilege($1,'record_corporate_commercial_revision(uuid,uuid,uuid,text,uuid,jsonb,jsonb)','EXECUTE') helper,
      has_function_privilege($1,'manage_corporate_commercial(uuid,uuid,uuid,text,jsonb)','EXECUTE') command`,[role]))[0];
    check(!acl.w&&!acl.helper&&acl.command===(role==="service_role"),`${role} cannot bypass protected commands`);
  }
  check((await sql("SELECT count(*) n FROM profiles WHERE id=ANY($1::uuid[]) AND plan<>'gratuito'",[users]))[0].n==="0","Personal profiles unchanged");
  console.log(`Corporate commercial SQL: ${checks} assertions passed; isolated database, no real charges, accounts, messages or credits.`);
}
