import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { ArtifactJob } from "../lib/artifactQueue.js";
const m = vi.hoisted(() => ({
  profile: {} as any, delivery: {} as any, engagement: null as any, release: null as any,
  plan: {} as any, grant: null as any, corporate: null as any, guest: { features: [] as string[], ai: false },
  optout: false, suppressed: false, allowed: true, rpcError: false,
  writes: [] as {table:string;value:any}[], email: vi.fn(), push: vi.fn(), web: vi.fn(), enqueue: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({
  from(table: string) {
    const q: any = {
      select: () => q, eq: () => q, single: () => q, maybeSingle: () => q, order: () => q,
      limit: () => q, range: () => q,
      update: (v: any) => { m.writes.push({table,value:v}); if(table==="customer_comms_deliveries")Object.assign(m.delivery,v); return q; },
      upsert: (v: any) => { m.writes.push({table,value:v}); return q; },
      then(resolve: any) {
        const data = table === "profiles" ? m.profile : table === "plans" ? m.plan :
          table === "customer_comms_deliveries" ? m.delivery : table === "customer_engagement" ? m.engagement :
          table === "customer_comms_releases" ? m.release : table === "market_ai_access_grants" ? m.grant :
          table === "admin_crm_email_optouts" ? (m.optout ? {} : null) : null;
        return Promise.resolve({data,error:null}).then(resolve);
      },
    }; return q;
  },
  rpc: async (name: string) => ({data:name==="customer_comms_corporate_access" ? m.corporate : m.allowed,
    error:m.rpcError ? {code:"08006"} : null}),
  auth:{admin:{getUserById:async()=>({data:{user:{email:"fixture@example.test"}},error:null})}},
}) }));
vi.mock("../lib/artifactQueue.js",()=>({enqueueArtifact:(...a:any[])=>m.enqueue(...a),PermanentJobError:class extends Error{}}));
vi.mock("../lib/planCheck.js",()=>({getCreditPurchaseEligibility:async()=>({eligible:true})}));
vi.mock("../lib/marketModuleAccess.js",()=>({ getMarketModuleGrants:async()=>[],
  MODULE_FEATURES:{market:["mercado:feed"],presentations:["mercado:apresentacoes"]} }));
