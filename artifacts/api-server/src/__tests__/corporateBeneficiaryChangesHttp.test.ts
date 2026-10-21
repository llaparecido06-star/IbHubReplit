import express from "express";
import request from "supertest";
import { beforeEach,describe,expect,it,vi } from "vitest";
const f=vi.hoisted(()=>({
  actor:"00000000-0000-4000-8000-000000000001",contract:"00000000-0000-4000-8000-000000000002",
  key:"00000000-0000-4000-8000-000000000003",permissions:new Set<string>(),signedIn:true,
  error:null as null|{code:string},invalid:false,rpc:vi.fn(),query:vi.fn(),rows:[] as any[],
}));
vi.mock("../lib/config.js",()=>({config:{EXPO_PUBLIC_SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture"}}));
vi.mock("../lib/planCheck.js",()=>({
  resolveUserId:async(_req:any,res:any)=>{if(!f.signedIn){res.status(401).json({error:"Unauthorized"});return null;}return f.actor;},
  requireAdminPermission:async(_req:any,res:any,_actor:string,key:string)=>{
    if(!f.permissions.has(key)){res.status(403).json({error:"Forbidden"});return false;}return true;},
}));
vi.mock("../lib/corporateFoundation.js",()=>({FoundationError:class extends Error{constructor(public status:number){super("Fixture");}}}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({
  rpc:async(name:string,args:any)=>{f.rpc(name,args);return {error:f.error,data:f.invalid?{}:
    {id:f.contract,version:4,state:"active",replayed:false,seat_number:args.p_seat}};},
  from:(table:string)=>{
    f.query(table);
    const q:any={select:()=>q,eq:(...args:any[])=>{f.query(...args);return q;},order:()=>q,limit:()=>q,
      then:(resolve:any)=>Promise.resolve({data:f.rows,error:f.error}).then(resolve)};return q;
  },
})}));
import router from "../routes/corporateBeneficiaryChanges.js";
const app=express().use(express.json()).use("/api",router);
const path=()=>`/api/admin/corporate-foundation/contracts/${f.contract}`;
const remove=(body:object={expected_version:3},key=f.key,seat="2")=>request(app).post(`${path()}/beneficiaries/${seat}/remove`).set("Idempotency-Key",key).send(body);
describe("Corporate beneficiary changes HTTP — synthetic-only",()=>{
  beforeEach(()=>{f.permissions=new Set(["admin.crm_companies","finance.manage","finance.read"]);f.signedIn=true;
    f.error=null;f.invalid=false;f.rows=[];vi.clearAllMocks();});
  it("requires authentication before any lookup",async()=>{f.signedIn=false;expect((await remove()).status).toBe(401);expect(f.rpc).not.toHaveBeenCalled();});
  it.each(["admin.crm_companies","finance.manage"])("requires raw %s for removal",async permission=>{
    f.permissions.delete(permission);expect((await remove()).status).toBe(403);expect(f.rpc).not.toHaveBeenCalled();
  });
  it("does not imply finance.read from manage",async()=>{
    f.permissions.delete("finance.read");expect((await request(app).get(`${path()}/credit-movements`)).status).toBe(403);
    expect(f.query).not.toHaveBeenCalled();
  });
  it("binds actor, contract, version, seat and exact recovery key",async()=>{
    const r=await remove();expect(r.status).toBe(200);expect(r.headers["cache-control"]).toBe("no-store");
    expect(f.rpc).toHaveBeenCalledWith("remove_corporate_beneficiary",{
      p_actor_id:f.actor,p_contract_id:f.contract,p_expected_version:3,p_request_id:f.key,p_seat:2,
    });
  });
  it.each([{expected_version:3,user_id:"forged"},{expected_version:3,credits:1000},{expected_version:0},{}])("rejects forged/invalid payload %j",async body=>{
    expect((await remove(body)).status).toBe(400);expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each(["0","1001","two"])("rejects invalid seat %s",async seat=>{expect((await remove({expected_version:3},f.key,seat)).status).toBe(400);});
  it("requires a UUID idempotency key",async()=>{expect((await remove({expected_version:3},"invalid")).status).toBe(400);expect(f.rpc).not.toHaveBeenCalled();});
  it.each([["42501",403],["40001",409],["23505",409],["P0002",404],["57014",503]] as const)("sanitizes database %s",async(code,status)=>{
    f.error={code};const r=await remove();expect(r.status).toBe(status);expect(r.text).not.toContain(code);
  });
  it("does not report success on malformed provider output",async()=>{f.invalid=true;expect((await remove()).status).toBe(503);});
  it("returns only authorized contract history and validates the envelope",async()=>{
    f.rows=[{id:f.key,request_id:f.key,actor_id:f.actor,seat_number:2,credit_kind:"ai",delta:-5,balance_before:5,balance_after:0,reason:"removal",created_at:new Date().toISOString()}];
    const r=await request(app).get(`${path()}/credit-movements`);
    expect(r.status).toBe(200);expect(r.body.movements).toHaveLength(1);expect(r.body.has_more).toBe(false);
    expect(f.query).toHaveBeenCalledWith("contract_id",f.contract);expect(r.headers["cache-control"]).toBe("no-store");
  });
  it("labels partial history instead of silently truncating",async()=>{
    const row={id:f.key,request_id:f.key,actor_id:f.actor,seat_number:2,credit_kind:"ai",delta:0,balance_before:0,balance_after:0,reason:"redistribution",created_at:new Date().toISOString()};
    f.rows=Array.from({length:201},()=>row);
    const r=await request(app).get(`${path()}/credit-movements`);expect(r.body.movements).toHaveLength(200);expect(r.body.has_more).toBe(true);
  });
  it("fails explicitly rather than empty history on outage",async()=>{
    f.error={code:"57014"};const r=await request(app).get(`${path()}/credit-movements`);expect(r.status).toBe(503);expect(r.body).not.toHaveProperty("movements");
  });
});
