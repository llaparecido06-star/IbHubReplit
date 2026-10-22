import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({})}));
vi.mock("../lib/planCheck.js",()=>({resolveUserIdOptional:vi.fn(),requireAdminPermission:vi.fn()}));
import { createRetailCoverageRouter } from "../routes/retailCoverage.js";

let calls:any[],failTable:string|null,rows:Record<string,any[]>;
const monthly=(month:string,code="7890000000001",extra={})=>({
  ANO:2026,"MÊS":month,"Código Barras SKU":code,"Nome SKU":"VINHO GARRAFA 750ML","Marca SKU":"MARCA",
  EMPRESA:"PRODUTOR",ORIGEM:"PAIS","TAM. EMBALAGEM (ML)":750,CATEGORIA:"VINHO",TIPO:"TINTO",...extra,
});
const db={from(table:string){
  const call:any={table,columns:null,filters:[],orders:[],offset:0,end:999};
  calls.push(call);
  const q:any={
    select(columns:string){call.columns=columns;return q;},
    order(column:string){call.orders.push(column);return q;},
    eq(column:string,value:any){call.filters.push([column,[value]]);return q;},
    in(column:string,values:any[]){call.filters.push([column,values]);return q;},
    range(start:number,end:number){call.offset=start;call.end=end;return q;},
    abortSignal(signal:AbortSignal){signal.throwIfAborted();return q;},
    then(resolve:any){return Promise.resolve({data:(rows[table]??[]).filter(row=>
      call.filters.every(([column,values]:any)=>values.map(String).includes(String(row[column]))))
      .slice(call.offset,call.end+1),error:failTable===table?{message:"private backend diagnostic"}:null}).then(resolve);},
  };
  return q;
}};
function app(user:string|null="admin",allowed=true){
  const app=express();
  app.use((_req,res,next)=>{res.vary("Origin");next();});
  app.use(createRetailCoverageRouter({db,resolveUser:async()=>user,authorize:async(_req,res,_id,permission)=>{
    expect(permission).toBe("admin.market_ai_audit");
    if(!allowed)res.status(403).json({error:"Forbidden"});
    return allowed;
  }}));
  return app;
}
beforeEach(()=>{calls=[];failTable=null;rows={
  market_brasil_retail:[],market_ai_brasil_retail_mensal:[monthly("SETEMBRO"),monthly("OUTUBRO"),monthly("OUTUBRO","BAD")],
};});
describe("Protected, read-only Retail diagnostic HTTP",()=>{
  it.each([[null,true,401],["reader",false,403]] as const)("denies caller %s without reading product tables",async(user,allowed,status)=>{
    const result=await request(app(user,allowed)).get("/market-ai/admin/retail-coverage");
    expect(result.status).toBe(status);expect(calls).toHaveLength(0);
    expect(result.headers["cache-control"]).toBe("private, no-store");
  });
  it.each(["dataset=other","period=2026-13","baseline=foo","period=2026-09%27OR%271"])("rejects invalid selection %s before reading",async(query)=>{
    const result=await request(app()).get(`/market-ai/admin/retail-coverage?${query}`);
    expect(result.status).toBe(400);expect(calls).toHaveLength(0);
  });
  it("returns complete monthly snapshots, a comparable baseline and signed count changes",async()=>{
    const result=await request(app()).get("/market-ai/admin/retail-coverage?dataset=monthly");
    expect(result.status).toBe(200);expect(result.body.readOnly).toBe(true);
    expect(result.body.availablePeriods).toEqual(["2026-10","2026-09"]);
    expect(result.body.comparisons[0]).toMatchObject({status:"comparable",
      snapshotId:"monthly:MENSAL:2026-10",baselineId:"monthly:MENSAL:2026-09"});
    expect(result.body.comparisons[0].changes.find((c:any)=>c.metric==="unvalidatedCodeRows")).toMatchObject({delta:1});
    expect(calls.every(call=>call.table==="market_ai_brasil_retail_mensal")).toBe(true);
    expect(calls.some(call=>/PREÇO|GARRAFAS|FATURAMENTO/.test(call.columns))).toBe(false);
    expect(result.headers.vary).toContain("Authorization");
    expect(result.headers.vary).toContain("Origin");
  });
  it("does not substitute consolidated data when no monthly baseline exists",async()=>{
    rows.market_ai_brasil_retail_mensal=[monthly("SETEMBRO")];
    const result=await request(app()).get("/market-ai/admin/retail-coverage?dataset=monthly");
    expect(result.body.comparisons[0]).toMatchObject({status:"no_baseline",baselineId:null,changes:[]});
    expect(result.body.snapshots).toHaveLength(1);
    expect(calls.some(call=>call.table==="market_brasil_retail")).toBe(false);
  });
  it("does not estimate missing, future or same-period baselines",async()=>{
    for(const baseline of ["2026-08","2026-10","2026-11"]){
      const result=await request(app()).get(`/market-ai/admin/retail-coverage?dataset=monthly&period=2026-10&baseline=${baseline}`);
      expect(result.body.comparisons[0]).toMatchObject({status:"incompatible",changes:[]});
    }
  });
  it("keeps failures separate from an empty source and does not expose provider error text",async()=>{
    failTable="market_ai_brasil_retail_mensal";
    const result=await request(app()).get("/market-ai/admin/retail-coverage");
    expect(result.status).toBe(200);
    const failed=result.body.snapshots.find((s:any)=>s.dataset==="monthly");
    expect(failed).toMatchObject({complete:false,counts:{},fingerprint:null});
    expect(result.body.comparisons.find((c:any)=>c.snapshotId===failed.id)).toMatchObject({status:"incompatible",changes:[]});
    expect(JSON.stringify(result.body)).not.toContain("private backend");
  });
  it("does not manufacture a period from malformed source dates",async()=>{
    rows.market_ai_brasil_retail_mensal=[monthly("SEM MES")];
    const result=await request(app()).get("/market-ai/admin/retail-coverage?dataset=monthly");
    expect(result.body.availablePeriods).toEqual([]);
    expect(result.body.snapshots[0].complete).toBe(false);
  });
  it("serves only a GET and cannot mutate or publish an admission",async()=>{
    for(const method of ["post","put","delete","patch"] as const){
      const result=await request(app())[method]("/market-ai/admin/retail-coverage").send({plan:"paid",credits:100,verified:true});
      expect(result.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });
});
