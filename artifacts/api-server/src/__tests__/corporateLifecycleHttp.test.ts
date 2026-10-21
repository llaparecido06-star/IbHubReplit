import express from "express";
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import type {Server} from "node:http";
const f=vi.hoisted(()=>({actor:"10000000-0000-4000-8000-000000000001" as string|null,
 contract:"20000000-0000-4000-8000-000000000001",key:"30000000-0000-4000-8000-000000000001",
 change:"40000000-0000-4000-8000-000000000001",permissions:new Set<string>(),rpc:vi.fn(),data:null as any,error:null as any}));
vi.mock("../lib/config.js",()=>({config:{EXPO_PUBLIC_SUPABASE_URL:"https://fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:"fixture"}}));
vi.mock("../lib/planCheck.js",()=>({
 resolveUserId:async(_q:any,r:any)=>{if(!f.actor){r.status(401).json({error:"Unauthorized"});return null;}return f.actor;},
 requireAdminPermission:async(_q:any,r:any,_a:string,p:string)=>{
  if(!f.permissions.has(p)){r.status(403).json({error:"Forbidden"});return false;}return true;},
}));
vi.mock("../lib/corporateFoundation.js",()=>({FoundationError:class extends Error{constructor(public status:number){super("Fixture");}}}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({
 rpc:async(n:string,a:any)=>{f.rpc(n,a);return{data:f.data,error:f.error};},
})}));
import router from "../routes/corporateLifecycle.js";
let server:Server,root:string;
const input={expected_version:2,action:"suspend",effective_at:null};
const preview={input:{...input,effective_at:"2026-10-21T12:00:00.123456+00:00"},preview_hash:"a".repeat(64),
 from_state:"active",to_state:"suspended",effective_at:"2026-10-21T12:00:00Z",credit_effect:"preserve",cycle_start:null,
 commercial_cancellations:0,pending_invitations:1,beneficiaries:2,estimated_ai:12,estimated_reveal:4};
const body={input:preview.input,preview_hash:preview.preview_hash};
const result=()=>({id:f.contract,version:3,state:"suspended",change_id:f.change,status:"applied",replayed:false});
const request=(action="",data?:unknown,key=f.key)=>fetch(`${root}/api/admin/corporate-foundation/contracts/${f.contract}/lifecycle${action?`/${action}`:""}`,{
 method:data===undefined?"GET":"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key},
 body:data===undefined?undefined:JSON.stringify(data)});
beforeAll(async()=>{const app=express();app.use(express.json());app.use("/api",router);server=app.listen(0);
 await new Promise<void>(r=>server.once("listening",r));root=`http://127.0.0.1:${(server.address() as any).port}`;});
afterAll(()=>new Promise<void>(r=>server.close(()=>r())));
beforeEach(()=>{f.actor="10000000-0000-4000-8000-000000000001";
 f.permissions=new Set(["admin.crm_companies","finance.read","finance.manage"]);f.rpc.mockClear();f.error=null;
 f.data={state:"active",current_version:2,suspended_at:null,pending:null};});
describe("corporate lifecycle HTTP: fixture-only",()=>{
 it("requires authentication",async()=>{f.actor=null;expect((await request()).status).toBe(401);expect(f.rpc).not.toHaveBeenCalled();});
 it.each(["admin.crm_companies","finance.read"])("requires nominal %s for reading",async(p)=>{
  f.permissions.delete(p);expect((await request()).status).toBe(403);expect(f.rpc).not.toHaveBeenCalled();});
 it("read permission cannot mutate, manage does not imply read",async()=>{
  f.permissions.delete("finance.manage");expect((await request()).status).toBe(200);
  expect((await request("preview",input)).status).toBe(403);
  f.permissions=new Set(["admin.crm_companies","finance.manage"]);expect((await request()).status).toBe(403);});
 it("keeps state private and calls only approved-state reader",async()=>{
  const r=await request();expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toContain("no-store");
  expect(f.rpc).toHaveBeenCalledWith("read_corporate_lifecycle_state",{p_contract_id:f.contract});});
 it("preserves signed timestamps and authenticated actor exactly",async()=>{
  f.data=preview;const r=await request("preview",input);expect(r.status).toBe(200);
  expect(((await r.json()) as typeof preview).input).toEqual(preview.input);
  expect(f.rpc).toHaveBeenCalledWith("manage_corporate_lifecycle",{p_actor_id:f.actor,p_request_id:null,p_contract_id:f.contract,p_action:"preview",p_payload:input});});
 it("forwards the frozen command and idempotency key",async()=>{
  f.data=result();expect((await request("confirm",body)).status).toBe(200);
  expect(f.rpc.mock.calls[0][1]).toMatchObject({p_action:"confirm",p_request_id:f.key,p_payload:body});});
 it("returns an exact replay without a second RPC",async()=>{
  f.data={...result(),replayed:true};expect(((await(await request("confirm",body)).json()) as ReturnType<typeof result>).replayed).toBe(true);
  expect(f.rpc).toHaveBeenCalledTimes(1);});
 it("supports only explicit future cancellation by version and ID",async()=>{
  f.data={...result(),status:"cancelled"};const b={expected_version:3,change_id:f.change};
  expect((await request("cancel",b)).status).toBe(200);expect(f.rpc.mock.calls[0][1]).toMatchObject({p_action:"cancel",p_payload:b});});
 it.each([{...input,actor_id:"forged"},{...input,credits:999},{...input,effective_at:"bad"},{...input,expected_version:"2"},
  {...input,action:"activate"},{...input,action:"resume",plan_id:"executivo"},{...input,expected_version:0}])("rejects malformed or forged input",async(b)=>{
  expect((await request("preview",b)).status).toBe(400);expect(f.rpc).not.toHaveBeenCalled();});
 it("rejects malformed nested confirmation and missing UUID key",async()=>{
  expect((await request("confirm",{...body,input:{...body.input,quota:999}})).status).toBe(400);
  expect((await request("confirm",body,"")).status).toBe(400);expect(f.rpc).not.toHaveBeenCalled();});
 it.each([["22023",400],["42501",403],["P0002",404],["40001",409],["23505",409],["XX000",503]])("maps %s safely",async(code,status)=>{
  f.error={code,message:"sensitive upstream error"};const r=await request("confirm",body);expect(r.status).toBe(status);
  expect(await r.text()).not.toContain("sensitive");});
 it("does not fabricate success for corrupt provider data",async()=>{
  f.data={};expect((await request("confirm",body)).status).toBe(503);});
});