vi.mock("../lib/individualGuest.js",()=>({readGuestCommunicationAccess:async()=>m.guest}));
vi.mock("../lib/brevo.js",()=>({BREVO_SENDER:{email:"sender@example.test"},getBrevoClient:()=>({transactionalEmails:{sendTransacEmail:m.email}})}));
vi.mock("../lib/adminCrmEmail.js",()=>({isBrevoSuppressed:async()=>m.suppressed}));
vi.mock("../lib/emailUnsubscribe.js",()=>({buildUnsubscribeUrl:()=>"https://example.test/unsubscribe"}));
vi.mock("../lib/pushUtils.js",()=>({sendPushToUser:(...a:any[])=>m.push(...a)}));
vi.mock("../lib/webPushUtils.js",()=>({sendWebPushToUser:(...a:any[])=>m.web(...a)}));
import { customerCommsCopy, safeCommsPath, usageTrigger } from "../lib/customerCommsPolicy.js";
import { customerHasModule, sendCustomerCommunication } from "../lib/customerComms.js";
const job = {id:"22222222-2222-4222-8222-222222222222",payload:{deliveryId:"11111111-1111-4111-8111-111111111111"}} as ArtifactJob;
beforeEach(()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-04T13:00:00Z"));vi.clearAllMocks();
  m.profile={plan:"basico",lang:"pt",notif_email:true,stripe_subscription_status:"active",stripe_current_period_end:"2027-01-01"};
  m.plan={features:["mercado:feed"],ai_search_credits:10};m.corporate=null;m.guest={features:[],ai:false};m.grant=null;
  m.delivery={id:"11111111-1111-4111-8111-111111111111",user_id:"33333333-3333-4333-8333-333333333333",kind:"no_first_use",status:"queued",
    channels:{},baseline:"2026-10-30T15:00:00Z"};
  m.engagement={started_at:m.delivery.baseline,first_used_at:null,last_used_at:null};
  m.release=null;m.optout=false;m.suppressed=false;m.allowed=true;m.rpcError=false;m.writes=[];
  m.email.mockResolvedValue({messageId:"mock-only"});m.push.mockResolvedValue(undefined);m.web.mockResolvedValue(undefined);
});
afterEach(()=>vi.useRealTimers());
describe("Usage policy",()=>{
  it("waits two business days, excluding Finados",()=>{
    expect(usageTrigger(m.engagement,new Date("2026-11-03T12:00:00Z"))).toBeNull();
    expect(usageTrigger(m.engagement)?.kind).toBe("no_first_use");
  });
  it("does not prompt someone who already used a module",()=>{
    expect(usageTrigger({...m.engagement,first_used_at:"2026-11-03",last_used_at:"2026-11-03"})).toBeNull();
  });
  it("waits seven business days from last use",()=>{
    const state={...m.engagement,first_used_at:"2026-10-30T13:00:00Z",last_used_at:"2026-10-30T13:00:00Z"};
    expect(usageTrigger(state,new Date("2026-11-10T15:00:00Z"))).toBeNull();
    expect(usageTrigger(state,new Date("2026-11-11T15:00:00Z"))?.kind).toBe("inactive");
  });
  it.each(["//evil.test","/\\evil.test","https://evil.test","/%2f%2fevil","/app%0aevil"])("rejects unsafe path %s",path=>{
    expect(safeCommsPath(path)).toBe(false);
  });
  it.each(["pt","en","es","fr","it"])("has localized copy in %s",locale=>{
    expect(customerCommsCopy(locale,"inactive").title).toBeTruthy();
  });
});
describe("Access and non-financial behavior",()=>{
  it("does not give Starter AI credits or access",async()=>{
    m.plan.ai_search_credits=0;expect(await customerHasModule("fixture","ai")).toBe(false);
  });
  it("includes a verified guest without refreshing its wallet",async()=>{
    m.profile.stripe_subscription_status=null;m.guest={features:[],ai:true};
    expect(await customerHasModule("fixture","ai")).toBe(true);
    expect(m.writes).toHaveLength(0);
  });
  it("includes a corporate snapshot independent of individual plan",async()=>{
    m.profile.stripe_subscription_status=null;m.corporate={features:["mercado:feed"],ai:false};
    expect(await customerHasModule("fixture","market")).toBe(true);
  });
  it("does not infer rights during an outage",async()=>{
    m.rpcError=true;await expect(customerHasModule("fixture","market")).rejects.toThrow("unavailable");
  });
});
describe("Delivery and recovery",()=>{
  it("sends CC and checkpoints each channel with stable notification identity",async()=>{
    await sendCustomerCommunication(job);
    expect(m.email.mock.calls[0][0].cc).toHaveLength(1);
    expect(m.delivery.status).toBe("accepted");expect(m.delivery.channels.push).toBe("queued");
    expect(m.push).toHaveBeenCalledTimes(1);
    expect(m.writes.every(w=>["customer_comms_deliveries","notifications"].includes(w.table))).toBe(true);
    await sendCustomerCommunication(job);expect(m.email).toHaveBeenCalledTimes(1);
  });
  it("skips a stale inactivity reminder after activity resumes",async()=>{
    m.engagement.first_used_at="2026-11-04";m.engagement.last_used_at="2026-11-04";
    await sendCustomerCommunication(job);expect(m.email).not.toHaveBeenCalled();expect(m.delivery.status).toBe("skipped");
  });
  it("does not re-send accepted email after another channel fails",async()=>{
    m.push.mockRejectedValueOnce(new Error("mock unavailable"));
    await expect(sendCustomerCommunication(job)).rejects.toThrow();
    await sendCustomerCommunication(job);
    expect(m.email).toHaveBeenCalledTimes(1);expect(m.delivery.status).toBe("accepted");
  });
  it("does not automatically repeat an ambiguous provider result",async()=>{
    m.email.mockRejectedValueOnce(new Error("mock timeout"));
    await sendCustomerCommunication(job);expect(m.delivery.status).toBe("failed");
    await sendCustomerCommunication(job);
    expect(m.email).toHaveBeenCalledTimes(1);
  });
  it("respects CRM email opt-out without claiming provider acceptance",async()=>{
    m.optout=true;await sendCustomerCommunication(job);
    expect(m.email).not.toHaveBeenCalled();expect(m.delivery.channels.inbox).toBe("persisted");expect(m.delivery.status).toBe("skipped");
  });
  it("respects email preference while keeping the in-app notification",async()=>{
    m.profile.notif_email=false;await sendCustomerCommunication(job);
    expect(m.email).not.toHaveBeenCalled();expect(m.delivery.channels.inbox).toBe("persisted");
  });
  it("defers rather than sends above the frequency cap",async()=>{
    m.allowed=false;await expect(sendCustomerCommunication(job)).rejects.toThrow("frequency");
    expect(m.email).not.toHaveBeenCalled();
  });
  it("defers weekends",async()=>{
    vi.setSystemTime(new Date("2026-11-07T13:00:00Z"));
    await expect(sendCustomerCommunication(job)).rejects.toThrow("business");
    expect(m.email).not.toHaveBeenCalled();
  });
});
