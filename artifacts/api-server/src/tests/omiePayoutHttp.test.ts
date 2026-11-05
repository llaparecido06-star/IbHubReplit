import express from "express";
import request from "supertest";
import { describe,expect,it,vi } from "vitest";
import { makeOmiePayoutsRouter } from "../routes/omiePayouts.js";
import { payoutFingerprint, type PayoutCase } from "../lib/omiePayoutModel.js";
import { readyPayout } from "./omiePayoutFixtures.js";
import { ACTOR,OTHER,ID,REQUEST } from "./omieBatchFixtures.js";

const base="/api/admin/finance/omie/payouts";
function setup() {
  const snapshot=readyPayout();
  const b:PayoutCase & {request_id:string}={id:ID,merchant_id:snapshot.merchantId,company_fingerprint:snapshot.companyFingerprint,
    payout_id:snapshot.payoutId,requested_by:ACTOR,request_id:REQUEST,approved_by:null,approved_at:null,
    created_at:new Date().toISOString(),updated_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString(),
    status:"draft",fingerprint:payoutFingerprint(snapshot),snapshot,history:[]};
  const permissions=new Set(["finance.read","finance.manage"]);let actor:string|null=ACTOR;
  const db={from:vi.fn(()=>{
    const c:any={select:()=>c,eq:()=>c,order:()=>c,limit:()=>c,
      maybeSingle:async()=>({data:b,error:null}),then:(cb:any)=>cb({data:[b],error:null})};return c;
  }),rpc:vi.fn(async(_name:string,args:any)=>({data:{...b,status:args.p_action==="reconcile"?"reconciled":args.p_action==="uncertain"?"review":b.status},error:null}))};
  const build=vi.fn(async()=>structuredClone(snapshot));
  const discover=vi.fn(async()=>({payouts:[],hasMore:false,nextCursor:null}));
  const app=express();app.use(express.json());app.use("/api",makeOmiePayoutsRouter({db:db as any,build,discover,
    resolveActor:async(_req,res)=>{if(!actor){res.status(401).json({error:"auth"});return null;}return actor;},
    requirePermission:async(_req,res,_actor,p)=>{if(!permissions.has(p)){res.status(403).json({error:"denied"});return false;}return true;}}));
  return {app,db,build,discover,b,permissions,setActor:(value:string|null)=>{actor=value;}};
}
const previewBody=()=>({request_id:REQUEST,payout_id:"po_fixture",bank_account_id:992});
const approval=(fingerprint:string)=>({fingerprint,confirm:"CONCILIAR REPASSE",bank_destination_reviewed:true,note:"Conferi o extrato e o destino bancário fictício."});
describe("Payout HTTP boundary — fixture-only providers and database",()=>{
  it("discovery is private and read-only, with authentication and finance.read",async()=>{
    const h=setup(), url=`${base}/discover?start_date=2026-11-01&end_date=2026-11-05`;
    h.setActor(null);
    expect((await request(h.app).get(url)).status).toBe(401);
    h.setActor(ACTOR);h.permissions.delete("finance.read");
    expect((await request(h.app).get(url)).status).toBe(403);
    expect(h.discover).not.toHaveBeenCalled();
    h.permissions.add("finance.read");h.permissions.delete("finance.manage");
    const result=await request(h.app).get(url);
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.headers["x-robots-tag"]).toContain("noindex");
    expect(h.discover).toHaveBeenCalledWith({start_date:"2026-11-01",end_date:"2026-11-05"});
    expect(h.db.from).not.toHaveBeenCalled();expect(h.db.rpc).not.toHaveBeenCalled();
    expect(h.build).not.toHaveBeenCalled();
  });
  it("discovery failures expose no provider details or writes",async()=>{
    const h=setup();h.discover.mockRejectedValue(Error("sensitive provider fixture"));
    const result=await request(h.app).get(`${base}/discover`);
    expect(result.status).toBe(503);expect(JSON.stringify(result.body)).not.toContain("sensitive");
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("requires authentication and finance.read even with manage",async()=>{
    const h=setup();h.setActor(null);expect((await request(h.app).get(base)).status).toBe(401);
    h.setActor(ACTOR);h.permissions.delete("finance.read");
    expect((await request(h.app).post(base).send(previewBody())).status).toBe(403);
    expect(h.db.from).not.toHaveBeenCalled();expect(h.build).not.toHaveBeenCalled();
  });
  it("read-only delegates can review but cannot mutate, with private no-store output",async()=>{
    const h=setup();h.permissions.delete("finance.manage");
    const result=await request(h.app).get(base);
    expect(result.status).toBe(200);expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.body.cases[0].snapshot.components).toHaveLength(2);
    expect((await request(h.app).post(base).send(previewBody())).status).toBe(403);
    expect(h.build).not.toHaveBeenCalled();
  });
  it("rejects client amounts, arbitrary methods and approval without nominal bank review",async()=>{
    const h=setup();
    expect((await request(h.app).post(base).send({...previewBody(),amount:1})).status).toBe(400);
    expect((await request(h.app).post(`${base}/${ID}/reconcile`).send({...approval(h.b.fingerprint),bank_destination_reviewed:false})).status).toBe(400);
    expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("retries the same request without external reads",async()=>{
    const h=setup();expect((await request(h.app).post(base).send(previewBody())).status).toBe(200);
    expect(h.build).not.toHaveBeenCalled();expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("only the named reviewer can approve",async()=>{
    const h=setup();h.setActor(OTHER);
    expect((await request(h.app).post(`${base}/${ID}/reconcile`).send(approval(h.b.fingerprint))).status).toBe(403);
    expect(h.build).not.toHaveBeenCalled();expect(h.db.rpc).not.toHaveBeenCalled();
  });
  it("rechecks evidence and passes only server snapshots to the atomic link",async()=>{
    const h=setup();const result=await request(h.app).post(`${base}/${ID}/reconcile`).send(approval(h.b.fingerprint));
    expect(result.status).toBe(200);expect(result.body.case.status).toBe("reconciled");
    expect(h.build).toHaveBeenCalledWith("po_fixture",992);
    expect(h.db.rpc).toHaveBeenCalledWith("omie_payout_step",expect.objectContaining({p_actor:ACTOR,p_action:"reconcile",p_expected:h.b.fingerprint}));
  });
  it("returned payouts or changed evidence enter review without linking",async()=>{
    const h=setup();h.build.mockImplementation(async()=>({...readyPayout(),payoutStatus:"failed",reasons:["payout_returned"]}));
    expect((await request(h.app).post(`${base}/${ID}/reconcile`).send(approval(h.b.fingerprint))).status).toBe(409);
    expect(h.db.rpc).toHaveBeenCalledWith("omie_payout_step",expect.objectContaining({p_action:"uncertain",p_code:"payout_evidence_changed"}));
    expect(h.db.rpc.mock.calls.every(c=>c[1].p_action!=="reconcile")).toBe(true);
  });
  it("uncertain reads retain review and never leak provider response text",async()=>{
    const h=setup();h.build.mockRejectedValue(Error("sensitive fixture provider text"));
    const result=await request(h.app).post(`${base}/${ID}/reconcile`).send(approval(h.b.fingerprint));
    expect(result.status).toBe(503);expect(JSON.stringify(result.body)).not.toContain("sensitive");
    expect(h.db.rpc).toHaveBeenCalledWith("omie_payout_step",expect.objectContaining({p_action:"uncertain"}));
  });
  it("saving an uncertain checkpoint must be confirmed too",async()=>{
    const h=setup();h.build.mockRejectedValue(Error("fixture"));
    h.db.rpc.mockResolvedValue({data:null,error:{message:"fixture database unavailable"}} as any);
    const result=await request(h.app).post(`${base}/${ID}/reconcile`).send(approval(h.b.fingerprint));
    expect(result.status).toBe(503);expect(result.body.code).toBe("payout_storage_unavailable");
  });
});
