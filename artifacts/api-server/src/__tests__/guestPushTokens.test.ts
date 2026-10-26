import {afterEach,expect,it,vi} from "vitest";
const f=vi.hoisted(()=>({fetch:vi.fn()}));
vi.mock("../lib/artifactQueue.js",()=>({enqueueArtifact:vi.fn(async()=>({id:"fixture"})),PermanentJobError:class extends Error{}}));
vi.mock("../lib/pushCheckpoints.js",()=>({
  readPushCheckpoints:async()=>[],savePushCheckpoints:async()=>{},recordPushReceipt:async()=>{},
  tokenFingerprint:(value:string)=>`fixture-hash-${value.length}-${value.includes("old")}`,
}));
vi.mock("../lib/config.js",()=>({config:{EXPO_PUBLIC_SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture"}}));
vi.mock("../lib/supabase.js",()=>({createSupabaseClient:()=>({from:(table:string)=>{
  const q:any={select:()=>q,eq:()=>q,
    maybeSingle:async()=>({data:{lang:"en"},error:null}),
    then:(resolve:(value:unknown)=>unknown)=>Promise.resolve({data:table==="push_tokens"?[
      {token:"ExponentPushToken[old_fixture]"},{token:"ExpoPushToken[new_fixture]"},
      {token:"ExpoPushToken[new_fixture]"},{token:"not_an_expo_token"},
    ]:[],error:null}).then(resolve)};
  return q;
}})}));
import {directDeliverPushToUser} from "../lib/pushUtils.js";
afterEach(()=>vi.unstubAllGlobals());
it("sends both Expo token formats once, localizing the guest invitation without real push",async()=>{
  vi.stubGlobal("fetch",f.fetch);
  f.fetch.mockResolvedValue({ok:true,json:async()=>({data:[{status:"ok",id:"fixture-receipt-1"},{status:"ok",id:"fixture-receipt-2"}]})});
  await directDeliverPushToUser("fixture_user","old","old",{type:"individual_guest_invitation",deepLink:"/subscription"});
  expect(f.fetch).toHaveBeenCalledTimes(1);
  const messages=JSON.parse(f.fetch.mock.calls[0][1].body);
  expect(messages.map((m:any)=>m.to)).toEqual(["ExponentPushToken[old_fixture]","ExpoPushToken[new_fixture]"]);
  expect(messages.every((m:any)=>m.title==="Invitation to share an ibhub plan"&&m.data.deepLink==="/subscription")).toBe(true);
  expect(messages.every((m:any)=>m.channelId==="default"&&m.priority==="high")).toBe(true);
});
