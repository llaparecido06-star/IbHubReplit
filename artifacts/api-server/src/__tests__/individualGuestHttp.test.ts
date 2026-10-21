import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
const f = vi.hoisted(() => ({
  actor: "00000000-0000-4000-8000-000000000001",
  owner: "00000000-0000-4000-8000-000000000002",
  agreement: "00000000-0000-4000-8000-000000000003",
  allowed: new Set(["admin.crm_companies", "finance.manage"]),
  rpc: vi.fn(), provider: vi.fn(), dbError: false, rpcError: null as null | { code: string },
  tables: {} as Record<string, any[]>,
  sessions: vi.fn(), lines: vi.fn(), intent: vi.fn(),
  reads: [] as string[],
}));
vi.mock("stripe",()=>({default:class {
  checkout={sessions:{list:(...a:unknown[])=>f.sessions(...a),listLineItems:(...a:unknown[])=>f.lines(...a)}};
  paymentIntents={retrieve:(...a:unknown[])=>f.intent(...a)};
}}));
vi.mock("../lib/planCheck.js", () => ({
  resolveUserId: async (req: any,res: any) => {
    if(req.get("Authorization")!=="Bearer fixture") { res.status(401).end(); return null; }
    return f.actor;
  },
  requireAdminPermission: async (_req: any,res: any,_actor: string,key: string) => {
    if(!f.allowed.has(key)) { res.status(403).end(); return false; } return true;
  },
}));
vi.mock("../lib/revenuecatClient.js",()=>({fetchRevenueCatSubscriber:(...args: unknown[])=>f.provider(...args)}));
vi.mock("../lib/supabase.js",()=>({
  createSupabaseClient:()=>({
    rpc: async (name: string,args: any)=>{
      f.rpc(name,args);
      if(f.rpcError) return {data:null,error:f.rpcError};
      if(name==="refresh_individual_guest_proof") return {data:null,error:null};
      if(args.p_action==="program") return {data:{enabled:args.p_payload.enabled,
        opened_at:f.tables.individual_guest_program[0].opened_at,replayed:false},error:null};
      if(args.p_action==="self_authorize") f.tables.individual_guest_agreements.push({
        id:f.agreement,owner_user_id:f.actor,guest_user_id:null,state:"ready",version:2,
        eligibility_source:"new_individual",invitation_expires_at:null,access_until:args.p_proof.access_until,
      });
      return {data:{id:f.agreement,state:args.p_action==="accept"?"active":"ready",version:2,replayed:false},error:null};
    },
    from(table: string){
      f.reads.push(table);
      let rows=[...(f.tables[table]??[])];
      const result=(single=false)=>({data:f.dbError?null:single?(rows[0]??null):rows,error:f.dbError?{code:"timeout"}:null});
      const q:any={
        select:()=>q,
        eq:(key:string,value:unknown)=>{rows=rows.filter(row=>row[key]===value);return q;},
        in:(key:string,values:unknown[])=>{rows=rows.filter(row=>values.includes(row[key]));return q;},
        or:(filter:string)=>{const actor=filter.split(".").at(-1);rows=rows.filter(row=>row.owner_user_id===actor||row.guest_user_id===actor);return q;},
        maybeSingle:async()=>result(true),single:async()=>result(true),then:(resolve:any)=>resolve(result()),
      };return q;
    },
  }),
}));
import router from "../routes/individualGuest.js";
const app=express();app.use(express.json(),router);
const post=(path:string,body:object,key=randomUUID())=>request(app).post(path).set("Authorization","Bearer fixture").set("Idempotency-Key",key).send(body);
const get=(path:string)=>request(app).get(path).set("Authorization","Bearer fixture");
beforeEach(()=>{
  f.reads=[];
  vi.stubEnv("STRIPE_SECRET_KEY","sk_fixture_not_a_secret");
  f.actor="00000000-0000-4000-8000-000000000001";
  f.allowed=new Set(["admin.crm_companies","finance.manage"]);
  f.rpc.mockClear();f.provider.mockReset();f.dbError=false;f.rpcError=null;
  f.sessions.mockReset();f.lines.mockReset();f.intent.mockReset();
  f.tables={
    individual_guest_program:[{enabled:true,opened_at:new Date(Date.now()-600_000).toISOString()}],
    profiles:[{id:f.owner,username:"owner_fixture",plan:"executivo",stripe_subscription_id:`rc:${f.owner}`,stripe_subscription_status:"active"},
      {id:f.actor,username:"guest_fixture",plan:"gratuito"}],
    individual_guest_agreements:[{id:f.agreement,owner_user_id:f.owner,guest_user_id:f.actor,
      eligibility_source:"new_individual",state:"pending",version:1,
      invitation_expires_at:new Date(Date.now()+86400000).toISOString(),access_until:new Date(Date.now()+86400000).toISOString()}],
    access_foundation_events:[],plans:[{id:"executivo",features:["mercado:idealbi","mercado:apresentacoes","admin.crm_companies","__all__"]}],
  };
  const cycleEnd = new Date(); cycleEnd.setUTCMonth(cycleEnd.getUTCMonth()+1);
  f.provider.mockResolvedValue({ok:true,json:async()=>({
    request_date_ms:Date.now(),subscriber:{
      entitlements:{business:{product_identifier:"fixture_enterprise",expires_date:cycleEnd.toISOString()}},
      subscriptions:{fixture_enterprise:{is_sandbox:false,store:"app_store",
        purchase_date:new Date(Date.now()-300_000).toISOString(),
        original_purchase_date:new Date(Date.now()-300_000).toISOString(),expires_date:cycleEnd.toISOString()}},
    },
  })});
});
afterEach(()=>vi.unstubAllEnvs());
describe("individual guest authenticated HTTP contract",()=>{
  it("does not query new agreement fields or providers while the program is dormant",async()=>{
    f.tables.individual_guest_program[0].enabled=false;
    const response=await get("/individual-guest/status");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({program_enabled:false,owned:null,incoming:[],shared:null,features:[]});
    expect(f.reads).not.toContain("individual_guest_agreements");
    expect(f.rpc).not.toHaveBeenCalled();expect(f.provider).not.toHaveBeenCalled();
  });
  it("allows a nominal administrator to pause only the program without touching providers or quotas",async()=>{
    const response=await post("/admin/individual-guest/program",{enabled:false});
    expect(response.status).toBe(200);expect(response.body.enabled).toBe(false);
    expect(f.rpc).toHaveBeenCalledTimes(1);
    expect(f.rpc).toHaveBeenCalledWith("manage_individual_guest",expect.objectContaining({p_action:"program",p_payload:{enabled:false}}));
    expect(f.provider).not.toHaveBeenCalled();
  });
  it("requires session, UUID idempotency, version and strict payload; never trusts a caller plan",async()=>{
    expect((await request(app).get("/individual-guest/status")).status).toBe(401);
    expect((await request(app).post(`/individual-guest/${f.agreement}/accept`).set("Authorization","Bearer fixture").send({expected_version:1})).status).toBe(400);
    expect((await post(`/individual-guest/${f.agreement}/accept`,{expected_version:1,plan:"executivo"})).status).toBe(400);
    expect((await post(`/individual-guest/${f.agreement}/accept`,{expected_version:0})).status).toBe(400);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("shows only the authenticated guest invitation; does not send email or activate",async()=>{
    const response=await get("/individual-guest/status");
    expect(response.status).toBe(200);expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body.incoming).toEqual([expect.objectContaining({id:f.agreement,owner_username:"owner_fixture"})]);
    expect(response.body.shared).toBeNull();expect(response.body.owned).toBeNull();
    expect(f.rpc).not.toHaveBeenCalled();expect(f.provider).not.toHaveBeenCalled();
    f.actor="00000000-0000-4000-8000-000000000099";
    expect((await get("/individual-guest/status")).body.incoming).toEqual([]);
  });
  it("confirms provider before accept and persists only server-derived entitlement",async()=>{
    const response=await post(`/individual-guest/${f.agreement}/accept`,{expected_version:1});
    expect(response.status).toBe(200);expect(f.provider).toHaveBeenCalledWith(f.owner);
    expect(f.rpc).toHaveBeenCalledWith("manage_individual_guest",expect.objectContaining({
      p_actor_id:f.actor,p_agreement_id:f.agreement,p_action:"accept",
      p_payload:{expected_version:1},p_proof:expect.objectContaining({provider:"revenuecat",plan_id:"executivo"}),
    }));
  });
  it.each([502,"timeout"])("does not activate/debit/fallback on provider %s",async(failure)=>{
    if(failure===502) f.provider.mockResolvedValue({ok:false,status:502});
    else f.provider.mockRejectedValue(new Error("fixture timeout"));
    const response=await post(`/individual-guest/${f.agreement}/accept`,{expected_version:1});
    expect(response.status).toBe(503);expect(response.body.code).toBe("GUEST_UNAVAILABLE");
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("preserves idempotent recovery without requiring a new provider purchase",async()=>{
    const key=randomUUID(),payload={expected_version:1};
    f.tables.access_foundation_events.push({request_id:key,actor_id:f.actor,entity_kind:"guest",
      request:{action:"accept",agreement_id:f.agreement,payload},result:{id:f.agreement,state:"active",version:2}});
    f.provider.mockRejectedValue(new Error("provider unavailable"));
    expect((await post(`/individual-guest/${f.agreement}/accept`,payload,key)).status).toBe(200);
    expect(f.provider).not.toHaveBeenCalled();
    expect(f.rpc).toHaveBeenCalledWith("manage_individual_guest",expect.objectContaining({p_request_id:key,p_proof:null}));
  });
  it.each(["admin.crm_companies","finance.manage"])("requires nominal %s for authorization and launch",async(permission)=>{
    f.allowed.delete(permission);
    expect((await get("/admin/individual-guest/program")).status).toBe(403);
    expect((await post("/admin/individual-guest/program",{enabled:true})).status).toBe(403);
    expect((await post("/admin/individual-guest/authorize",{owner_user_id:f.owner,eligibility_source:"new_individual",source_reference:"fixture"})).status).toBe(403);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("never automatically authorizes a legacy paid purchase or a courtesy",async()=>{
    f.actor=f.owner;f.tables.individual_guest_agreements=[];
    f.tables.individual_guest_program[0].opened_at=new Date(Date.now()+60_000).toISOString();
    expect((await get("/individual-guest/status")).status).toBe(200);expect(f.rpc).not.toHaveBeenCalled();
    f.tables.profiles[0].stripe_subscription_status=null;
    f.tables.profiles[0].courtesy_until=new Date(Date.now()+86400000).toISOString();
    expect((await get("/individual-guest/status")).body.owned).toBeNull();expect(f.rpc).not.toHaveBeenCalled();
  });
  it("requires explicit administration for courtesy and verifies its validity",async()=>{
    f.tables.profiles[0].courtesy_until=new Date(Date.now()+86400000).toISOString();
    const response=await post("/admin/individual-guest/authorize",{
      owner_user_id:f.owner,eligibility_source:"courtesy_explicit",source_reference:"fixture courtesy authorization",
    });
    expect(response.status).toBe(200);expect(f.provider).not.toHaveBeenCalled();
    expect(f.rpc).toHaveBeenCalledWith("manage_individual_guest",expect.objectContaining({p_proof:expect.objectContaining({provider:"courtesy"})}));
  });
  it("includes the empty slot automatically for a genuinely new paid purchase, never credits",async()=>{
    f.actor=f.owner;f.tables.individual_guest_agreements=[];
    const response=await get("/individual-guest/status");
    expect(response.status).toBe(200);expect(response.body.owned.state).toBe("ready");
    expect(f.rpc).toHaveBeenCalledWith("manage_individual_guest",expect.objectContaining({
      p_action:"self_authorize",p_actor_id:f.owner,p_proof:expect.objectContaining({provider:"revenuecat"}),
    }));
    expect(f.rpc.mock.calls.every(([name])=>name==="manage_individual_guest")).toBe(true);
  });
  it("verifies a new prepaid annual purchase with catalog, customer and unrefunded charge",async()=>{
    Object.assign(f.tables.profiles[0],{stripe_subscription_id:null,stripe_subscription_status:null,
      stripe_customer_id:"cus_fixture",annual_plan:"executivo",annual_plan_expires_at:new Date(Date.now()+86400000).toISOString()});
    f.tables.plans[0].stripe_price_id_annual_onetime="price_fixture_annual";
    f.sessions.mockResolvedValue({data:[{id:"cs_fixture",created:Math.floor((Date.now()-300_000)/1000),
      mode:"payment",payment_status:"paid",status:"complete",livemode:true,payment_intent:"pi_fixture",
      metadata:{supabase_user_id:f.owner,plan:"executivo",annual_mode:"onetime"}}],has_more:false});
    f.lines.mockResolvedValue({data:[{quantity:1,price:{id:"price_fixture_annual"}}],has_more:false});
    f.intent.mockResolvedValue({status:"succeeded",amount_received:100,
      latest_charge:{refunded:false,amount_refunded:0,disputed:false}});
    const body={owner_user_id:f.owner,eligibility_source:"new_individual",source_reference:"annual fixture"};
    expect((await post("/admin/individual-guest/authorize",body)).status).toBe(200);
    expect(f.provider).not.toHaveBeenCalled();
    expect(f.rpc).toHaveBeenCalledWith("manage_individual_guest",expect.objectContaining({
      p_proof:expect.objectContaining({provider:"stripe",purchase_type:"annual_onetime",purchase_reference:"cs_fixture"}),
    }));
    f.rpc.mockClear();f.intent.mockResolvedValue({status:"succeeded",amount_received:100,
      latest_charge:{refunded:true,amount_refunded:100,disputed:false}});
    expect((await post("/admin/individual-guest/authorize",body)).status).toBe(403);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("inherits actual base features, never admin identity or private grants",async()=>{
    f.tables.individual_guest_agreements[0].state="active";
    const response=await get("/individual-guest/status");
    expect(response.status).toBe(200);expect(response.body.shared.version).toBe(1);
    expect(response.body.features).toEqual(["mercado:idealbi","mercado:apresentacoes"]);
    expect(response.body.shared.is_admin).toBeUndefined();
  });
  it("reports confirmed expiration separately from provider unavailability",async()=>{
    f.tables.individual_guest_agreements[0].state="active";
    f.tables.profiles[0].stripe_subscription_status="canceled";
    expect((await get("/individual-guest/status")).body.shared).toBeNull();
    f.tables.profiles[0].stripe_subscription_status="active";f.provider.mockRejectedValue(new Error("timeout"));
    expect((await get("/individual-guest/status")).status).toBe(503);
  });
  it("returns conflict on concurrent mutation, never leaks private database diagnostics",async()=>{
    f.rpcError={code:"40001"};
    const response=await post(`/individual-guest/${f.agreement}/decline`,{expected_version:1});
    expect(response.status).toBe(409);expect(f.provider).not.toHaveBeenCalled();
    expect(response.text).not.toContain("40001");
  });
});
