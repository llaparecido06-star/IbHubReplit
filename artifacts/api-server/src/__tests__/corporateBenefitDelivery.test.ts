import {beforeEach,describe,expect,it,vi} from "vitest";
const f=vi.hoisted(()=>({
  user:"00000000-0000-4000-8000-000000000001",request:"00000000-0000-4000-8000-000000000002",
  found:true,verified:true,error:false,lang:"pt",event:"removed",mail:vi.fn(),expo:vi.fn(),web:vi.fn(),
}));
vi.mock("../lib/config.js",()=>({config:{EXPO_PUBLIC_SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture"}}));
vi.mock("../lib/brevo.js",()=>({getBrevoClient:()=>({transactionalEmails:{sendTransacEmail:f.mail}}),BREVO_SENDER:{email:"sender@example.invalid"}}));
vi.mock("../lib/pushUtils.js",()=>({directDeliverPushToUser:(...args:unknown[])=>f.expo(...args)}));
vi.mock("../lib/webPushUtils.js",()=>({directDeliverWebPushToUser:(...args:unknown[])=>f.web(...args)}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({
  auth:{admin:{getUserById:async()=>({data:{user:{email:"recipient@example.invalid",email_confirmed_at:f.verified?"2026-01-01":null}},error:null})}},
  from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({
    data:table==="profiles"?{lang:f.lang}:f.found?{request_id:f.request,user_id:f.user,event:f.event}:null,
    error:f.error?{code:"outage"}:null,
  })};return q;},
})}));
import {corporateBenefitHandler} from "../lib/corporateBenefitDelivery.js";
import {corporateBenefitCopy} from "../lib/corporateBenefitCopy.js";
import type {ArtifactJob} from "../lib/artifactQueue.js";
const job=(extra={})=>({payload:{request_id:f.request,user_id:f.user,event:f.event,...extra}} as ArtifactJob);
describe("Corporate change delivery — no real sends",()=>{
  beforeEach(()=>{f.found=true;f.verified=true;f.error=false;f.lang="pt";f.event="removed";vi.clearAllMocks();});
  it("sends only to verified server-resolved email",async()=>{
    await corporateBenefitHandler("email")(job());expect(f.mail).toHaveBeenCalledWith(expect.objectContaining({to:[{email:"recipient@example.invalid"}]}));
  });
  it("targets the affected user, not the administrator",async()=>{
    await corporateBenefitHandler("expo")(job());expect(f.expo.mock.calls[0][0]).toBe(f.user);
    await corporateBenefitHandler("web")(job());expect(f.web.mock.calls[0][0]).toBe(f.user);
    expect(f.web.mock.calls[0][1].url).toBe("/minha-conta");
  });
  it("ignores a fabricated notice without transactional target",async()=>{f.found=false;await corporateBenefitHandler("email")(job());expect(f.mail).not.toHaveBeenCalled();});
  it("does not send to an unverified email",async()=>{f.verified=false;await corporateBenefitHandler("email")(job());expect(f.mail).not.toHaveBeenCalled();});
  it("rejects caller-controlled mailbox/language",async()=>{await expect(corporateBenefitHandler("email")(job({email:"forged@example.invalid"}))).rejects.toThrow("Malformed");});
  it("retries unavailable state, never treating it as no target",async()=>{f.error=true;await expect(corporateBenefitHandler("email")(job())).rejects.toThrow("unavailable");});
  it("sanitizes provider errors before queue persistence",async()=>{
    f.mail.mockRejectedValueOnce(new Error("recipient@example.invalid credential-value"));
    await expect(corporateBenefitHandler("email")(job())).rejects.toThrow(/^Corporate benefit delivery unavailable$/);
  });
  it.each(["pt","en","es","fr","it"])("uses persisted recipient locale %s for all topics",async lang=>{
    f.lang=lang;await corporateBenefitHandler("email")(job());
    expect(f.mail.mock.calls[0][0].subject).toBe(corporateBenefitCopy(lang,"removed").title);
    for(const event of ["removed","assigned","balance_changed"] as const){
      const c=corporateBenefitCopy(lang,event);expect(c.title.length).toBeGreaterThan(10);expect(c.body.length).toBeGreaterThan(100);
    }
  });
  it.each(["suspended","resumed","ended"] as const)("delivers %s through email and both push channels in all locales",async event=>{
    f.event=event;
    const titles=new Set<string>();
    for(const lang of ["pt","en","es","fr","it"]){
      f.lang=lang;
      await corporateBenefitHandler("email")(job());
      await corporateBenefitHandler("expo")(job());
      await corporateBenefitHandler("web")(job());
      const copy=corporateBenefitCopy(lang,event);
      titles.add(copy.title);
      expect(f.mail.mock.lastCall?.[0].subject).toBe(copy.title);
      expect(f.expo.mock.lastCall?.[0]).toBe(f.user);
      expect(f.web.mock.lastCall?.[0]).toBe(f.user);
      expect(copy.body).not.toContain("undefined");
    }
    expect(titles.size).toBe(5);
    expect(f.mail).toHaveBeenCalledTimes(5);
  });
});
