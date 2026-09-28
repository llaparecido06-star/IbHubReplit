import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const state = vi.hoisted(() => ({
  sessionId: "stage4-session",
  userId: "stage4-user",
  filtros: {} as Record<string, unknown>,
  credits: 3,
  calls: [] as Array<{ kind: string; name: string; args?: unknown }>,
  completions: 0,
  committed: null as { turn_id: string; plan_hash: string; answer_content: string } | null,
}));

vi.mock("../lib/planCheck.js", () => ({
  resolveUserIdOptional: vi.fn(async () => state.userId),
  requireAdminPermission: vi.fn(async () => true),
}));
vi.mock("../lib/marketAiAccess.js", () => ({
  getMarketAiAccessStatus: vi.fn(async () => ({ has_access: true })),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from: (table: string) => {
      state.calls.push({ kind: "from", name: table });
      let operation = "select";
      const chain: any = {};
      for (const method of ["select", "eq", "order", "limit", "range", "or", "gte", "lte", "in"]) {
        chain[method] = (...args: unknown[]) => {
          operation = method;
          return chain;
        };
      }
      chain.insert = (value: unknown) => {
        operation = "insert";
        state.calls.push({ kind: "insert", name: table, args: value });
        return chain;
      };
      chain.update = (value: Record<string, unknown>) => {
        operation = "update";
        if (table === "market_ai_sessions" && value.filtros) state.filtros = value.filtros as Record<string, unknown>;
        return chain;
      };
      chain.maybeSingle = async () => {
        if (table === "market_ai_sessions") return { data: { id: state.sessionId, user_id: state.userId, filtros: state.filtros }, error: null };
        return { data: null, error: null };
      };
      chain.single = async () => ({ data: { id: state.sessionId }, error: null });
      chain.then = (resolve: (value: unknown) => unknown) => {
        if (table === "market_ai_messages") return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve);
        if (table === "market_brasil_imports") {
          return Promise.resolve({
            data: [{ entity: "Cantu Importadora", share_pct: 42.5, avg_price_c9l: 18.4 }],
            error: null,
            count: 1,
          }).then(resolve);
        }
        return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve);
      };
      return chain;
    },
    rpc: async (name: string, args: unknown) => {
      state.calls.push({ kind: "rpc", name, args });
      if (name === "commit_market_ai_paid_turn_v6") {
        const payload = args as any;
        const receipt = payload?.p_receipt ?? {};
        if (state.committed && receipt.turn_id === state.committed.turn_id) {
          if (receipt.plan_hash !== state.committed.plan_hash) {
            return { data: null, error: { message: "turn_id was already used for another paid turn" } };
          }
          return {
            data: {
              replayed: true,
              answer_content: state.committed.answer_content,
              credits_remaining: state.credits,
              credits_total: 3,
              turn_id: state.committed.turn_id,
              plan_hash: state.committed.plan_hash,
              assistant_message_id: "test-message-id",
              usage_log_id: "test-usage-id",
            },
            error: null,
          };
        }
        state.credits -= 1;
        delete state.filtros._pendingMarketIntentConfirmation;
        state.committed = {
          turn_id: receipt.turn_id,
          plan_hash: receipt.plan_hash,
          answer_content: payload.p_assistant_content,
        };
        return {
          data: {
            replayed: false,
            answer_content: payload.p_assistant_content,
            credits_remaining: state.credits,
            credits_total: 3,
            turn_id: receipt.turn_id,
            plan_hash: receipt.plan_hash,
            assistant_message_id: "test-message-id",
            usage_log_id: "test-usage-id",
          },
          error: null,
        };
      }
      if (name === "commit_market_ai_paid_turn_v3") {
        state.credits -= 1;
        delete state.filtros._pendingMarketIntentConfirmation;
        return { data: state.credits, error: null };
      }
      if (name === "find_market_ai_paid_turn_v1") {
        const payload = args as any;
        if (!state.committed) return { data: null, error: null };
        if (payload?.p_turn_id !== state.committed.turn_id || payload?.p_plan_hash !== state.committed.plan_hash) {
          return { data: null, error: { message: "turn_id was already used for another paid turn" } };
        }
        return {
          data: {
            turn_id: state.committed.turn_id,
            user_id: state.userId,
            session_id: state.sessionId,
            plan_hash: state.committed.plan_hash,
            answer_content: state.committed.answer_content,
            credits_remaining: state.credits,
            credits_total: 3,
          },
          error: null,
        };
      }
      if (name === "sync_paid_plan_ai_credits") {
        return { data: { credits_remaining: state.credits, credits_total: 3 }, error: null };
      }
      return {
        data: [{ entity: "Cantu Importadora", share_pct: 42.5, avg_price_c9l: 18.4 }],
        error: null,
      };
    },
  }),
}));
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: async () => {
      state.completions += 1;
      return {
        choices: [{
          message: {
            content: "Resposta validada com evidência estruturada.",
            tool_calls: [{
              function: {
                name: "get_filtered_data",
                arguments: JSON.stringify({
                  dimension: "distribuidor",
                  filters: [{ dim: "pais_origem", val: "FRANÇA" }],
                  rank_by: "value",
                  ano: 2024,
                }),
              },
            }],
          },
        }],
      };
    } } };
  },
}));

