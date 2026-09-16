import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const { dbQueue, rpcQueue, calls, mockResolveUser, lastProfile } = vi.hoisted(() => ({
  dbQueue: [] as Array<{ data: unknown; error: unknown; count?: number | null }>,
  rpcQueue: [] as Array<{ data: unknown; error: unknown }>,
  calls: [] as Array<{ kind: "from" | "rpc" | "query"; name: string; args: unknown[] }>,
  mockResolveUser: vi.fn<() => Promise<string | null>>(),
  lastProfile: { value: null as unknown },
}));

const mockRequireAdminPermission = vi.hoisted(() => vi.fn(async (
  _req: unknown,
  res: any,
  _userId: string,
  _permissionKey: string,
) => {
  const profile = lastProfile.value as { is_admin?: boolean } | null | undefined;
  if (profile?.is_admin) return true;
  res.status(403).json({ error: "Apenas administradores do IbHub podem acessar o histórico do Market AI." });
  return false;
}));

vi.mock("@supabase/supabase-js", () => {
  function makeChain(result: { data: unknown; error: unknown; count?: number | null }): Record<string, unknown> {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order", "limit", "or", "maybeSingle", "range"]) {
      chain[method] = (...args: unknown[]) => {
        calls.push({ kind: "query", name: method, args });
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return chain;
  }

  return {
    createClient: () => ({
      auth: {
        admin: {
          getUserById: async (userId: string) => ({
            data: { user: { id: userId, email: "auditada@ibhub.test" } },
            error: null,
          }),
        },
      },
      from: (table: string) => {
        calls.push({ kind: "from", name: table, args: [] });
        const result = dbQueue.shift() ?? { data: [], error: null };
        if (table === "profiles") lastProfile.value = result.data;
        return makeChain(result);
      },
      rpc: (name: string, params: unknown = {}) => {
        calls.push({ kind: "rpc", name, args: [params] });
        return Promise.resolve(rpcQueue.shift() ?? { data: [], error: null });
      },
    }),
  };
});

vi.mock("../lib/planCheck.js", () => ({
  resolveUserIdOptional: mockResolveUser,
  requireAdminPermission: mockRequireAdminPermission,
}));

vi.mock("../lib/marketAiAccess.js", () => ({
  getMarketAiAccessStatus: vi.fn().mockResolvedValue({ has_access: true }),
}));

import marketAiRouter from "../routes/marketAi.js";

const app = express();
app.use(express.json());
app.use(marketAiRouter);
const request = supertest(app);

beforeEach(() => {
  dbQueue.length = 0;
  rpcQueue.length = 0;
  calls.length = 0;
  lastProfile.value = null;
  mockResolveUser.mockReset();
  mockResolveUser.mockResolvedValue("user-123");
});

describe("Market AI support endpoints", () => {
  it("loads products through the selected distinct-products RPC", async () => {
    rpcQueue.push({ data: [{ tipo: "VINHOS" }, { tipo: "ESPUMANTES" }], error: null });

    const response = await request.get("/market-ai/products")
      .query({ pais: "Brasil", direcao: "importacao" });

    expect(response.status).toBe(200);
    expect(response.body.produtos).toEqual(["VINHOS", "ESPUMANTES"]);
    expect(calls).toContainEqual({
      kind: "rpc",
      name: "market_brasil_imports_distinct_tipos",
      args: [{}],
    });
    expect(calls.some((call) => call.kind === "from" && call.name === "market_global")).toBe(false);
  });

  it("lists only the authenticated user's Market AI sessions", async () => {
    dbQueue.push({
      data: [{
        id: "session-1",
        filtros: { pais: "Brasil", direcao: "importacao" },
        title: "Minha consulta",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-02T00:00:00Z",
      }],
      error: null,
    });

    const response = await request.get("/market-ai/sessions");

    expect(response.status).toBe(200);
    expect(response.body.sessions).toHaveLength(1);
    expect(calls).toContainEqual({ kind: "from", name: "market_ai_sessions", args: [] });
    expect(calls).toContainEqual({ kind: "query", name: "eq", args: ["user_id", "user-123"] });
    expect(calls).toContainEqual({ kind: "query", name: "order", args: ["updated_at", { ascending: false }] });
  });

  it("blocks the administrative session reader for non-admin users", async () => {
    dbQueue.push({ data: { is_admin: false }, error: null });

    const response = await request.get("/market-ai/admin/sessions/session-1");

    expect(response.status).toBe(403);
    expect(response.body.error).toContain("administradores");
    expect(calls.some((call) => call.kind === "from" && call.name === "market_ai_sessions")).toBe(false);
  });

  it("blocks the complete administrative history for non-admin users", async () => {
    dbQueue.push({ data: { is_admin: false }, error: null });

    const response = await request.get("/market-ai/admin/sessions");

    expect(response.status).toBe(403);
    expect(response.body.error).toContain("administradores");
    expect(calls.some((call) => call.kind === "from" && call.name === "market_ai_sessions")).toBe(false);
  });

  it("lists the complete administrative history in stable pages", async () => {
    dbQueue.push(
      { data: { is_admin: true }, error: null },
      {
        data: [{
          id: "session-26",
          user_id: "owner-456",
          filtros: { pais: "Brasil", direcao: "importacao", _validatedRankingIntent: { internal: true } },
          title: "Consulta antiga",
          created_at: "2025-01-01T00:00:00Z",
          updated_at: "2025-01-02T00:00:00Z",
        }],
        count: 26,
        error: null,
      },
      { data: [{ id: "owner-456", full_name: "Pessoa Auditada", username: "auditada" }], error: null },
    );

    const response = await request.get("/market-ai/admin/sessions").query({ offset: 25, limit: 1 });

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(26);
    expect(response.body.offset).toBe(25);
    expect(response.body.limit).toBe(1);
    expect(response.body.has_more).toBe(false);
    expect(response.body.sessions[0]).toMatchObject({
      id: "session-26",
      user_name: "Pessoa Auditada",
      pais: "Brasil",
      direcao: "importacao",
    });
    expect(calls).toContainEqual({ kind: "query", name: "range", args: [25, 25] });
    expect(calls).toContainEqual({ kind: "query", name: "order", args: ["updated_at", { ascending: false }] });
    expect(calls).toContainEqual({ kind: "query", name: "order", args: ["id", { ascending: false }] });
  });

  it("filters the administrative history by client or admin before pagination", async () => {
    dbQueue.push(
      { data: { is_admin: true }, error: null },
      {
        data: [
          {
            id: "session-admin",
            user_id: "owner-admin",
            filtros: { pais: "Brasil", direcao: "importacao" },
            title: "Consulta do admin",
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-03T00:00:00Z",
          },
          {
            id: "session-client",
            user_id: "owner-client",
            filtros: { pais: "Brasil", direcao: "importacao" },
            title: "Consulta do cliente",
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-02T00:00:00Z",
          },
        ],
        error: null,
      },
      {
        data: [
          { id: "owner-admin", full_name: "Admin", username: "admin", is_admin: true },
          { id: "owner-client", full_name: "Cliente", username: "cliente", is_admin: false },
        ],
        error: null,
      },
      { data: [{ id: "owner-admin", full_name: "Admin", username: "admin", is_admin: true }], error: null },
    );

    const response = await request.get("/market-ai/admin/sessions")
      .query({ audience: "admins", offset: 0, limit: 25 });

    expect(response.status).toBe(200);
    expect(response.body.audience).toBe("admins");
    expect(response.body.total).toBe(1);
    expect(response.body.sessions).toHaveLength(1);
    expect(response.body.sessions[0]).toMatchObject({ id: "session-admin", user_name: "Admin" });
    expect(response.body.has_more).toBe(false);
  });

  it("loads a complete session history through the protected admin reader", async () => {
    dbQueue.push(
      { data: { is_admin: true }, error: null },
      {
        data: {
          id: "session-1",
          user_id: "owner-456",
          filtros: { pais: "Brasil", direcao: "importacao", _validatedRankingIntent: { internal: true } },
          title: "Principais importadores",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        },
        error: null,
      },
      { data: { full_name: "Pessoa Auditada", username: "auditada" }, error: null },
      {
        data: [
          { id: "message-1", role: "user", content: "Quais são os principais importadores?", created_at: "2026-01-01T00:01:00Z" },
          { id: "message-2", role: "assistant", content: "Os principais importadores são...", created_at: "2026-01-01T00:01:02Z" },
        ],
        error: null,
      },
      { data: { credits_remaining: 7, credits_total: 10 }, error: null },
      { data: [{ credits_used: 1 }, { credits_used: 1 }], error: null },
    );

    const response = await request.get("/market-ai/admin/sessions/session-1");

    expect(response.status).toBe(200);
    expect(response.body.session.user_name).toBe("Pessoa Auditada");
    expect(response.body.session.user_email).toBe("auditada@ibhub.test");
    expect(response.body.session.active_plan).toBe("gratuito");
    expect(response.body.session.credits_spent).toBe(2);
    expect(response.body.session.credits_remaining).toBe(7);
    expect(response.body.session.credits_total).toBe(10);
    expect(response.body.session.filtros._validatedRankingIntent).toBeUndefined();
    expect(response.body.messages.map((message: any) => message.id)).toEqual(["message-1", "message-2"]);
    expect(response.body.messages[1].suggestions).toEqual([]);
    expect(calls).toContainEqual({ kind: "query", name: "eq", args: ["session_id", "session-1"] });
    expect(calls).toContainEqual({ kind: "query", name: "order", args: ["created_at", { ascending: true }] });
  });

  it("uses charged validation receipts for old sessions whose usage log was not linked", async () => {
    dbQueue.push(
      { data: { is_admin: true }, error: null },
      {
        data: {
          id: "session-legacy",
          user_id: "owner-456",
          filtros: {
            pais: "Brasil",
            direcao: "importacao",
            _marketAiValidationReceipts: [
              { created_at: "2026-01-01T00:01:00Z", pre_ok: true, post_ok: true, charged: true, reasons: [] },
              { created_at: "2026-01-01T00:02:00Z", pre_ok: true, post_ok: false, charged: false, reasons: [] },
            ],
          },
          title: "Sessão antiga",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:03:00Z",
        },
        error: null,
      },
      { data: { full_name: "Pessoa Auditada", username: "auditada" }, error: null },
      { data: [], error: null },
      { data: { credits_remaining: 7, credits_total: 10 }, error: null },
      { data: [], error: null },
    );

    const response = await request.get("/market-ai/admin/sessions/session-legacy");

    expect(response.status).toBe(200);
    expect(response.body.session.credits_spent).toBe(1);
  });

  it("keeps the regular session detail endpoint isolated to its owner", async () => {
    dbQueue.push({ data: null, error: null });

    const response = await request.get("/market-ai/sessions/session-owned-by-someone-else");

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Sessão não encontrada");
    expect(calls).toContainEqual({ kind: "query", name: "eq", args: ["user_id", "user-123"] });
  });

  it("loads Global years through the country-and-direction scoped RPC", async () => {
    rpcQueue.push({ data: [{ ano: 2024 }, { ano: 2025 }], error: null });

    const response = await request.get("/market-ai/anos")
      .query({ source: "global", pais_base: "Brasil", direcao: "IMPORTACAO" });

    expect(response.status).toBe(200);
    expect(response.body.anos).toEqual([{ ano: 2024 }, { ano: 2025 }]);
    expect(calls).toContainEqual({
      kind: "rpc",
      name: "market_global_anos",
      args: [{ p_pais_base: "Brasil", p_direcao: "IMPORTACAO" }],
    });
  });
});