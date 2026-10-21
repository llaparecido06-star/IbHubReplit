import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const f=vi.hoisted(()=>({
  actor:"00000000-0000-4000-8000-000000000001", contract:"00000000-0000-4000-8000-000000000002",
  key:"00000000-0000-4000-8000-000000000003", permissions:new Set<string>(),
  rpc:vi.fn(),error:null as {code:string;message?:string}|null,membership:null as any,
  malformed:false,known:true,replayed:false,
}));
vi.mock("../lib/planCheck.js",()=>({
  resolveUserId:async(req:any,res:any)=>{
    if(req.header("Authorization")!=="Bearer fixture"){res.status(401).json({error:"Unauthorized"});return null;}
    return f.actor;
  },
  requireAdminPermission:async(_req:any,res:any,_actor:string,p:string)=>{
    if(!f.permissions.has(p)){res.status(403).json({error:"Forbidden"});return false;}return true;
  },
}));
vi.mock("../lib/corporateFoundation.js",()=>({
  FoundationError:class extends Error {constructor(public status:number){super("Corporate unavailable");}},
}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({
  rpc:async(name:string,args:any)=>{
    f.rpc(name,args);
    if(f.error)return{data:null,error:f.error};
    return{data:f.malformed?{state:"active"}:name==="read_corporate_access"?f.membership:{
      id:f.contract,version:3,state:"active",replayed:f.replayed,
    },error:null};
  },
  from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({
    data:f.known?{id:f.contract}:null,error:f.error,
  })})})}),
})}));
import router from "../routes/corporateActivation.js";
import { selectedCorporateAccess } from "../lib/corporateAccess.js";
const app=express();app.use(express.json(),router);
const path=()=>`/admin/corporate-foundation/contracts/${f.contract}/activate`;
const post=(body:object={expected_version:2},key=f.key)=>request(app).post(path())
  .set("Authorization","Bearer fixture").set("Idempotency-Key",key).send(body);
beforeEach(()=>{
  f.permissions=new Set(["admin.crm_companies","finance.manage"]);f.error=null;f.rpc.mockClear();
  f.malformed=false;f.known=true;f.replayed=false;
  f.membership={
    contract_id:f.contract,company_name:"Fixture Company",plan_id:"empresa",plan_name:"Exclusive",
    features:["mercado:idealbi","mercado:apresentacoes"],seat_number:1,
    cycle_start:"2026-10-01T00:00:00Z",expires_at:"2026-11-01T00:00:00Z",
    ai:{id:f.key,credits_remaining:7,credits_total:10},reveal:{id:f.key,credits_remaining:2,credits_total:5},
  };
});
describe("Corporate activation HTTP without real accounts or providers",()=>{
  it("requires authentication",async()=>{
    expect((await request(app).post(path()).send({expected_version:2})).status).toBe(401);
    expect((await request(app).get("/corporate-access")).status).toBe(401);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each([["finance.read"],["finance.manage"],["admin.crm_companies","finance.read"]])(
    "does not infer nominal management from %s",async(...permissions)=>{
      f.permissions=new Set(permissions as string[]);
      expect((await post()).status).toBe(403);expect(f.rpc).not.toHaveBeenCalled();
    });
  it("passes only authenticated actor, version and frozen request identity",async()=>{
    const result=await post();expect(result.status).toBe(200);
    expect(result.body).toMatchObject({state:"active",version:3,replayed:false});
    expect(f.rpc).toHaveBeenCalledWith("activate_corporate_contract",{
      p_actor_id:f.actor,p_request_id:f.key,p_contract_id:f.contract,p_expected_version:2,
    });
    expect(result.headers["cache-control"]).toBe("no-store");
    f.replayed=true;expect((await post()).body.replayed).toBe(true);
  });
  it.each([{expected_version:0},{expected_version:"2"},{expected_version:2,plan_id:"executivo"},
    {expected_version:2,user_id:"forged"},{expected_version:2,credits:999}])("rejects caller-owned financial fields %j",async body=>{
    expect((await post(body)).status).toBe(400);expect(f.rpc).not.toHaveBeenCalled();
  });
  it("requires a valid UUID request identity",async()=>{
    expect((await post({expected_version:2},"new-key")).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each([["40001",409],["42501",403],["P0002",404],["23505",409],["57014",503]] as const)(
    "maps DB %s without leaking provider details",async(code,status)=>{
      f.error={code,message:"private contact / credential must not appear"};
      const result=await post();expect(result.status).toBe(status);
      expect(JSON.stringify(result.body)).not.toContain("private contact");
    });
  it("fails closed on malformed activation result",async()=>{
    f.malformed=true;expect((await post()).status).toBe(503);
  });
  it("returns own membership with separated credit kinds and no financial fields",async()=>{
    const result=await request(app).get("/corporate-access").set("Authorization","Bearer fixture");
    expect(result.status).toBe(200);expect(result.body.membership.ai.credits_remaining).toBe(7);
    expect(f.rpc).toHaveBeenCalledWith("read_corporate_access",{p_actor_id:f.actor,p_contract_id:null});
    expect(result.headers["cache-control"]).toBe("no-store");
  });
  it("no membership is different from unavailable",async()=>{
    f.membership=null;
    expect((await request(app).get("/corporate-access").set("Authorization","Bearer fixture")).body).toEqual({membership:null});
    f.error={code:"57014"};
    expect((await request(app).get("/corporate-access").set("Authorization","Bearer fixture")).status).toBe(503);
  });
  it("does not accept another user's identity in the query",async()=>{
    expect((await request(app).get("/corporate-access?user_id=someone").set("Authorization","Bearer fixture")).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("resolves an explicit corporate selection using the authenticated owner only",async()=>{
    expect((await selectedCorporateAccess({header:()=>f.contract} as any,f.actor))?.contract_id).toBe(f.contract);
    expect(f.rpc).toHaveBeenCalledWith("read_corporate_access",{p_actor_id:f.actor,p_contract_id:f.contract});
  });
  it("known but denied/unavailable corporate wallet never falls back to personal",async()=>{
    f.error={code:"42501"};await expect(selectedCorporateAccess({header:()=>f.contract} as any,f.actor)).rejects.toMatchObject({status:503});
    expect(f.rpc).not.toHaveBeenCalled();
    f.error=null;f.membership=null;
    await expect(selectedCorporateAccess({header:()=>f.contract} as any,f.actor)).rejects.toMatchObject({status:503});
  });
  it("preserves the separate legacy namespace",async()=>{
    f.known=false;expect(await selectedCorporateAccess({header:()=>f.contract} as any,f.actor)).toBeNull();
    expect(f.rpc).not.toHaveBeenCalled();
  });
});
