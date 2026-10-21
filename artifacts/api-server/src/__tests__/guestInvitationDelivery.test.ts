import {beforeEach,describe,expect,it,vi} from "vitest";
const f=vi.hoisted(()=>({
  agreement:"00000000-0000-4000-8000-000000000001",guest:"00000000-0000-4000-8000-000000000002",
  state:"pending",version:3,lang:"pt",enabled:true,dbError:false,checks:0,staleOnSecond:false,
  expires:"",access:"",recipient:"",verified:true,
  mail:vi.fn(),expo:vi.fn(),web:vi.fn(),rpc:vi.fn(),
}));
vi.mock("../lib/config.js",()=>({config:{EXPO_PUBLIC_SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture"}}));
vi.mock("../lib/brevo.js",()=>({getBrevoClient:()=>({transactionalEmails:{sendTransacEmail:f.mail}}),BREVO_SENDER:{email:"sender@example.invalid",name:"ibhub"}}));
vi.mock("../lib/pushUtils.js",()=>({directDeliverPushToUser:(...args:unknown[])=>f.expo(...args)}));
vi.mock("../lib/webPushUtils.js",()=>({directDeliverWebPushToUser:(...args:unknown[])=>f.web(...args)}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({
  rpc:f.rpc,
  auth:{admin:{getUserById:async()=>({data:{user:{email:"fixture@example.invalid",email_confirmed_at:f.verified?"2026-01-01":null}},error:null})}},
  from:(table:string)=>{
    const result=()=>{
      let data:unknown;
      if(table==="individual_guest_agreements") {
        f.checks++;
        data={state:f.staleOnSecond&&f.checks>1?"ready":f.state,version:f.version,guest_user_id:f.recipient,
          invitation_expires_at:f.expires,access_until:f.access};
      } else data=table==="profiles"?{lang:f.lang}:{enabled:f.enabled};
      return {data,error:f.dbError?new Error("fixture outage"):null};
    };
    const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>result(),single:async()=>result()};
    return q;
  },
})}));
import {guestInvitationHandler} from "../lib/guestInvitationDelivery.js";
import {guestInvitationCopy,guestInvitationHtml} from "../lib/guestInvitationCopy.js";
import {localizePushContent} from "../lib/notificationLocalization.js";
import type {ArtifactJob} from "../lib/artifactQueue.js";
const job=()=>({id:"fixture",payload:{agreement_id:f.agreement,guest_user_id:f.guest,version:3},
  idempotency_key:"fixture-invitation:3"} as ArtifactJob);
beforeEach(()=>{
  Object.assign(f,{state:"pending",version:3,lang:"pt",enabled:true,dbError:false,checks:0,staleOnSecond:false,
    expires:new Date(Date.now()+86400000).toISOString(),access:new Date(Date.now()+86400000).toISOString(),
    recipient:f.guest,verified:true});
  f.mail.mockReset();f.expo.mockReset();f.web.mockReset();f.rpc.mockReset();
});
describe("guest invitation durable delivery, synthetic recipients only",()=>{
  it.each(["pt","en","es","fr","it"])("localizes email and central push consistently in %s",async lang=>{
    f.lang=lang;
    await guestInvitationHandler("email")(job());
    expect(f.mail).toHaveBeenCalledWith(expect.objectContaining({to:[{email:"fixture@example.invalid"}],
      subject:guestInvitationCopy(lang).title,htmlContent:guestInvitationHtml(lang)}));
    expect(localizePushContent({title:"old",body:"old",data:{type:"individual_guest_invitation"}},lang))
      .toEqual(expect.objectContaining({title:guestInvitationCopy(lang).title,body:guestInvitationCopy(lang).body}));
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each(["active","ready","ended"])("suppresses a %s invitation",async state=>{
    f.state=state;
    for(const channel of ["email","expo","web"] as const) await guestInvitationHandler(channel)(job());
    expect(f.mail).not.toHaveBeenCalled();expect(f.expo).not.toHaveBeenCalled();expect(f.web).not.toHaveBeenCalled();
  });
  it.each(["version","recipient","expiration","access","paused"])("suppresses stale %s",async kind=>{
    if(kind==="version") f.version=4;
    if(kind==="recipient") f.recipient=f.agreement;
    if(kind==="expiration") f.expires="2000-01-01";
    if(kind==="access") f.access="2000-01-01";
    if(kind==="paused") f.enabled=false;
    await guestInvitationHandler("email")(job());
    expect(f.mail).not.toHaveBeenCalled();
  });
  it("rechecks after preparing the recipient, before the external effect",async()=>{
    f.staleOnSecond=true;
    await guestInvitationHandler("email")(job());
    expect(f.checks).toBe(2);expect(f.mail).not.toHaveBeenCalled();
  });
  it("never sends to an unverified mailbox",async()=>{
    f.verified=false;await guestInvitationHandler("email")(job());
    expect(f.mail).not.toHaveBeenCalled();
  });
  it("keeps channel failures independent and retries without purchases or grants",async()=>{
    f.mail.mockRejectedValueOnce(new Error("fixture 502"));
    await expect(guestInvitationHandler("email")(job())).rejects.toThrow("fixture 502");
    await guestInvitationHandler("expo")(job());
    expect(f.expo).toHaveBeenCalledWith(f.guest,expect.any(String),expect.any(String),
      expect.objectContaining({deepLink:"/subscription",type:"individual_guest_invitation"}));
    await guestInvitationHandler("email")(job());
    expect(f.mail).toHaveBeenCalledTimes(2);expect(f.rpc).not.toHaveBeenCalled();
  });
  it("retries database outages instead of declaring the invite invalid",async()=>{
    f.dbError=true;await expect(guestInvitationHandler("email")(job())).rejects.toThrow("availability");
    expect(f.mail).not.toHaveBeenCalled();
  });
  it("routes web push to the account and rejects caller email injection",async()=>{
    await guestInvitationHandler("web")(job());
    expect(f.web).toHaveBeenCalledWith(f.guest,expect.objectContaining({url:"/minha-conta",
      notificationType:"individual_guest_invitation",tag:`guest-invitation:${f.agreement}:3`}));
    const injected=job();Object.assign(injected.payload as object,{email:"thirdparty@example.invalid"});
    await expect(guestInvitationHandler("email")(injected)).rejects.toThrow("Malformed");
    expect(f.mail).not.toHaveBeenCalled();
  });
});
