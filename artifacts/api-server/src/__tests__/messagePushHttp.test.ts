import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Server } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), info: vi.fn(), warn: vi.fn() }));
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({ from: f.from, rpc: f.rpc }) }));
vi.mock("../lib/logger.js", () => ({ logger: { info: f.info, warn: f.warn, error: vi.fn() } }));
vi.mock("../lib/planCheck.js", () => ({
  resolveUserId: async (req: express.Request, res: express.Response) => {
    if (req.headers.authorization !== "Bearer fixture") { res.status(401).json({ error: "unauthenticated" }); return null; }
    return "10000000-0000-4000-8000-000000000001";
  },
}));
vi.mock("../lib/distributedRateLimit.js", () => ({
  SupabaseRateLimitStore: class { init() {} async increment() { return { totalHits: 1 }; } },
}));
import messagesRouter from "../routes/messages.js";
import pushRouter from "../routes/push.js";

const actor = "10000000-0000-4000-8000-000000000001";
const recipient = "10000000-0000-4000-8000-000000000002";
const conversation = "20000000-0000-4000-8000-000000000001";
const message = "30000000-0000-4000-8000-000000000001";
const input = { message_id: message, conversation_id: conversation, sender_id: actor, content: "fixture private message" };
let db: PGlite, server: Server, base: string;