import marketAiRouter from "../routes/marketAi.js";

const app = express();
app.use(express.json());
app.use(marketAiRouter);
const request = supertest(app);
const dataExecutionCalls = () => state.calls.filter(call =>
  (call.kind === "from" && call.name === "market_brasil_imports")
  || (call.kind === "rpc" && call.name.startsWith("market_brasil_imports_")),
);
const surfaceSnapshot = () => ({
  model: state.completions,
  sourceReads: state.calls.filter(call =>
    call.kind === "from"
      && /^market_/.test(call.name)
      && !/^(?:market_ai_sessions|market_ai_messages|market_ai_brasil_imports_(?:entity_catalog|entity_aliases|geography_catalog))$/.test(call.name),
  ).length,
  dataRpcs: state.calls.filter(call =>
    call.kind === "rpc"
       && !/^(?:sync_paid_plan_ai_credits|commit_market_ai_paid_turn_v6|find_market_ai_paid_turn_v1|market_ai_.*catalog)/.test(call.name),
  ).length,
  commits: state.calls.filter(call =>
     call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v6",
  ).length,
  credits: state.credits,
});

beforeEach(() => {
  state.filtros = {
    pais: "Brasil",
    direcao: "importacao",
    produtos: ["VINHOS"],
    _validatedRankingIntent: {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [],
      rank_by: "value",
      ano: 2024,
      top_n: 10,
    },
  };
  state.credits = 3;
  state.calls.length = 0;
  state.completions = 0;
  state.committed = null;
});

