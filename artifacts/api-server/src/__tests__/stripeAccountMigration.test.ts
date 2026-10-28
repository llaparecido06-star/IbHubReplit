import { beforeAll, afterAll, beforeEach, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const db = new PGlite();
const user = "11111111-1111-4111-8111-111111111111";
const token = "22222222-2222-4222-8222-222222222222";
const token2 = "33333333-3333-4333-8333-333333333333";
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.profiles(id uuid primary key, full_name text, plan text);
    grant insert,update on public.profiles to authenticated;
    insert into public.profiles values('${user}','Fixture','basico');
  `);
  await db.exec(readFileSync(new URL("../../../../supabase/migrations/v210_stripe_account_transition.sql", import.meta.url),"utf8"));
});
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.exec("truncate public.stripe_checkout_reservations, public.stripe_account_events"); });
it("reserves the same intent once and rejects conflicting concurrent checkouts", async () => {
  const sql = "select public.reserve_stripe_checkout($1,$2,$3) as r";
  const a = await db.query<{r: {id: string}}>(sql,[user,"new","monthly:basico"]);
  const b = await db.query<{r: {id: string}}>(sql,[user,"new","monthly:basico"]);
  expect(a.rows[0].r.id).toBe(b.rows[0].r.id);
  await expect(db.query(sql,[user,"new","annual:basico"])).rejects.toThrow("Checkout already pending");
});
it("deduplicates events by account and prevents another processing lease for the user", async () => {
  const sql = "select public.claim_stripe_account_event($1,$2,$3,$4) as r";
  const first = await db.query<{r:string}>(sql,["new","evt_fixture",user,token]);
  expect(first.rows[0].r).toBe("claimed");
  expect((await db.query<{r:string}>(sql,["legacy","evt_fixture",user,token2])).rows[0].r).toBe("busy");
  await db.query("select public.finish_stripe_account_event($1,$2,$3,true)",["new","evt_fixture",token]);
  expect((await db.query<{r:string}>(sql,["new","evt_fixture",user,token2])).rows[0].r).toBe("done");
  expect((await db.query<{r:string}>(sql,["legacy","evt_fixture",user,token2])).rows[0].r).toBe("claimed");
});
it("retries a failed lease and rejects completion by an older worker", async () => {
  await db.query("select public.claim_stripe_account_event($1,$2,$3,$4)",["new","evt_fixture",user,token]);
  await db.query("select public.finish_stripe_account_event($1,$2,$3,false)",["new","evt_fixture",token]);
  await db.query("select public.claim_stripe_account_event($1,$2,$3,$4)",["new","evt_fixture",user,token2]);
  const result = await db.query<{r:boolean}>("select public.finish_stripe_account_event($1,$2,$3,true) as r",["new","evt_fixture",token]);
  expect(result.rows[0].r).toBe(false);
});
it("withholds ownership columns and RPC execution from client roles without changing plans", async () => {
  const result = await db.query<{old_allowed:boolean; new_denied:boolean; insert_denied:boolean; rpc_denied:boolean; plan:string}>(`
    select has_column_privilege('authenticated','public.profiles','full_name','UPDATE') as old_allowed,
      not has_column_privilege('authenticated','public.profiles','stripe_subscription_account','UPDATE') as new_denied,
      not has_column_privilege('authenticated','public.profiles','stripe_new_customer_id','INSERT') as insert_denied,
      not has_function_privilege('authenticated','public.claim_stripe_account_event(text,text,uuid,uuid)','EXECUTE') as rpc_denied,
      plan from public.profiles
  `);
  expect(result.rows[0]).toEqual({old_allowed:true,new_denied:true,insert_denied:true,rpc_denied:true,plan:"basico"});
});
