import express from "express";
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import type {Server} from "node:http";
const f=vi.hoisted(()=>({
  actor:"10000000-0000-4000-8000-000000000001" as string|null,
  contract:"20000000-0000-4000-8000-000000000001",
  key:"30000000-0000-4000-8000-000000000001",
  change:"40000000-0000-4000-8000-000000000001",
  permissions:new Set<string>(),rpc:vi.fn(),data:null as any,error:null as any,
}));
vi.mock("../lib/config.js",()=>({config:{EXPO_PUBLIC_SUPABASE_URL:"https://fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:"fixture"}}));
vi.mock("../lib/planCheck.js",()=>({
  resolveUserId:async(_req:any,res:any)=>{if(!f.actor){res.status(401).json({error:"Unauthorized"});return null;}return f.actor;},
  requireAdminPermission:async(_req:any,res:any,_actor:string,p:string)=>{
    if(!f.permissions.has(p)){res.status(403).json({error:"Forbidden"});return false;}return true;},
}));
vi.mock("../lib/corporateFoundation.js",()=>({FoundationError:class extends Error{constructor(public status:number){super("Fixture");}}}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({
  rpc:async(name:string,args:any)=>{f.rpc(name,args);return {data:f.data,error:f.error};},
})}));
import router from "../routes/corporateCommercial.js";
let server:Server,root:string;
const terms={company_name:"Fixture Co",financial_contact_name:"Finance Fixture",financial_contact_email:"finance@example.invalid",
  plan_id:"executivo",seat_count:3,unit_price_cents:10000,discount_bps:500,billing_interval:"year",
  starts_at:"2026-10-01T00:00:00Z",ends_at:"2027-10-01T00:00:00Z",commercial_terms:"Fixture only"};
const input={expected_version:2,terms,effective_at:null,remove_seats:[]};
const preview={input:{...input,effective_at:"2026-10-21T12:00:00+00:00"},preview_hash:"a".repeat(64),
  plan_effective_at:null,added_seats:1,removed_seats:[],current_total_cents:20000,new_total_cents:28500,
  new_plan_snapshot:{id:"executivo",name:"Fixture",features:[],ai_search_credits:100,reveal_credits:10,delivery_strategy:"monthly"}};
const confirmation={input:preview.input,preview_hash:preview.preview_hash};
const result=()=>({id:f.contract,version:4,change_id:f.change,replayed:false,status:"applied"});
const request=(action="",body?:unknown,key=f.key)=>fetch(`${root}/api/admin/corporate-foundation/contracts/${f.contract}/commercial${action?`/${action}`:""}`,{
  method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key},
  body:body===undefined?undefined:JSON.stringify(body),
});
beforeAll(async()=>{const app=express();app.use(express.json());app.use("/api",router);
  server=app.listen(0);await new Promise<void>(resolve=>server.once("listening",resolve));
  root=`http://127.0.0.1:${(server.address() as any).port}`;});
afterAll(async()=>{await new Promise<void>(r=>server.close(()=>r()));});
beforeEach(()=>{f.actor="10000000-0000-4000-8000-000000000001";
  f.permissions=new Set(["admin.crm_companies","finance.read","finance.manage"]);
  f.rpc.mockClear();f.error=null;f.data={pending:null,next_cycle_at:"2026-11-01T00:00:00+00:00"};});
describe("commercial HTTP boundary; no real accounts/providers",()=>{
  it("requires authentication",async()=>{f.actor=null;expect((await request()).status).toBe(401);expect(f.rpc).not.toHaveBeenCalled();});
  it.each(["admin.crm_companies","finance.read"])("GET needs raw %s",async(p)=>{
    f.permissions.delete(p);expect((await request()).status).toBe(403);expect(f.rpc).not.toHaveBeenCalled();});
  it("finance.read sees private state but cannot preview/confirm",async()=>{
    f.permissions.delete("finance.manage");const r=await request();expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect((await request("preview",input)).status).toBe(403);expect((await request("confirm",confirmation)).status).toBe(403);});
  it("manage does not imply read",async()=>{f.permissions.delete("finance.read");expect((await request()).status).toBe(403);});
  it("uses authenticated actor and preview without persistent request key",async()=>{
    f.data=preview;const r=await request("preview",input);expect(r.status).toBe(200);
    expect(f.rpc).toHaveBeenCalledWith("manage_corporate_commercial",{p_actor_id:f.actor,p_request_id:null,
      p_contract_id:f.contract,p_action:"preview",p_payload:input});
    expect(((await r.json()) as any).input.effective_at).toContain("+00:00");});
  it("confirms the exact server preview and idempotency key",async()=>{
    f.data=result();expect((await request("confirm",confirmation)).status).toBe(200);
    expect(f.rpc).toHaveBeenCalledWith("manage_corporate_commercial",{p_actor_id:f.actor,p_request_id:f.key,
      p_contract_id:f.contract,p_action:"confirm",p_payload:confirmation});});
  it("does not truncate microseconds or normalize signed input timestamps",async()=>{
    const precise={...preview.input,effective_at:"2026-10-21T12:00:00.123456+00:00"};
    f.data={...preview,input:precise};
    const r=await request("preview",input);
    expect(((await r.json()) as any).input).toEqual(precise);
  });
  it("preserves replay result without extra mutation",async()=>{
    f.data={...result(),replayed:true};const r=await request("confirm",confirmation);
    expect(((await r.json()) as any).replayed).toBe(true);expect(f.rpc).toHaveBeenCalledTimes(1);});
  it("cancel is scoped to contract/version and exact key",async()=>{
    f.data={...result(),status:"cancelled"};
    const body={expected_version:4,change_id:f.change};
    expect((await request("cancel",body)).status).toBe(200);
    expect(f.rpc.mock.calls[0][1]).toMatchObject({p_action:"cancel",p_request_id:f.key,p_contract_id:f.contract,p_payload:body});});
  it.each([
    {...input,actor_id:"forged"},{...input,quota:999},
    {...input,terms:{...terms,ai_search_credits:999}},
    {...input,effective_at:"not-a-date"},{...input,terms:{...terms,ends_at:"bad"}},
    {...input,terms:{...terms,plan_id:"gratuito"}},
    {...input,terms:{...terms,discount_bps:10001}},
    {...input,remove_seats:[0]},
  ])("rejects forged or invalid proposal %#",async(body)=>{
    expect((await request("preview",body)).status).toBe(400);expect(f.rpc).not.toHaveBeenCalled();});
  it("rejects forged nested confirmation",async()=>{
    expect((await request("confirm",{...confirmation,input:{...preview.input,user_id:f.actor}})).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();});
  it.each(["confirm","cancel"])("requires UUID idempotency on %s",async(action)=>{
    expect((await request(action,action==="confirm"?confirmation:{expected_version:4,change_id:f.change},"bad")).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();});
  it.each([["40001",409],["23505",409],["42501",403],["22023",400],["P0002",404],["XX000",503]])("maps %s safely",async(code,status)=>{
    f.error={code,message:"private data and credentials MUST NOT leak"};const r=await request("confirm",confirmation);
    expect(r.status).toBe(status);expect(await r.text()).not.toContain("MUST NOT leak");});
  it("malformed provider/database output is unavailable, never a fabricated success",async()=>{
    f.data={};expect((await request("confirm",confirmation)).status).toBe(503);
    expect((await request()).status).toBe(503);});
});
