// Pure web/native store regression. No UI, HTTP, database, credentials or storage.
import assert from "node:assert/strict";
const paths=["../../artifacts/web/src/services/corporateAccessStore.ts",
  "../../artifacts/ibhub/services/corporateAccessStore.ts"];
let assertions=0;
const check=(value,message)=>{assert.ok(value,message);assertions++;};
const original=Date.now;let now=Date.now();
Date.now=()=>now;
try{
  for(const path of paths){
    const s=await import(new URL(path,import.meta.url));
    const membership={
      contract_id:"00000000-0000-4000-8000-000000000001",company_name:"Fixture Company",
      plan_id:"empresa",plan_name:"Exclusive",features:["mercado:idealbi","admin.finance","__all__"],
      seat_number:1,cycle_start:new Date(now-1000).toISOString(),expires_at:new Date(now+600000).toISOString(),
      ai:{id:"ai",credits_remaining:7,credits_total:10},reveal:{id:"reveal",credits_remaining:2,credits_total:5},
    };
    s.resetCorporateStore("fixture-user");
    check(s.getCorporateMembership()===null,"No access before server confirmation");
    await s.refreshCorporateWith("fixture-user",async()=>({membership}));
    check(s.hasCorporateFeature("mercado:idealbi"),"Plan feature inherited additively");
    check(!s.hasCorporateFeature("admin.finance")&&!s.hasCorporateFeature("__all__"),"No administrative escalation");
    check(s.getCorporateMembership().ai.credits_remaining===7,"Separate server balance preserved");
    await s.refreshCorporateWith("fixture-user",async()=>{throw {status:503};});
    check(s.getCorporateSnapshot().unavailable,"Unavailable distinguished from no contract");
    now+=181000;
    check(s.getCorporateMembership()===null,"Unavailable cache cannot grant indefinitely");
    await s.refreshCorporateWith("fixture-user",async()=>({membership:{...membership,expires_at:new Date(now-1000).toISOString()}}));
    check(s.getCorporateMembership()===null,"Expired contract denies inheritance");
    let finish;
    const pending=s.refreshCorporateWith("fixture-user",()=>new Promise(resolve=>{finish=resolve;}));
    s.resetCorporateStore("different-user");finish({membership});await pending;
    check(s.getCorporateSnapshot().userId==="different-user"&&s.getCorporateMembership()===null,"Late response cannot cross accounts");
    await s.refreshCorporateWith("different-user",async()=>({membership:{...membership,expires_at:new Date(now+600000).toISOString()}}));
    await s.refreshCorporateWith("different-user",async()=>{throw {status:403};});
    check(s.getCorporateMembership()===null,"Explicit authorization denial clears cache");
    s.resetCorporateStore(null);
    check(s.getCorporateSnapshot().membership===null&&s.getCorporateMembership()===null,"Logout clears corporate state");
  }
  console.log(`Corporate access stores: ${assertions} assertions passed across web and native; no network.`);
}finally{Date.now=original;}
