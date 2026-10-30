import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
const m=vi.hoisted(()=>({authorized:true,signedIn:true,rpc:vi.fn(),queue:vi.fn(),draft:vi.fn()}));
vi.mock("../lib/planCheck.js",()=>({
  resolveUserId:async(_req:any,res:any)=>{if(!m.signedIn){res.status(401).json({error:"Authentication required"});return null;}return "11111111-1111-4111-8111-111111111111";},
  requireAdminPermission:async(_req:any,res:any,_actor:any,key:string)=>{if(key!=="admin.crm"||!m.authorized){res.status(403).json({error:"Permission required"});return false;}return true;},
}));
vi.mock("../lib/customerComms.js",()=>({
  commsDb:()=>({rpc:(...a:any[])=>m.rpc(...a)}),
  createCommsDraft:(...a:any[])=>m.draft(...a),queueCommsDeliveries:(...a:any[])=>m.queue(...a),
  customerHasModule:vi.fn(),
}));
import router from "../routes/customerComms.js";
let server:Server,base:string;
beforeAll(async()=>{
  const app=express();app.use(express.json());app.use(router);
  server=app.listen(0,"127.0.0.1");await new Promise<void>(r=>server.on("listening",r));
  base=`http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(()=>new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve())));
beforeEach(()=>{vi.clearAllMocks();m.authorized=true;m.signedIn=true;m.rpc.mockResolvedValue({data:{enabled:true},error:null});m.queue.mockResolvedValue(undefined);});
const post=(path:string,body:any)=>fetch(`${base}/admin/customer-comms${path}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
describe("Nominal administrative protection",()=>{
  it("requires authentication",async()=>{m.signedIn=false;expect((await post("/enable",{confirmed:true})).status).toBe(401);expect(m.rpc).not.toHaveBeenCalled();});
  it.each(["","/enable","/22222222-2222-4222-8222-222222222222/approve"])("blocks unauthorized writes %s",async path=>{
    m.authorized=false;expect((await post(path,{})).status).toBe(403);expect(m.rpc).not.toHaveBeenCalled();expect(m.draft).not.toHaveBeenCalled();
  });
  it("requires explicit enable confirmation",async()=>{expect((await post("/enable",{})).status).toBe(400);expect(m.rpc).not.toHaveBeenCalled();});
  it("derives actor from authentication, never from body",async()=>{
    await post("/enable",{confirmed:true,p_actor:"attacker"});
    expect(m.rpc).toHaveBeenCalledWith("customer_comms_enable",{p_actor:"11111111-1111-4111-8111-111111111111"});
  });
  it("rejects external links",async()=>{
    expect((await post("",{module:"ai",source_key:"fixture",version:"1",title:"Fixture",body:"Fixture",path:"//external.test"})).status).toBe(400);
    expect(m.draft).not.toHaveBeenCalled();
  });
});
describe("Reviewed release approval",()=>{
  const path="/22222222-2222-4222-8222-222222222222/approve";
  const body={preview_id:"33333333-3333-4333-8333-333333333333",confirmation_count:1,confirmed:true};
  it("rejects missing confirmation",async()=>{expect((await post(path,{...body,confirmed:false})).status).toBe(400);expect(m.queue).not.toHaveBeenCalled();});
  it("returns conflict for stale or rejected previews, without enqueue",async()=>{
    m.rpc.mockResolvedValue({data:null,error:{code:"40001"}});
    expect((await post(path,body)).status).toBe(409);expect(m.queue).not.toHaveBeenCalled();
  });
  it("preserves durable approval when queue recovery is temporarily unavailable",async()=>{
    m.rpc.mockResolvedValue({data:{release_id:"fixture",status:"approved",queued:1},error:null});
    m.queue.mockRejectedValue(new Error("mock-only queue failure"));
    const result=await post(path,body);expect(result.status).toBe(200);
    expect((await result.json() as {status:string}).status).toBe("approved");
  });
});
