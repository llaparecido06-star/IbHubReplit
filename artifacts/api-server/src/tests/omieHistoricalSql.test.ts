import { execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import { previewFixture, selection, ACTOR, OTHER, PREVIEW } from "./omieBatchFixtures.js";
import { buildBatchPlan, fingerprintPlan } from "../lib/omieBatchModel.js";
import { payoutFingerprint } from "../lib/omiePayoutModel.js";
import { readyPayout } from "./omiePayoutFixtures.js";

// A disposable local PostgreSQL instance with synthetic tables/actors ONLY.
// No env credentials, Supabase project or Omie/Stripe connection is used.
const run = promisify(execFile);
const dir = mkdtempSync(join(tmpdir(), "omie-finance-fixture-"));
const data = join(dir, "data"), log = join(dir, "postgres.log");
const args = ["-X", "-h", dir, "-p", "15439", "-U", "omie_fixture", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-A", "-t"];
const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
function sql(s: string) { return execFileSync("psql", [...args, "-c", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
const json = (s: string) => { const result = sql(s); return result ? JSON.parse(result) : null; };
function draft(paymentId = `ch_${randomUUID().replaceAll("-", "")}`, titleId: number | null = null) {
  const p = previewFixture(); p.rows[0]!.paymentId = paymentId;
  const s = { ...selection(), payment_id: paymentId };
  if (titleId) {
    p.rows[0]!.manualCandidates = [{ id: titleId, amountCents: 10000, status: "EMABERTO", date: null, reference: null }];
    Object.assign(s, { action: "link", omie_title_id: titleId, review_note: "Lançamento manual revisado com comprovante." });
  }
  const plan = buildBatchPlan(p, [s]);
  return json(`SELECT row_to_json(public.omie_finance_create('${ACTOR}','${randomUUID()}','${PREVIEW}',${q(JSON.stringify(plan))}::jsonb,'${fingerprintPlan(plan)}',now()+interval '20 minutes'))`);
}
const approve = (b: any, actor = ACTOR) => json(`SELECT row_to_json(public.omie_finance_approve('${actor}','${b.id}','${b.fingerprint}'))`);
const claim = (b: any, owner = "fixture-worker") => json(`SELECT row_to_json(public.omie_finance_claim('${b.id}',${q(owner)}))`);
const checkpoint = (b: any, owner: string, status = "processing", items = b.plan.items) =>
  json(`SELECT row_to_json(public.omie_finance_checkpoint('${b.id}',${q(owner)},${q(JSON.stringify(items))}::jsonb,'${status}',NULL))`);
let started = false;
beforeAll(() => {
  execFileSync("initdb", ["-D", data, "-A", "trust", "--username=omie_fixture", "--no-locale", "--encoding=UTF8", "--no-sync"], { stdio: "pipe" });
  execFileSync("pg_ctl", ["-D", data, "-l", log, "-o", `-F -k ${dir} -p 15439 -c listen_addresses=''`, "-w", "start"], { stdio: "pipe" });
  started = true;
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY,is_admin boolean);
    CREATE TABLE public.admin_user_roles(user_id uuid,role_id int);
    CREATE TABLE public.admin_role_permissions(role_id int,permission_key text);
    CREATE TABLE public.artifact_queue(id uuid DEFAULT gen_random_uuid(),type text,payload jsonb,
      idempotency_key text UNIQUE,max_attempts integer,priority integer);
    INSERT INTO public.profiles VALUES('${ACTOR}',true),('${OTHER}',false);`);
  execFileSync("psql", [...args, "-f", resolve("../../supabase/migrations/v216_omie_historical_finance.sql")], { stdio: "pipe" });
  execFileSync("psql", [...args, "-f", resolve("../../supabase/migrations/v217_omie_new_sales_automation.sql")], { stdio: "pipe" });
  execFileSync("psql", [...args, "-f", resolve("../../supabase/migrations/v218_omie_fiscal_preparation.sql")], { stdio: "pipe" });
  execFileSync("psql", [...args, "-f", resolve("../../supabase/migrations/v219_omie_payout_reconciliation.sql")], { stdio: "pipe" });
}, 60000);
afterAll(() => {
  if (started) execFileSync("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"], { stdio: "pipe" });
  rmSync(dir, { recursive: true, force: true });
});

const syntheticWebhook = { endpointId: "we_fixture", urlFingerprint: "a".repeat(64), host: "fixture.invalid" };
describe("Payout reconciliation SQL transactions, synthetic local database only",()=>{
  beforeEach(()=>sql("TRUNCATE omie_payout_links,omie_payout_cases"));
  function payoutDraft(s=readyPayout(),request=randomUUID()) {
    return json(`SELECT row_to_json(omie_payout_step('${ACTOR}','preview','${request}',p_snapshot:=${q(JSON.stringify(s))}::jsonb,p_fingerprint:='${payoutFingerprint(s)}'))`);
  }
  function reconcilePayout(b:any,actor=ACTOR) {
    return json(`SELECT row_to_json(omie_payout_step('${actor}','reconcile',p_id:='${b.id}',
      p_snapshot:=${q(JSON.stringify(b.snapshot))}::jsonb,p_fingerprint:='${b.fingerprint}',p_expected:='${b.fingerprint}',
      p_note:='Conferência nominal com extrato bancário fictício'))`);
  }
  it("guards tables and RPC from direct client writes",()=>{
    expect(sql("SELECT has_table_privilege('authenticated','omie_payout_cases','SELECT')")).toBe("f");
    expect(sql("SELECT has_table_privilege('service_role','omie_payout_cases','UPDATE')")).toBe("f");
    expect(sql("SELECT has_function_privilege('authenticated','omie_payout_step(uuid,text,uuid,uuid,jsonb,text,text,text,text)','EXECUTE')")).toBe("f");
    expect(sql("SELECT relrowsecurity FROM pg_class WHERE oid='omie_payout_links'::regclass")).toBe("t");
  });
  it("repeated previews and approval reserve the repasse exactly once without outbox/provider mutations",()=>{
    const request=randomUUID(),s=readyPayout(),b=payoutDraft(s,request);
    expect(payoutDraft(s,request).id).toBe(b.id);
    expect(reconcilePayout(b).status).toBe("reconciled");
    expect(reconcilePayout(b).status).toBe("reconciled");
    expect(sql("SELECT count(*) FROM omie_payout_links")).toBe("1");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE payload->>'payoutId'='po_fixture'`)).toBe("0");
  });
  it("concurrent approval is idempotent",async()=>{
    const b=payoutDraft();
    const command=`SELECT omie_payout_step('${ACTOR}','reconcile',p_id:='${b.id}',
      p_snapshot:=${q(JSON.stringify(b.snapshot))}::jsonb,p_fingerprint:='${b.fingerprint}',p_expected:='${b.fingerprint}',
      p_note:='Conferência nominal simultânea fictícia')`;
    await Promise.all([run("psql",[...args,"-c",command]),run("psql",[...args,"-c",command])]);
    expect(sql("SELECT count(*) FROM omie_payout_links")).toBe("1");
  });
  it("one bank transfer or statement cannot be consumed by two payouts",()=>{
    const a=payoutDraft();reconcilePayout(a);
    const s=readyPayout();s.payoutId="po_anotherFixture";const b=payoutDraft(s);
    expect(()=>reconcilePayout(b)).toThrow();
    expect(sql(`SELECT status FROM omie_payout_cases WHERE id='${b.id}'`)).toBe("draft");
    expect(sql("SELECT count(*) FROM omie_payout_links")).toBe("1");
  });
  it("unknown/returned results stay in review and retain original reservations",()=>{
    const b=payoutDraft();reconcilePayout(b);
    const s=readyPayout();s.payoutStatus="failed";s.reasons=["payout_returned"];
    const changed=payoutDraft(s);expect(changed.status).toBe("review");
    expect(()=>reconcilePayout(changed)).toThrow();expect(sql("SELECT count(*) FROM omie_payout_links")).toBe("1");
  });
  it("permission revocation, wrong reviewer, stale evidence and mismatched fingerprints block approval",()=>{
    const b=payoutDraft();expect(()=>reconcilePayout(b,OTHER)).toThrow();
    expect(()=>reconcilePayout({...b,fingerprint:"a".repeat(64)})).toThrow();
    sql(`UPDATE omie_payout_cases SET expires_at=now()-interval '1 second' WHERE id='${b.id}'`);
    expect(()=>reconcilePayout(b)).toThrow();
    sql(`UPDATE profiles SET is_admin=false WHERE id='${ACTOR}'`);
    try {expect(()=>reconcilePayout(b)).toThrow();}
    finally {sql(`UPDATE profiles SET is_admin=true WHERE id='${ACTOR}'`);}
    expect(sql("SELECT count(*) FROM omie_payout_links")).toBe("0");
  });
});
describe("Fiscal preparation outbox and fenced recovery, local fixtures only",()=>{
  beforeEach(()=>sql(`UPDATE omie_finance_automation SET mode='off',cutoff=NULL,epoch=NULL,context=NULL,activated_by=NULL,history='[]',webhook=NULL`));
  function completedAutomatic() {
    configure("activate");const a=prepareAuto(receive()).run();
    const b=json(`SELECT row_to_json(b) FROM omie_finance_batches b WHERE id='${a.batch_id}'`);
    const owned=claim(b);
    owned.plan.items[0].checkpoint={done:true,titleId:Math.floor(Math.random()*100000000)+1,receiptId:1,feeId:2};
    checkpoint(owned,"fixture-worker","completed",owned.plan.items);
    return json(`SELECT row_to_json(f) FROM omie_fiscal_orders f WHERE batch_id='${b.id}'`);
  }
  it("keeps fiscal state private and mutations service-only",()=>{
    expect(sql(`SELECT has_table_privilege('authenticated','omie_fiscal_orders','SELECT')`)).toBe("f");
    expect(sql(`SELECT has_table_privilege('service_role','omie_fiscal_orders','UPDATE')`)).toBe("f");
    expect(sql(`SELECT has_function_privilege('authenticated','omie_fiscal_step(uuid,text,text,uuid,uuid,bigint,text)','EXECUTE')`)).toBe("f");
  });
  it("queues exactly one fiscal intent on automatic financial completion",()=>{
    const f=completedAutomatic();expect(f.status).toBe("queued");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE idempotency_key='omie-fiscal:${f.id}'`)).toBe("1");
    sql(`UPDATE omie_finance_batches SET status='completed' WHERE id='${f.batch_id}'`);
    expect(sql(`SELECT count(*) FROM omie_fiscal_orders WHERE batch_id='${f.batch_id}'`)).toBe("1");
  });
  it("does not prepare fiscal history as a side effect of financial import",()=>{
    const b=draft();approve(b);const owned=claim(b);
    owned.plan.items[0].checkpoint={done:true,titleId:Math.floor(Math.random()*100000000)+1,receiptId:1,feeId:2};
    checkpoint(owned,"fixture-worker","completed",owned.plan.items);
    expect(sql(`SELECT count(*) FROM omie_fiscal_orders WHERE batch_id='${b.id}'`)).toBe("0");
  });
  it("fences concurrent claims, keeps attempted across recovery, and requires the original nominal approver",()=>{
    const f=completedAutomatic();
    const step=(action:string,owner="first")=>json(`SELECT row_to_json(omie_fiscal_step('${f.id}','${action}','${owner}'))`);
    expect(step("claim").status).toBe("processing");expect(step("claim","second")).toBeNull();
    expect(()=>step("attempt","second")).toThrow();expect(step("attempt").attempted).toBe(true);
    expect(()=>step("attempt")).toThrow();
    step("review");
    expect(()=>sql(`SELECT omie_fiscal_step('${f.id}','recover',NULL,'${OTHER}','${randomUUID()}')`)).toThrow();
    const request=randomUUID(),stmt=`SELECT row_to_json(omie_fiscal_step('${f.id}','recover',NULL,'${ACTOR}','${request}'))`;
    expect(json(stmt).attempted).toBe(true);json(stmt);
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE idempotency_key='omie-fiscal-recover:${f.id}:${request}'`)).toBe("1");
  });
  it("blocks creation after pause and permission revocation without clearing financial completion",()=>{
    const f=completedAutomatic();configure("pause");
    expect(()=>sql(`SELECT omie_fiscal_step('${f.id}','claim','owner')`)).toThrow();
    configure("resume");sql(`UPDATE profiles SET is_admin=false WHERE id='${ACTOR}'`);
    try {expect(()=>sql(`SELECT omie_fiscal_step('${f.id}','claim','owner')`)).toThrow();}
    finally{sql(`UPDATE profiles SET is_admin=true WHERE id='${ACTOR}'`);}
    expect(sql(`SELECT status FROM omie_finance_batches WHERE id='${f.batch_id}'`)).toBe("completed");
  });
});
const context = () => previewFixture().financialContext!;
const control = () => json("SELECT row_to_json(c) FROM omie_finance_automation c");
function configure(action: string, requestId = randomUUID()) {
  return json(`SELECT row_to_json(omie_automation_configure('${ACTOR}','${requestId}','${action}',${q(JSON.stringify(context()))},'${PREVIEW}',${q(JSON.stringify(syntheticWebhook))}))`);
}
function receive(created = new Date(Date.parse(control().cutoff) + 2000).toISOString()) {
  return json(`SELECT row_to_json(omie_automation_capture('${context().merchantId}','evt_${randomUUID().replaceAll("-", "")}','invoice.paid','${created}','in_fixture'))`);
}
function prepareAuto(e: any, paymentId = `ch_${randomUUID().replaceAll("-", "")}`) {
  const p = previewFixture(); p.rows[0]!.paymentId = paymentId;
  p.rows[0]!.paidAt = new Date(Date.parse(control().cutoff) + 2000).toISOString();
  p.rows[0]!.document.status = "historical"; p.rows[0]!.blockers = ["no_verified_financial_link"];
  const plan = buildBatchPlan(p, [{ ...selection(), payment_id: paymentId }]);
  const stmt = `SELECT row_to_json(omie_automation_prepare('${e.id}',${q(JSON.stringify(plan))},'${fingerprintPlan(plan)}','${p.rows[0]!.paidAt}'))`;
  return { plan, stmt, run: () => json(stmt) };
}
describe("New-sales automation SQL transactions, local synthetic database only", () => {
  beforeEach(() => sql(`TRUNCATE omie_finance_events; UPDATE omie_finance_automation SET mode='off',
    cutoff=NULL,epoch=NULL,context=NULL,activated_by=NULL,history='[]',webhook=NULL`));
  it("is installed OFF and cannot journal/queue disabled sales", () => {
    expect(control().mode).toBe("off");
    expect(json(`SELECT row_to_json(omie_automation_capture('${context().merchantId}','evt_disabled','invoice.paid',now(),'in_fixture'))`)).toBeNull();
  });
  it("keeps configuration and case tables private and internal helpers non-callable", () => {
    for (const table of ["omie_finance_automation", "omie_finance_events"])
      expect(sql(`SELECT has_table_privilege('authenticated','public.${table}','SELECT')`)).toBe("f");
    expect(sql("SELECT has_function_privilege('service_role','omie_finance_checkpoint_internal(uuid,text,jsonb,text,text)','EXECUTE')")).toBe("f");
  });
  it("activation is nominal, idempotent and establishes a server-owned future cutoff", () => {
    const requestId = randomUUID(); const c = configure("activate", requestId);
    expect(c.mode).toBe("active"); expect(Date.parse(c.cutoff)).toBeGreaterThan(Date.parse(c.history[0].at));
    expect(configure("activate", requestId).history).toHaveLength(1);
    expect(() => configure("pause", requestId)).toThrow();
  });
  it("old re-deliveries and the legacy merchant cannot enter automatic accounting", () => {
    configure("activate");
    expect(receive("2020-01-01T00:00:00Z")).toBeNull();
    expect(json("SELECT row_to_json(omie_automation_capture('acct_legacy','evt_old','invoice.paid',now()+interval '2 seconds','in_fixture'))")).toBeNull();
  });
  it("duplicate authenticated events produce exactly one automatic outbox entry", () => {
    configure("activate"); const e = receive();
    const stmt = `SELECT row_to_json(omie_automation_capture('${context().merchantId}','${e.provider_event_id}','invoice.paid','${e.event_created}','in_fixture'))`;
    expect(json(stmt).id).toBe(e.id);
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE idempotency_key='omie-auto:${e.id}'`)).toBe("1");
  });
  it("outbox failure rolls back event ingestion; redelivery can safely recover", () => {
    configure("activate");
    sql(`CREATE FUNCTION fixture_auto_outbox_fail() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'fixture failure'; END $f$;
      CREATE TRIGGER fixture_auto_fail BEFORE INSERT ON artifact_queue FOR EACH ROW
      WHEN (NEW.type='omieNewSaleFinance') EXECUTE FUNCTION fixture_auto_outbox_fail();`);
    try { expect(() => receive()).toThrow(); expect(sql("SELECT count(*) FROM omie_finance_events")).toBe("0"); }
    finally { sql("DROP TRIGGER fixture_auto_fail ON artifact_queue; DROP FUNCTION fixture_auto_outbox_fail()"); }
    expect(receive().status).toBe("queued");
  });
  it("an old payment with a newly-created event remains historical", () => {
    configure("activate"); const e = receive(), p = prepareAuto(e);
    expect(() => sql(`SELECT omie_automation_prepare('${e.id}',${q(JSON.stringify(p.plan))},'${fingerprintPlan(p.plan)}','2020-01-01T00:00:00Z')`)).toThrow();
    expect(sql(`SELECT count(*) FROM omie_finance_payments WHERE payment_id='${p.plan.items[0]!.payment.paymentId}'`)).toBe("0");
  });
  it("concurrent invoice/checkout cases share one reservation, with no historical-job side channel", async () => {
    configure("activate"); const a = receive(), b = receive();
    const payment = `ch_${randomUUID().replaceAll("-", "")}`;
    const pa = prepareAuto(a, payment), pb = prepareAuto(b, payment);
    await Promise.all([run("psql", [...args, "-c", pa.stmt]), run("psql", [...args, "-c", pb.stmt])]);
    const batchId = sql(`SELECT batch_id FROM omie_finance_payments WHERE payment_id='${payment}'`);
    expect(sql(`SELECT count(*) FROM omie_finance_payments WHERE payment_id='${payment}'`)).toBe("1");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE type='omieApprovedHistoricalBatch' AND payload->>'batchId'='${batchId}'`)).toBe("0");
    expect(sql("SELECT count(DISTINCT batch_id) FROM omie_finance_events")).toBe("1");
  });
  it("historically reserved payments are never silently approved or re-imported by a webhook", () => {
    configure("activate"); const payment = `ch_${randomUUID().replaceAll("-", "")}`, historical = draft(payment);
    approve(historical); const e = prepareAuto(receive(), payment).run();
    expect(e.status).toBe("review"); expect(e.code).toBe("reserved_by_historical_batch");
    expect(e.batch_id).toBe(historical.id);
  });
  it("pause fences the next stage, preserves checkpoints and holds new cases", () => {
    const initial = configure("activate"); const e = prepareAuto(receive()).run();
    const b = json(`SELECT row_to_json(b) FROM omie_finance_batches b WHERE id='${e.batch_id}'`);
    const running = claim(b, "auto-fixture"); configure("pause");
    expect(() => checkpoint(running, "auto-fixture")).toThrow();
    checkpoint(running, "auto-fixture", "review");
    expect(receive().status).toBe("held");
    expect(claim(b, "other-auto")).toBeNull();
    const resumed = configure("resume");
    expect(resumed.cutoff).toBe(initial.cutoff); expect(resumed.epoch).toBe(initial.epoch);
    expect(sql("SELECT count(*) FROM omie_finance_events WHERE status='held'")).toBe("1");
  });
  it("uncertain/dead case recovery is explicit, nominal and idempotent", () => {
    configure("activate"); const e = receive();
    sql(`SELECT omie_automation_progress('${e.id}','dead','receipt_outcome_unknown')`);
    const id = randomUUID(), stmt = `SELECT row_to_json(omie_automation_recover('${ACTOR}','${e.id}','${id}'))`;
    expect(json(stmt).status).toBe("queued"); expect(json(stmt).status).toBe("queued");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE idempotency_key='omie-auto-recover:${e.id}:${id}'`)).toBe("1");
  });
  it("revocation and a divergent company fingerprint prevent new processing", () => {
    configure("activate"); const e = receive(), p = prepareAuto(e);
    const altered = JSON.stringify(p.plan).replace("f".repeat(64), "d".repeat(64));
    expect(() => sql(`SELECT omie_automation_prepare('${e.id}',${q(altered)},'${fingerprintPlan(p.plan)}',now()+interval '2 seconds')`)).toThrow();
    sql(`UPDATE profiles SET is_admin=false WHERE id='${ACTOR}'`);
    try { expect(() => p.run()).toThrow(); } finally { sql(`UPDATE profiles SET is_admin=true WHERE id='${ACTOR}'`); }
  });
});
describe("Historical finance database boundaries on local fixtures", () => {
  it("RLS and ACL deny public tables/RPCs, including authenticated users", () => {
    expect(sql("SELECT relrowsecurity FROM pg_class WHERE oid='public.omie_finance_batches'::regclass")).toBe("t");
    expect(sql("SELECT has_table_privilege('anon','public.omie_finance_batches','SELECT')")).toBe("f");
    expect(sql("SELECT has_function_privilege('authenticated','public.omie_finance_approve(uuid,uuid,text)','EXECUTE')")).toBe("f");
    expect(() => sql("SET ROLE authenticated; SELECT * FROM public.omie_finance_batches")).toThrow();
    expect(sql("SELECT has_function_privilege('service_role','public.omie_finance_approve(uuid,uuid,text)','EXECUTE')")).toBe("t");
    expect(sql("SELECT has_table_privilege('service_role','public.omie_finance_batches','DELETE')")).toBe("f");
  });
  it("manage does not imply read, and permission revocation is immediate", () => {
    sql(`INSERT INTO admin_user_roles VALUES('${OTHER}',7); INSERT INTO admin_role_permissions VALUES(7,'finance.manage');`);
    expect(sql(`SELECT omie_finance_authorized('${OTHER}',true)`)).toBe("f");
    sql("INSERT INTO admin_role_permissions VALUES(7,'finance.read')");
    expect(sql(`SELECT omie_finance_authorized('${OTHER}',true)`)).toBe("t");
    sql("DELETE FROM admin_role_permissions WHERE role_id=7");
  });
  it("approval and repeat approval reserve exactly one payment and enqueue once", () => {
    const b = draft(); expect(approve(b).status).toBe("approved"); expect(approve(b).status).toBe("approved");
    expect(sql(`SELECT count(*) FROM omie_finance_payments WHERE batch_id='${b.id}'`)).toBe("1");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE payload->>'batchId'='${b.id}'`)).toBe("1");
  });
  it("concurrent approvals of the same batch cannot duplicate the outbox", async () => {
    const b = draft(), statement = `SELECT omie_finance_approve('${ACTOR}','${b.id}','${b.fingerprint}');`;
    await Promise.all([run("psql", [...args, "-c", statement]), run("psql", [...args, "-c", statement])]);
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE payload->>'batchId'='${b.id}'`)).toBe("1");
  });
  it("same payment in a different batch cannot be imported twice", () => {
    const id = "ch_repeatedFixture", a = draft(id), b = draft(id);
    approve(a); expect(() => approve(b)).toThrow();
    expect(sql(`SELECT status FROM omie_finance_batches WHERE id='${b.id}'`)).toBe("draft");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE payload->>'batchId'='${b.id}'`)).toBe("0");
  });
  it("a manual title cannot be assigned to two different payments", () => {
    const a = draft("ch_manualA", 700), b = draft("ch_manualB", 700);
    approve(a); expect(() => approve(b)).toThrow();
  });
  it("stale preview and changed fingerprint cannot be approved", () => {
    const b = draft();
    expect(() => sql(`SELECT omie_finance_approve('${ACTOR}','${b.id}','${"b".repeat(64)}')`)).toThrow();
    sql(`UPDATE omie_finance_batches SET expires_at=now()-interval '1 second' WHERE id='${b.id}'`);
    expect(() => approve(b)).toThrow();
  });
  it("outbox failure rolls back approval and every reservation", () => {
    const b = draft();
    sql(`CREATE FUNCTION fixture_outbox_fail() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'fixture failure'; END $f$;
      CREATE TRIGGER fixture_fail BEFORE INSERT ON artifact_queue FOR EACH ROW
      WHEN (NEW.payload->>'batchId'='${b.id}') EXECUTE FUNCTION fixture_outbox_fail();`);
    try {
      expect(() => approve(b)).toThrow();
      expect(sql(`SELECT status FROM omie_finance_batches WHERE id='${b.id}'`)).toBe("draft");
      expect(sql(`SELECT count(*) FROM omie_finance_payments WHERE batch_id='${b.id}'`)).toBe("0");
    } finally { sql("DROP TRIGGER fixture_fail ON artifact_queue; DROP FUNCTION fixture_outbox_fail()"); }
  });
  it("independent fenced leases reject concurrent claims and stale writers", () => {
    const b = draft(); approve(b);
    const c = claim(b, "worker-A"); expect(c.status).toBe("processing");
    expect(claim(b, "worker-B")).toBeNull();
    expect(() => checkpoint(c, "worker-B")).toThrow();
    checkpoint(c, "worker-A", "review");
    sql(`UPDATE omie_finance_batches SET status='approved' WHERE id='${b.id}'`);
    const d = claim(b, "worker-B");
    expect(() => checkpoint(d, "worker-A")).toThrow();
  });
  it("immutable facts cannot change during checkpointing", () => {
    const b = draft(); approve(b); const c = claim(b);
    c.plan.items[0].payment.amountCents++;
    expect(() => checkpoint(c, "fixture-worker")).toThrow();
  });
  it("revoked approver cannot proceed to the next external write", () => {
    const b = draft(); approve(b); const c = claim(b);
    sql(`UPDATE profiles SET is_admin=false WHERE id='${ACTOR}'`);
    try {
      expect(() => checkpoint(c, "fixture-worker")).toThrow();
      expect(checkpoint(c, "fixture-worker", "review").status).toBe("review");
    } finally { sql(`UPDATE profiles SET is_admin=true WHERE id='${ACTOR}'`); }
  });
  it("recovery keeps the original approver and is idempotent per intent", () => {
    const b = draft(); approve(b); const c = claim(b);
    checkpoint(c, "fixture-worker", "review"); const requestId = randomUUID();
    const stmt = `SELECT row_to_json(omie_finance_recover('${ACTOR}','${b.id}','${requestId}'))`;
    expect(json(stmt).status).toBe("approved");
    expect(json(stmt).status).toBe("approved");
    expect(sql(`SELECT count(*) FROM artifact_queue WHERE payload->>'batchId'='${b.id}'`)).toBe("2");
    sql(`UPDATE profiles SET is_admin=true WHERE id='${OTHER}'`);
    try { expect(() => sql(`SELECT omie_finance_recover('${OTHER}','${b.id}','${randomUUID()}')`)).toThrow(); }
    finally { sql(`UPDATE profiles SET is_admin=false WHERE id='${OTHER}'`); }
  });
});
