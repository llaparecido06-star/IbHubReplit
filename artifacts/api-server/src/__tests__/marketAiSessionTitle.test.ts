import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const state = vi.hoisted(() => ({
  row: { id: "0fdb54d2-5665-4e4c-9c7e-8bc9ec8d8555", user_id: "owner", title: "Título original",
    filtros: { pais: "Brasil" }, updated_at: "2026-11-01T10:00:00Z" },
  failure: false,
  updates: [] as Array<Record<string, unknown>>,
}));
vi.mock("../lib/planCheck.js", () => ({
  resolveUserIdOptional: vi.fn(async (req: express.Request) =>
    req.header("Authorization") === "Bearer owner" ? "owner"
      : req.header("Authorization") === "Bearer other" ? "other" : null),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from: (table: string) => {
      if (table !== "market_ai_sessions") throw new Error("Unexpected table");
      let changes: Record<string, unknown> = {};
      const filters: Record<string, unknown> = {};
      const chain = {
        update: (value: Record<string, unknown>) => { changes = value; state.updates.push(value); return chain; },
        eq: (key: string, value: unknown) => { filters[key] = value; return chain; },
        select: () => chain,
        maybeSingle: async () => {
          if (state.failure) return { data: null, error: { code: "fixture_unavailable" } };
          if (filters.id !== state.row.id || filters.user_id !== state.row.user_id) return { data: null, error: null };
          Object.assign(state.row, changes);
          return { data: { id: state.row.id, title: state.row.title }, error: null };
        },
      };
      return chain;
    },
  }),
}));
import router from "../routes/marketAiSessionTitle.js";

const app = express();
app.use(express.json());
app.use("/api", router);
const path = `/api/market-ai/sessions/0fdb54d2-5665-4e4c-9c7e-8bc9ec8d8555`;
beforeEach(() => {
  state.row.title = "Título original"; state.failure = false; state.updates = [];
});
describe("renomear chat salvo, com banco e autenticação fictícios", () => {
  it("salva título aparado e não modifica filtros, atividade ou créditos", async () => {
    const result = await supertest(app).patch(path).set("Authorization", "Bearer owner").send({ title: "  Minha pesquisa Bordeaux  " });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ id: state.row.id, title: "Minha pesquisa Bordeaux" });
    expect(state.updates).toEqual([{ title: "Minha pesquisa Bordeaux" }]);
    expect(state.row.filtros).toEqual({ pais: "Brasil" });
    expect(state.row.updated_at).toBe("2026-11-01T10:00:00Z");
  });
  it("conserva o título salvo após outras requisições e repetições", async () => {
    for (let i = 0; i < 2; i++)
      expect((await supertest(app).patch(path).set("Authorization", "Bearer owner").send({ title: "Novo nome" })).body.title).toBe("Novo nome");
    expect(state.row.title).toBe("Novo nome");
  });
  it.each(["", "   ", "a".repeat(121), "linha\nquebrada", "\u0000", 123, null])("recusa nome inválido %j sem escrever", async title => {
    const result = await supertest(app).patch(path).set("Authorization", "Bearer owner").send({ title });
    expect(result.status).toBe(400);
    expect(state.updates).toHaveLength(0);
  });
  it("exige autenticação", async () => {
    expect((await supertest(app).patch(path).send({ title: "Novo" })).status).toBe(401);
    expect(state.updates).toHaveLength(0);
  });
  it("não permite renomear conversa alheia nem revela sua existência", async () => {
    expect((await supertest(app).patch(path).set("Authorization", "Bearer other").send({ title: "Novo" })).status).toBe(404);
    expect(state.row.title).toBe("Título original");
  });
  it("retorna indisponibilidade na falha sem alegar que salvou", async () => {
    state.failure = true;
    expect((await supertest(app).patch(path).set("Authorization", "Bearer owner").send({ title: "Novo" })).status).toBe(503);
    expect(state.row.title).toBe("Título original");
  });
  it("valida o identificador antes da escrita", async () => {
    expect((await supertest(app).patch("/api/market-ai/sessions/not-a-uuid").set("Authorization", "Bearer owner").send({ title: "Novo" })).status).toBe(400);
    expect(state.updates).toHaveLength(0);
  });
});
