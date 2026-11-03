import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const fixture = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const AUTH = "10000000-0000-4000-8000-000000000001";
const SENDER = "20000000-0000-4000-8000-000000000001";
const TARGET = "20000000-0000-4000-8000-000000000002";
const CONVERSATION = "30000000-0000-4000-8000-000000000001";
const COMPANY = "40000000-0000-4000-8000-000000000001";
const MESSAGE = "50000000-0000-4000-8000-000000000001";
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => fixture }));
vi.mock("../lib/planCheck.js", () => ({ resolveUserId: async () => AUTH }));
vi.mock("../lib/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
import router from "../routes/messages.js";
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>, participantFailure: boolean;
beforeEach(() => {
  participantFailure = false;
  tables = {
    profiles: [{ id: SENDER, user_id: AUTH }, { id: TARGET, user_id: TARGET }],
    conversations: [{ id: CONVERSATION, is_group: false, company_page_id: null }],
    conversation_participants: [
      { conversation_id: CONVERSATION, user_id: SENDER, accepted: true },
      { conversation_id: CONVERSATION, user_id: TARGET, accepted: true },
    ],
    connections: [{ id: "connection", status: "accepted" }],
  };
  fixture.from.mockImplementation((table: string) => {
    let rows = [...(tables[table] ?? [])], inserted: Row[] | null = null;
    let single = false;
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { rows = rows.filter(r => r[key] === value); return query; },
      is: (key: string, value: unknown) => { rows = rows.filter(r => r[key] === value); return query; },
      in: (key: string, values: unknown[]) => { rows = rows.filter(r => values.includes(r[key])); return query; },
      or: (filter: string) => {
        if (table === "profiles") rows = rows.filter(r => filter.includes(String(r.id)) || filter.includes(String(r.user_id)));
        if (table === "conversation_participants") rows = rows.filter(r => filter.includes(String(r.user_id)));
        return query;
      },
      order: () => query, limit: () => query,
      maybeSingle: () => { single = true; return query; },
      insert: (value: Row | Row[]) => { inserted = Array.isArray(value) ? value : [value]; return query; },
      then: (resolve: (value: unknown) => unknown) => {
        if (inserted && table === "conversation_participants" && participantFailure)
          return Promise.resolve({ data: null, error: { code: "fixture_failure", message: "fixture" } }).then(resolve);
        if (inserted) (tables[table] ??= []).push(...inserted);
        return Promise.resolve({ data: single ? rows[0] ?? null : rows, count: rows.length, error: null }).then(resolve);
      },
    };
    return query;
  });
  fixture.rpc.mockReset().mockImplementation(async (_name, args) => ({
    data: { data: { ...args.p_message, id: MESSAGE }, replayed: false }, error: null,
  }));
});
function app() {
  const app = express();
  app.use(express.json(), (req, _res, next) => { req.log = { error: vi.fn() } as unknown as typeof req.log; next(); });
  app.use(router);
  return app;
}
const send = () => request(app()).post("/messages/send").send({
  conversation_id: CONVERSATION, sender_id: AUTH, content: "Fixture only",
});
describe("profile → direct conversation → persisted message", () => {
  it("normalizes Auth UUID to the profile foreign key before persistence", async () => {
    const res = await send();
    expect(res.status).toBe(200);
    expect(fixture.rpc.mock.calls[0][1].p_message.sender_id).toBe(SENDER);
    expect(res.body.data.id).toBe(MESSAGE);
  });
  it("refuses a nonparticipant without auto-enrolling them", async () => {
    tables.conversation_participants = [];
    expect((await send()).status).toBe(403);
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(tables.conversation_participants).toEqual([]);
  });
  it("does not report success when the transaction RPC is missing", async () => {
    fixture.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect((await send()).status).toBe(503);
  });
  it("requires an actual saved message in the transaction response", async () => {
    fixture.rpc.mockResolvedValue({ data: {}, error: null });
    expect((await send()).status).toBe(503);
  });
  it("rejects sender impersonation", async () => {
    const res = await request(app()).post("/messages/send").send({
      conversation_id: CONVERSATION, sender_id: TARGET, content: "Fixture only",
    });
    expect(res.status).toBe(403);
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
  it("reuses a personal conversation with legacy aliases and NULL company", async () => {
    const res = await request(app()).post("/conversations/direct").send({ user_id_1: AUTH, user_id_2: TARGET });
    expect(res.status).toBe(200);
    expect(res.body.conversation_id).toBe(CONVERSATION);
    expect(tables.conversations).toHaveLength(1);
  });
  it("does not reuse a company conversation for a personal request", async () => {
    tables.conversations[0].company_page_id = COMPANY;
    const res = await request(app()).post("/conversations/direct").send({ user_id_1: AUTH, user_id_2: TARGET });
    expect(res.status).toBe(200);
    expect(res.body.conversation_id).not.toBe(CONVERSATION);
    const added = tables.conversation_participants.filter(r => r.conversation_id === res.body.conversation_id);
    expect(added.map(r => r.user_id)).toEqual([SENDER, TARGET]);
  });
  it("does not return success if participant persistence fails", async () => {
    tables.conversations = []; tables.conversation_participants = []; participantFailure = true;
    const res = await request(app()).post("/conversations/direct").send({ user_id_1: AUTH, user_id_2: TARGET });
    expect(res.status).toBe(500);
    expect(res.body.conversation_id).toBeUndefined();
  });
});