// SQL and HTTP both run locally against disposable fixtures, never Supabase.
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles(id uuid primary key, user_id uuid, full_name text, username text);
    create table conversations(id uuid primary key, is_group boolean, name text);
    create table conversation_participants(conversation_id uuid, user_id uuid, accepted boolean);
    create table group_mutes(group_id uuid, user_id uuid);
    create table company_pages(id uuid, owner_id uuid);
    create table company_page_admins(company_id uuid, user_id uuid);
    create table push_tokens(user_id uuid, token text);
    create table messages(id uuid primary key default gen_random_uuid(), conversation_id uuid,
      sender_id uuid, content text, message_type text default 'text', media_url text,
      reply_to_id uuid, metadata jsonb, from_company_page_id uuid, created_at timestamptz default now());
    create table fixture_failure(enabled boolean); insert into fixture_failure values(false);
  `);
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  await db.exec(readFileSync(`${root}artifacts/ibhub/supabase/canonical/migrations/20260910193001_artifact_queue.sql`, "utf8"));
  await db.exec(readFileSync(`${root}supabase/migrations/v209_message_push_outbox.sql`, "utf8"));
  await db.exec(`
    create function fixture_fail_enqueue() returns trigger language plpgsql as $$
    begin
      if (select enabled from fixture_failure) then raise exception 'fixture queue unavailable'; end if;
      return new;
    end $$;
    create trigger fixture_queue_failure before insert on artifact_queue
      for each row execute function fixture_fail_enqueue();
  `);
  const app = express().use(express.json()).use("/api", messagesRouter).use("/api", pushRouter);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
}, 30_000);

beforeEach(async () => {
  await db.exec("truncate messages, artifact_queue, conversations, conversation_participants, profiles, group_mutes; update fixture_failure set enabled=false;");
  await db.query("insert into profiles values ($1,$1,'fixture sender','fixture'),($2,$2,'fixture recipient','fixture2')", [actor, recipient]);
  await db.query("insert into conversations values ($1,false,'fixture group')", [conversation]);
  await db.query("insert into conversation_participants values ($1,$2,true),($1,$3,true)", [conversation, actor, recipient]);
  f.from.mockImplementation((table: string) => {
    const filters: Array<[string, unknown]> = [];
    const q: any = {
      select: () => q, limit: () => q, or: () => q,
      eq: (column: string, value: unknown) => { filters.push([column, value]); return q; },
      maybeSingle: async () => {
        const values = filters.map(([, v]) => v);
        const where = filters.map(([k], i) => `${k}=$${i + 1}`).join(" and ");
        const result = await db.query(`select * from ${table}${where ? ` where ${where}` : ""} limit 1`, values);
        return { data: result.rows[0] ?? null, error: null };
      },
      then: (resolve: (value: unknown) => unknown) => q.maybeSingle().then((r: any) =>
        resolve({ ...r, data: r.data ? [r.data] : [] })),
    };
    return q;
  });
  f.rpc.mockImplementation(async (name: string, args: any) => {
    expect(name).toBe("persist_chat_message_with_outbox");
    try {
      const { rows } = await db.query<{ result: unknown }>("select persist_chat_message_with_outbox($1::jsonb,$2::uuid) as result",
        [JSON.stringify(args.p_message), args.p_actor_id]);
      return { data: rows[0].result, error: null };
    } catch (error) { return { data: null, error }; }
  });
});

afterAll(async () => {
  await new Promise<void>(resolve => server?.close(() => resolve()));
  await db?.close();
});
const post = (path: string, body: unknown, authenticated = true) => fetch(`${base}${path}`, {
  method: "POST", headers: { "Content-Type": "application/json", ...(authenticated ? { Authorization: "Bearer fixture" } : {}) },
  body: JSON.stringify(body),
});
const count = async (table: string) => (await db.query<{ count: number }>(`select count(*)::integer as count from ${table}`)).rows[0].count;

describe("message HTTP / SQL outbox contract with disposable PostgreSQL fixtures", () => {
  it("commits one message plus mobile and web jobs, never a client-supplied push", async () => {
    const res = await post("/messages/send", input);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { id: message } });
    expect(await count("messages")).toBe(1);
    expect(await count("artifact_queue")).toBe(2);
    const legacy = await post("/push/send", { conversationId: conversation, title: "forged", body: "unsaved" });
    expect(await legacy.json()).toMatchObject({ sent: 0, delegated: true });
    expect(await count("artifact_queue")).toBe(2);
    const jobs = await db.query<{ type: string; payload: any }>("select type,payload from artifact_queue order by type");
    expect(jobs.rows.map(r => r.type)).toEqual(["expoPushUser", "webPushUser"]);
    expect(jobs.rows[0].payload).toMatchObject({ userId: recipient, data: { type: "direct_message", deepLink: `/mensagens/${conversation}` } });
  });
  it("replays the exact request without creating another message or notification job", async () => {
    expect((await post("/messages/send", input)).status).toBe(200);
    const retry = await post("/messages/send", input);
    expect(await retry.json()).toMatchObject({ replayed: true, data: { id: message } });
    expect(await count("messages")).toBe(1);
    expect(await count("artifact_queue")).toBe(2);
    expect((await post("/messages/send", { ...input, content: "different" })).status).toBe(409);
  });
  it("rolls back the message when enqueue fails, and recovers with the same identifier", async () => {
    await db.exec("update fixture_failure set enabled=true");
    expect((await post("/messages/send", input)).status).toBe(503);
    expect(await count("messages")).toBe(0);
    expect(await count("artifact_queue")).toBe(0);
    await post("/push/send", { conversationId: conversation, body: "failed message" });
    expect(await count("artifact_queue")).toBe(0);
    await db.exec("update fixture_failure set enabled=false");
    expect((await post("/messages/send", input)).status).toBe(200);
    expect(await count("artifact_queue")).toBe(2);
  });
  it("fails closed when the atomic RPC is not deployed", async () => {
    f.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    expect((await post("/messages/send", input)).status).toBe(503);
    expect(await count("messages")).toBe(0);
  });
  it("rejects unauthenticated/spoofed sends and unauthorized legacy requests", async () => {
    expect((await post("/messages/send", input, false)).status).toBe(401);
    expect((await post("/messages/send", { ...input, sender_id: recipient })).status).toBe(403);
    await db.query("delete from conversation_participants where user_id=$1", [actor]);
    expect((await post("/push/send", { conversationId: conversation })).status).toBe(403);
    expect(await count("artifact_queue")).toBe(0);
  });
  it("preserves group routing and skips muted members", async () => {
    await db.exec("update conversations set is_group=true");
    await db.query("insert into group_mutes values($1,$2)", [conversation, recipient]);
    expect((await post("/messages/send", input)).status).toBe(200);
    expect(await count("artifact_queue")).toBe(0);
    await db.exec("truncate group_mutes, messages");
    await post("/messages/send", input);
    const jobs = await db.query<{ payload: any }>("select payload from artifact_queue where type='expoPushUser'");
    expect(jobs.rows[0].payload.data).toMatchObject({ type: "group_message", deepLink: `/group-chat/${conversation}` });
  });
  it("targets the auth account of a legacy participant profile without duplicating recipients", async () => {
    const alias = "40000000-0000-4000-8000-000000000001";
    await db.query("insert into profiles values ($1,$2,'fixture alias','alias')", [alias, recipient]);
    await db.query("insert into conversation_participants values ($1,$2,true)", [conversation, alias]);
    await post("/messages/send", input);
    const jobs = await db.query<{ payload: any }>("select payload from artifact_queue where type='expoPushUser'");
    expect(jobs.rows).toHaveLength(1);
    expect(jobs.rows[0].payload.userId).toBe(recipient);
  });
  it("does not expose tokens or allow client roles to call the service RPC", async () => {
    const grants = await db.query<{ permitted: boolean }>(
      "select has_function_privilege('authenticated','persist_chat_message_with_outbox(jsonb,uuid)','EXECUTE') as permitted");
    expect(grants.rows[0].permitted).toBe(false);
    const access = await db.query<{ permitted: boolean }>(
      "select has_table_privilege('authenticated','push_delivery_checkpoints','SELECT') as permitted");
    expect(access.rows[0].permitted).toBe(false);
  });
});