describe("Stage 4 HTTP Market AI contract", () => {
  it.each([
    ["Em março de 2025", { ano: 2025, mes: 3, mes_fim: 3, top_n: 15 }],
    ["Em março", { ano: 2024, mes: 3, mes_fim: 3, top_n: 15 }],
    ["Top 20", { ano: 2024, top_n: 20 }],
  ])("previews %s as an edit without charging", async (correction, expected) => {
    const first = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Quais são os principais distribuidores?",
      lang: "pt", filtros: state.filtros,
    });
    expect(first.body.pending_confirmation).toBe(true);
    const revised = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: correction, lang: "pt", filtros: state.filtros,
    });
    expect(revised.status).toBe(200);
    expect(revised.body.pending_confirmation).toBe(true);
    expect((state.filtros._pendingMarketIntentConfirmation as any).intent).toMatchObject(expected);
    expect(revised.body.answer).toContain(String(expected.ano));
    if ("mes" in expected) expect(revised.body.answer).toContain("mês 3");
    if (correction === "Top 20") expect(revised.body.answer).toContain("Top 20");
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });

  it("keeps a rejected pending scope unpaid and previews the corrected period before execution", async () => {
    const initial = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quais são os principais distribuidores?",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(initial.body.pending_confirmation).toBe(true);
    const oldHash = (state.filtros._pendingMarketIntentConfirmation as any).plan_hash;
    const rejected = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Não", lang: "pt", filtros: state.filtros,
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.answer).toMatch(/corrigir/);
    expect((state.filtros._pendingMarketIntentConfirmation as any).plan_hash).toBe(oldHash);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);

    const corrected = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Em 2025", lang: "pt", filtros: state.filtros,
    });
    expect(corrected.status).toBe(200);
    expect(corrected.body.pending_confirmation).toBe(true);
    expect(corrected.body.answer).toContain("2025");
    expect((state.filtros._pendingMarketIntentConfirmation as any).intent).toMatchObject({
      ano: 2025, dimension: "distribuidor", rank_by: "value",
    });
    expect((state.filtros._pendingMarketIntentConfirmation as any).plan_hash).not.toBe(oldHash);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });

  it("asks, alters, reconfirms, executes and charges exactly once", async () => {
    const initial = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quais são os principais distribuidores?",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(initial.status).toBe(200);
    expect(initial.body.pending_confirmation).toBe(true);
    expect(state.completions).toBe(0);
    expect(state.calls.some(call => call.kind === "commit")).toBe(false);
    const firstHash = String((state.filtros._pendingMarketIntentConfirmation as any)?.plan_hash);
    expect(firstHash).toMatch(/^[a-f0-9]{64}$/);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(surfaceSnapshot()).toEqual({ model: 0, sourceReads: 0, dataRpcs: 0, commits: 0, credits: 3 });

    const toolCallsBeforeAlter = state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_brasil_imports_filtered",
    ).length;
    const altered = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Alterar pesquisa",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(altered.status).toBe(200);
    expect(state.filtros._pendingMarketIntentConfirmation).toBeTruthy();
    expect((state.filtros._pendingMarketIntentConfirmation as any).plan_hash).toBe(firstHash);
    expect(state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_brasil_imports_filtered",
    )).toHaveLength(toolCallsBeforeAlter);
    expect(state.credits).toBe(3);
    expect(state.completions).toBe(0);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(surfaceSnapshot()).toEqual({ model: 0, sourceReads: 0, dataRpcs: 0, commits: 0, credits: 3 });

    const revised = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quais são os principais distribuidores por volume em 2024?",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(revised.status).toBe(200);
    expect(revised.body.pending_confirmation).toBe(true);
    const secondHash = String((state.filtros._pendingMarketIntentConfirmation as any)?.plan_hash);
    expect(secondHash).toMatch(/^[a-f0-9]{64}$/);
    expect(secondHash).not.toBe(firstHash);
    expect((state.filtros._pendingMarketIntentConfirmation as any).intent.rank_by).toBe("volume");
    expect((state.filtros._pendingMarketIntentConfirmation as any).intent.ano).toBe(2024);
    expect((state.filtros._pendingMarketIntentConfirmation as any).intent.dimension).toBe("distribuidor");
    expect(state.credits).toBe(3);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(surfaceSnapshot()).toEqual({ model: 0, sourceReads: 0, dataRpcs: 0, commits: 0, credits: 3 });

    const executed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Confirmar e consultar",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(executed.status).toBe(200);
    expect(state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_brasil_imports_filtered",
    ).length).toBeGreaterThan(0);
    expect(state.credits).toBe(2);
    const commits = state.calls.filter(call =>
       call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v6",
    );
    expect(commits).toHaveLength(1);
    expect((commits[0].args as any).p_actor_id).toBe(state.userId);
    expect((commits[0].args as any).p_company_id).toBeNull();
    expect((commits[0].args as any).p_receipt.confirmation_plan_hash).toBe(
      (commits[0].args as any).p_execution_plan.plan_hash,
    );
    expect((commits[0].args as any).p_receipt.plan_hash).toBe(
      (commits[0].args as any).p_execution_plan.plan_hash,
    );
    expect((commits[0].args as any).p_receipt.charged).toBe(true);

    const callsAfterExecution = state.calls.length;
    const toolCallsAfterExecution = state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_brasil_imports_filtered",
    ).length;
    const replay = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Confirmar e consultar",
      lang: "pt",
      filtros: state.filtros,
      turn_id: executed.body.turn_id,
      plan_hash: executed.body.plan_hash,
    });
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.answer).toBe(executed.body.answer);
    expect(state.credits).toBe(2);
    expect(state.calls.filter(call =>
       call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v6",
    )).toHaveLength(1);
    expect(state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_brasil_imports_filtered",
    )).toHaveLength(toolCallsAfterExecution);
    expect(state.calls.length).toBeGreaterThanOrEqual(callsAfterExecution);
  });

  it("blocks named Argentina exporter totals before any data RPC", async () => {
    state.filtros = {
      pais: "Argentina",
      direcao: "exportacao",
      produtos: ["VINHOS"],
    };

    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Qual foi o valor e o volume da Bodega Norton nos últimos 12 meses?",
      lang: "pt",
      filtros: state.filtros,
    });

    expect(response.status).toBe(200);
    expect(response.body.answer).toMatch(/Totais absolutos, valores e volumes.*confidenciais/i);
    expect(state.completions).toBe(0);
    expect(state.credits).toBe(3);
    expect(state.calls.filter(call =>
      call.kind === "rpc"
      && [
        "market_ai_exact_trade_totals",
        "market_ai_filtered_exp_argentina",
        "market_ai_aggregates_exp_argentina",
      ].includes(call.name),
    )).toHaveLength(0);
  });
});