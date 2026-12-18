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
  modelError: false,
  portfolioRows: null as any[] | null,
  portfolioError: null as unknown,
  history: [] as any[],
  pilotIntentMode: false,
  interpretedIntent: null as Record<string, unknown> | null,
  rollingFixture: false,
  committed: null as { turn_id: string; plan_hash: string; answer_content: string } | null,
}));

vi.mock("../lib/planCheck.js", () => ({
  resolveUserIdOptional: vi.fn(async () => state.userId),
  requireAdminPermission: vi.fn(async () => true),
}));
vi.mock("../lib/marketAiAccess.js", () => ({
  getMarketAiAccessStatus: vi.fn(async () => ({ has_access: true })),
}));
vi.mock("../lib/marketAiBaseInfo.js", async importOriginal => {
  const actual = await importOriginal<typeof import("../lib/marketAiBaseInfo.js")>();
  return {
    ...actual,
    getBaseCoverage: async (table: string) => state.rollingFixture
      ? { anoMin: 2024, anoMax: 2026, ultimoMes: 9, ultimoMesNome: "setembro" }
      : actual.getBaseCoverage(table),
  };
});
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from: (table: string) => {
      state.calls.push({ kind: "from", name: table });
      let operation = "select";
      const chain: any = {};
      for (const method of ["select", "eq", "order", "limit", "range", "or", "gte", "lte", "in", "ilike"]) {
        chain[method] = (...args: unknown[]) => {
          operation = method;
          if (state.rollingFixture && table === "market_brasil_imports") {
            state.calls.push({ kind: method, name: table, args });
          }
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
        if (table === "market_ai_messages") return Promise.resolve({ data: state.history, error: null, count: 0 }).then(resolve);
        if (table === "market_brasil_imports") {
          return Promise.resolve({
            data: state.portfolioRows ?? [{ entity: "Cantu Importadora", share_pct: 42.5, avg_price_c9l: 18.4 }],
            error: state.portfolioError,
            count: state.portfolioRows?.length ?? 1,
          }).then(resolve);
        }
        if (table === "EXP_ARGENTINA") {
          return Promise.resolve({ data: [], error: null, count: 200535 }).then(resolve);
        }
        return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve);
      };
      return chain;
    },
    rpc: async (name: string, args: unknown) => {
      state.calls.push({ kind: "rpc", name, args });
      if (name === "commit_market_ai_paid_turn_v7") {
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
      if (name === "market_ai_filtered_exp_argentina") {
        const dimension = (args as any)?.p_dimension;
        return {
          data: [{
            entity: dimension === "pais_destino" ? "BRASIL" : "BODEGA NORTON",
            share_pct: 42.5,
            fob_usd: 100000,
            volume_cx9l: 25,
          }],
          error: null,
        };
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
    chat = { completions: { create: async (request: any) => {
      state.completions += 1;
      if (state.modelError) throw new Error("UNSUPPORTED_MODEL");
      if (state.interpretedIntent && request.tools?.[0]?.function?.name === "validate_market_query_intent") {
        return { choices: [{ message: { tool_calls: [{ function: {
          name: "validate_market_query_intent", arguments: JSON.stringify(state.interpretedIntent),
        } }] } }] };
      }
      if (state.pilotIntentMode && request.tools?.[0]?.function?.name === "validate_market_query_intent") {
        const initial = String(request.messages?.at(-1)?.content).includes("PERGUNTA ATUAL:\nPode analisar este mercado?");
        return { choices: [{ message: { tool_calls: [{ function: {
          name: "validate_market_query_intent",
          arguments: JSON.stringify(initial
            ? { action: "clarify", missing_fields: ["dimension"], filters: [], clarification: "Explique toda a análise desejada." }
            : { action: "ranking", dimension: "distribuidor", dimensions: ["distribuidor"], filters: [], rank_by: "value", ano: 2024, top_n: 15, confidence: 1, ambiguities: [], unsupported_filters: [], missing_fields: [] }),
        } }] } }] };
      }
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
       && !/^(?:sync_paid_plan_ai_credits|commit_market_ai_paid_turn_v7|find_market_ai_paid_turn_v1|market_ai_.*catalog)/.test(call.name),
  ).length,
  commits: state.calls.filter(call =>
     call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7",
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
  state.modelError = false;
  state.portfolioRows = null;
  state.portfolioError = null;
  state.history = [];
  state.pilotIntentMode = false;
  state.interpretedIntent = null;
  state.rollingFixture = false;
  state.committed = null;
  delete process.env.MARKET_AI_PILOT_SEED;
  delete process.env.MARKET_AI_PILOT_PERCENT;
});

describe("Stage 4 HTTP Market AI contract", () => {
  it("returns an interpreter outage before reading data or charging a credit", async () => {
    delete state.filtros._validatedRankingIntent;
    state.modelError = true;

    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Pode analisar este mercado?",
      lang: "pt",
      filtros: state.filtros,
    });

    expect(response.status).toBe(503);
    expect(response.body.error).toContain("Não consegui interpretar");
    expect(response.body.error).toContain("Nenhum crédito foi descontado");
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.calls.some(call =>
      call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7",
    )).toBe(false);
    expect(state.credits).toBe(3);
  });

  it("applies a price-only edit to the pending ranking without losing its scope", async () => {
    state.interpretedIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "tipo", val: "BRANCO" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      rank_by: "volume",
      rank_metrics: ["volume"],
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    };
    const initial = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quem são os 15 principais produtores de vinho branco?",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(initial.body.pending_confirmation).toBe(true);

    const editPrompt = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Alterar pesquisa",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(editPrompt.body.answer).toContain("Diga o que deseja adicionar");
    const completionsBeforePriceEdit = state.completions;

    const revised = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Preço acima de 40 dólares a caixa",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(revised.status).toBe(200);
    expect(revised.body.pending_confirmation).toBe(true);
    expect(revised.body.answer).toContain("Preço US$/C9L: ≥ 40");
    expect(revised.body.answer).not.toContain("participação no volume");

    const pending = state.filtros._pendingMarketIntentConfirmation as any;
    expect(pending.intent.dimension).toBe("produtor");
    expect(pending.intent.filters).toEqual([
      { dim: "tipo", val: "BRANCO" },
      { dim: "descricao_ncm", val: "VINHOS" },
    ]);
    expect(pending.intent).toMatchObject({
      rank_by: "value",
      rank_metrics: ["value"],
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
    });
    expect(state.completions).toBe(completionsBeforePriceEdit);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });

  it("confirms a fresh price-per-case ranking without treating the denominator as volume", async () => {
    state.interpretedIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "tipo", val: "BRANCO" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      rank_by: "volume",
      rank_metrics: ["value", "volume"],
      metric: "both",
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    };

    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quem são os 15 principais produtores de vinho branco com preço acima de 40 dólares a caixa?",
      lang: "pt",
      filtros: state.filtros,
    });

    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    expect(preview.body.answer).toContain("Preço US$/C9L: ≥ 40");
    expect(preview.body.answer).toContain("Métricas: participação no valor FOB (%)");
    expect(preview.body.answer).not.toContain("participação no volume");
    const pending = state.filtros._pendingMarketIntentConfirmation as any;
    expect(pending.intent).toMatchObject({
      dimension: "produtor",
      rank_by: "value",
      rank_metrics: ["value"],
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
    });
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });

  it("does not ask for clarification when the model misreads an explicit price per case", async () => {
    state.interpretedIntent = {
      action: "clarify",
      clarification: "A expressão preço por caixa não deixa claro o critério.",
      confidence: 1,
      ambiguities: ["unidade de preço"],
      unsupported_filters: [],
    };
    const completionsBefore = state.completions;

    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quem são os 15 principais produtores de vinho branco com preço acima de 40 dólares a caixa em 2025?",
      lang: "pt",
      filtros: state.filtros,
    });

    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    expect(preview.body.answer).toContain("Preço US$/C9L: ≥ 40");
    expect(preview.body.answer).toContain("Período: 2025");
    const pending = state.filtros._pendingMarketIntentConfirmation as any;
    expect(pending.intent).toMatchObject({
      dimension: "produtor",
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "BRANCO" },
      ],
      ano: 2025,
      rank_by: "value",
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
    });
    expect(state.completions).toBe(completionsBefore);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });

  it("does not execute an old pending ranking after refusing an unavailable sell-out question", async () => {
    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Quais são os principais distribuidores?",
      lang: "pt", filtros: state.filtros,
    });
    expect(preview.body.pending_confirmation).toBe(true);
    const unavailable = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Quais as quotas de sell-out por segmento?",
      lang: "pt", filtros: state.filtros,
    });
    expect(unavailable.body.answer).toContain("não vendas ao consumidor");
    expect(state.filtros._pendingMarketIntentConfirmation).toBeUndefined();
    const stale = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar",
      turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
      lang: "pt", filtros: state.filtros,
    });
    expect(stale.status).toBe(409);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });

  it.each([
    ["Brasil", "exportacao", "Quais os distribuidores do Paraguai?", /distribuidores/i],
    ["Argentina", "exportacao", "E de distribuidores?", /distribuidores/i],
    ["Brasil", "importacao", "Quais as quotas de sell-out de vinho português por segmento?", /sell-out/i],
  ])("rejects an unavailable answer before model, data dispatch or debit: %s %s", async (pais, direcao, question, expected) => {
    state.filtros = { pais, direcao, produtos: ["VINHOS"] };
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question, lang: "pt", filtros: state.filtros,
    });
    expect(response.status).toBe(200);
    expect(response.body.answer).toMatch(expected);
    expect(response.body.answer).toContain("não consome crédito");
    expect(response.body.pending_confirmation).not.toBe(true);
    expect(state.completions).toBe(0);
    expect(state.calls.filter(call => call.kind === "rpc" && call.name !== "sync_paid_plan_ai_credits")).toEqual([]);
    expect(state.calls.filter(call => call.kind === "from" && ["EXP_BRASIL", "EXP_ARGENTINA", "market_brasil_imports"].includes(call.name))).toEqual([]);
    expect(state.credits).toBe(3);
  });

  it.each([
    ["Quais os principais exportadores?", "pais_origem", "produtor", "marca"],
    ["Quais as maiores importadoras de vinho português nos últimos 18 meses?", "rotulo", "distribuidor", "distribuidor"],
  ])("does not allow a model to replace the requested company dimension: %s", async (question, wrongDimension, dimension, rpcDimension) => {
    delete state.filtros._validatedRankingIntent;
    state.rollingFixture = question.includes("18");
    if (state.rollingFixture) state.portfolioRows = [{
      ID: 1, ANO: 2026, "MÊS": "F-JUN", "PROVÁVEL DISTRIBUIDOR": "CANTU",
      "PAIS ORIGEM": "PORTUGAL", DESCRICAO_NCM: "VINHOS", "FOB US$": 100, C9L: 5,
    }];
    state.interpretedIntent = {
      action: "ranking", dimension: wrongDimension, dimensions: [wrongDimension],
      filters: question.includes("português") ? [{ dim: "pais_origem", val: "PORTUGAL" }] : [],
      rolling_months: question.includes("18") ? 18 : undefined,
      rank_by: "value", top_n: 15, confidence: 1, ambiguities: [], unsupported_filters: [],
    };
    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question, lang: "pt", filtros: state.filtros,
    });
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    const pending = state.filtros._pendingMarketIntentConfirmation as any;
    expect(pending.intent.dimension).toBe(dimension);
    expect(pending.intent.dimensions).toEqual([dimension]);
    if (question.includes("português")) expect(pending.intent.filters).toContainEqual({ dim: "pais_origem", val: "PORTUGAL" });
    if (question.includes("18")) expect(pending.intent.rolling_months).toBe(18);
    expect(dataExecutionCalls()).toHaveLength(0);
    const confirmed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt", filtros: state.filtros,
      turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
    });
    expect(confirmed.status).toBe(200);
    const calls = state.calls.filter(call => call.kind === "rpc" && call.name === "market_brasil_imports_filtered");
    if (state.rollingFixture) {
      expect(calls).toHaveLength(0);
      expect(state.calls).toContainEqual({ kind: "gte", name: "market_brasil_imports", args: ["ANO", 2025] });
      expect(state.calls).toContainEqual({ kind: "lte", name: "market_brasil_imports", args: ["ANO", 2026] });
      expect(state.calls.some(call => call.kind === "select"
        && String(call.args).includes("PROVÁVEL DISTRIBUIDOR"))).toBe(true);
      expect(confirmed.body.answer).toContain("CANTU");
    } else {
      expect(calls.map(call => (call.args as any).p_dimension)).toContain(rpcDimension);
    }
    expect(state.credits).toBe(2);
    const commit = state.calls.find(call => call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7")?.args as any;
    expect(commit.p_execution_plan.intent.dimension).toBe(dimension);
    expect(commit.p_receipt.plan_hash).toBe(preview.body.plan_hash);
    expect(commit.p_receipt.evidence.executed_blocks).toEqual(commit.p_execution_plan.execution.required_blocks);
  });

  const portfolioQuestion = "Apresenta uma lista das 15 maiores importadores de vinho do brasil no ano de 2025, da maior para a menor, dizendo quantas vinicolas portuguesas têm cada uma e quais as vinicolas/empresas que importam";
  it("confirms and executes both the overall importer ranking and the complete Portuguese portfolios, charging once", async () => {
    state.portfolioRows = Array.from({ length: 27 }, (_, i) => ({
      "PROVÁVEL DISTRIBUIDOR": "Cantu Importadora", "MARCA RELATORIO": `ADEGA ${i % 26}`, "PAIS ORIGEM": "PORTUGAL",
    }));
    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: portfolioQuestion, lang: "pt", filtros: state.filtros,
    });
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    expect(preview.body.answer).toContain("PORTUGAL");
    expect(preview.body.answer).toContain("apenas o detalhamento");
    expect(preview.body.answer).toContain("2025");
    expect(preview.body.answer).not.toContain("pais_origem: BRASIL");
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
    const confirmed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt", filtros: state.filtros,
      turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.answer).toContain("**26**");
    expect(confirmed.body.answer).toContain("ADEGA 25");
    expect(confirmed.body.answer).toContain("2025");
    expect(state.credits).toBe(2);
    const commit = state.calls.find(call => call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7")?.args as any;
    expect(commit.p_receipt).toMatchObject({ pre_ok: true, post_ok: true, charged: true });
    expect(commit.p_receipt.evidence.executed_blocks).toHaveLength(2);
    expect(state.calls.filter(call => call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7")).toHaveLength(1);
    const ranking = state.calls.find(call => call.kind === "rpc" && call.name === "market_brasil_imports_filtered"
      && (call.args as any)?.p_dimension === "distribuidor")?.args as any;
    expect(ranking).toMatchObject({ p_dimension: "distribuidor", p_top_n: 15, p_ano_corte: 2025, p_ano_fim: 2025 });
    expect(Object.values(ranking)).not.toContain("PORTUGAL");
    expect(Object.values(ranking)).not.toContain("BRASIL");
  });

  it("recovers a legacy empty-result request for similar options and confirms it for free without dropping its requirements", async () => {
    delete state.filtros._validatedRankingIntent;
    state.history = [
      { role: "assistant", content: "NÃO ENCONTRADO NA BASE. Rótulo BRASIL NO ANO DE 2025, país de origem BRASIL." },
      { role: "user", content: portfolioQuestion },
    ];
    const reply = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Procure opções semelhantes que realmente existam nesta base.",
      lang: "pt", filtros: state.filtros,
    });
    expect(reply.status).toBe(200);
    expect(reply.body.pending_confirmation).toBe(true);
    expect(reply.body.answer).toContain("2025");
    expect(reply.body.answer).toContain("Top 15");
    expect(reply.body.answer).toContain("PORTUGAL");
    expect(reply.body.answer).toContain("nomes e quantidade");
    expect(reply.body.answer).not.toContain("pais_origem: BRASIL");
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
    state.portfolioRows = [{ "PROVÁVEL DISTRIBUIDOR": "Cantu Importadora", "MARCA RELATORIO": "ADEGA RECUPERADA", "PAIS ORIGEM": "PORTUGAL" }];
    const confirmed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt", filtros: state.filtros,
      turn_id: reply.body.turn_id, plan_hash: reply.body.plan_hash,
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.answer).toContain("ADEGA RECUPERADA");
    expect(confirmed.body.answer).toContain("2025");
    expect(state.credits).toBe(2);
  });

  it("keeps the latest validated period when retrying a corrected portfolio, not the earlier original year", async () => {
    state.filtros._validatedRankingIntent = {
      action: "ranking", dimension: "distribuidor", dimensions: ["distribuidor"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "value", ano: 2024, top_n: 15, producer_portfolio_country: "PORTUGAL",
    };
    state.history = [{ role: "user", content: portfolioQuestion }];
    const reply = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Procure opções semelhantes que realmente existam nesta base.",
      lang: "pt", filtros: state.filtros,
    });
    expect(reply.body.pending_confirmation).toBe(true);
    expect(reply.body.answer).toContain("2024");
    expect(reply.body.answer).not.toContain("2025");
    expect(reply.body.answer).toContain("PORTUGAL");
    expect(dataExecutionCalls()).toHaveLength(0);
  });

  it("keeps credits and the confirmed plan intact if the producer details fail", async () => {
    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: portfolioQuestion, lang: "pt", filtros: state.filtros,
    });
    state.portfolioError = { message: "producer source unavailable" };
    const confirmed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt", filtros: state.filtros,
      turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
    });
    expect(confirmed.status).toBeGreaterThanOrEqual(500);
    expect(state.credits).toBe(3);
    expect(state.filtros._pendingMarketIntentConfirmation).toBeTruthy();
    expect(state.calls.filter(call => call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7")).toHaveLength(0);
  });

  it("does not send a contextless similar-options request to a free-ranking fallback", async () => {
    delete state.filtros._validatedRankingIntent;
    const reply = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Procure opções semelhantes que realmente existam nesta base.",
      lang: "pt", filtros: state.filtros,
    });
    expect(reply.status).toBe(200);
    expect(reply.body.answer).toContain("reformule");
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.completions).toBe(0);
    expect(state.credits).toBe(3);
  });

  it("shows a receipt even for a simple Brasil Importação search before any data query", async () => {
    const preview = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quais são os principais distribuidores?",
      lang: "pt",
      filtros: state.filtros,
    });
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    expect(preview.body.answer).toContain("Brasil • Importação");
    expect(preview.body.answer).toContain("VINHOS");
    expect(preview.body.suggestions).toContain("Alterar pesquisa");
    expect(surfaceSnapshot()).toEqual({ model: 0, sourceReads: 0, dataRpcs: 0, commits: 0, credits: 3 });
    const confirmed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Confirmar e consultar",
      lang: "pt",
      filtros: state.filtros,
      turn_id: preview.body.turn_id,
      plan_hash: preview.body.plan_hash,
    });
    expect(confirmed.status).toBe(200);
    expect(state.credits).toBe(2);
    expect(state.calls.filter(call => call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7")).toHaveLength(1);
  });

  it("asks the existing ambiguity focally only in the variant, then lets both arms continue for free", async () => {
    const { pilotArm } = await import("../lib/marketAiPilot.js");
    process.env.MARKET_AI_PILOT_SEED = "test-pilot-seed";
    process.env.MARKET_AI_PILOT_PERCENT = "10";
    state.pilotIntentMode = true;
    for (const arm of ["control", "focused"] as const) {
      const id = Array.from({ length: 500 }, (_, i) => `pilot-user-${i}`)
        .find(candidate => pilotArm(candidate, "test-pilot-seed", 10) === arm);
      expect(id).toBeDefined();
      state.userId = id!;
      state.filtros = { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] };
      state.calls.length = 0;
      state.credits = 3;
      const initial = await request.post("/market-ai/chat").send({
        session_id: state.sessionId, question: "Pode analisar este mercado?",
        lang: "pt", filtros: state.filtros,
      });
      expect(initial.status).toBe(200);
      expect(initial.body.answer).toContain(arm === "focused" ? "Qual dimensão" : "Explique toda");
      expect((state.filtros._pendingProgressiveMarketIntent as any)?.pilot_focused).toBe(arm === "focused");
      expect(state.credits).toBe(3);
      expect(dataExecutionCalls()).toHaveLength(0);

      const continuation = await request.post("/market-ai/chat").send({
        session_id: state.sessionId, question: "Top distribuidores em 2024 por valor",
        lang: "pt", filtros: state.filtros,
      });
      expect(continuation.status).toBe(200);
      expect(continuation.body.answer).not.toMatch(/Ainda falta um dado essencial|Reformule a pergunta completa/);
      expect(Boolean(continuation.body.pending_confirmation || dataExecutionCalls().length)).toBe(true);
      expect((state.filtros._pendingProgressiveMarketIntent as any)?.pilot_focused).not.toBe(true);
    }
  });

  it("does not end a clarification that existed before the focused variant", async () => {
    const { pilotArm } = await import("../lib/marketAiPilot.js");
    process.env.MARKET_AI_PILOT_SEED = "test-pilot-seed";
    process.env.MARKET_AI_PILOT_PERCENT = "10";
    state.userId = Array.from({ length: 500 }, (_, i) => `pilot-user-${i}`)
      .find(candidate => pilotArm(candidate, "test-pilot-seed", 10) === "focused")!;
    state.pilotIntentMode = true;
    state.filtros = {
      pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"],
      _pendingProgressiveMarketIntent: {
        kind: "progressive_market_intent", table_name: "market_brasil_imports",
        original_question: "Pode analisar este mercado?",
        partial_intent: { action: "clarify", missing_fields: ["dimension"], filters: [] },
        missing_fields: ["dimension"], created_at: new Date().toISOString(),
      },
    };
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Pode analisar este mercado?",
      lang: "pt", filtros: state.filtros,
    });
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Explique toda");
    expect((state.filtros._pendingProgressiveMarketIntent as any).pilot_focused).toBe(false);
    expect(dataExecutionCalls()).toHaveLength(0);
    expect(state.credits).toBe(3);
  });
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
       call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7",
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
       call.kind === "rpc" && call.name === "commit_market_ai_paid_turn_v7",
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

  it("recovers an explicit Argentina exporter ranking from a poisoned pending importer draft", async () => {
    state.filtros = {
      pais: "Argentina",
      source: "brasil",
      direcao: "exportacao",
      periodo: "3",
      produtos: [],
      _pendingProgressiveMarketIntent: {
        kind: "progressive_market_intent",
        table_name: "EXP_ARGENTINA",
        original_question: "Quais os principais importadores argentinos por market share?",
        partial_intent: {
          action: "clarify",
          dimension: "importador",
          dimensions: ["importador"],
          filters: [],
          confidence: 1,
          clarification: "Este recorte usa um filtro que não existe nesta base: importadores.",
          missing_fields: [],
          unsupported_filters: [],
        },
        missing_fields: [],
      },
    };

    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question: "Quais os principais exportadores argentinos por market share?",
      lang: "pt",
      filtros: state.filtros,
    });

    expect(response.status).toBe(200);
    expect(state.completions).toBe(0);
    const filteredCalls = state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_ai_filtered_exp_argentina",
    );
    expect(filteredCalls.length).toBeGreaterThan(0);
    expect(filteredCalls.some(call => (call.args as any)?.p_dimension === "exportador")).toBe(true);
    const confirmedRankingCall = filteredCalls.at(-1)!;
    expect(confirmedRankingCall.args).toMatchObject({ p_dimension: "exportador" });
    expect((confirmedRankingCall.args as any).p_mes).toBeNull();
    expect(Object.entries(confirmedRankingCall.args as object).some(([key, value]) =>
      key.startsWith("p_filter") && value != null,
    )).toBe(false);
    expect(response.body.answer).toContain("BODEGA NORTON");
    expect(response.body.answer).not.toMatch(/filtro que não existe|importadores/i);
    expect(state.filtros._pendingProgressiveMarketIntent).toBeUndefined();
    expect(state.credits).toBe(2);
  });

  it.each([
    "Quais os principais destinos do vinho argentino?",
    "Quais os principais destinos?",
    "Quais os principais destinos de vinho?",
  ])("answers the general Argentina destination ranking without requiring a wine clarification: %s", async question => {
    state.filtros = {
      pais: "Argentina",
      source: "brasil",
      direcao: "exportacao",
      periodo: "3",
      produtos: [],
      _pendingProgressiveMarketIntent: {
        kind: "progressive_market_intent",
        table_name: "EXP_ARGENTINA",
        original_question: "Quais os principais destinos do vinho argentino?",
        partial_intent: {
          action: "clarify",
          dimension: "pais_destino",
          dimensions: ["pais_destino"],
          filters: [
            { dim: "exportador", val: "VINHO ARGENTINO" },
            { dim: "tipo", val: "WINE" },
          ],
          confidence: 0.5,
          missing_fields: ["dimension"],
        },
        missing_fields: ["dimension"],
      },
    };

    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId,
      question,
      lang: "pt",
      filtros: state.filtros,
    });

    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("BRASIL");
    expect(response.body.answer).not.toMatch(/especifique|vinho argentino/i);
    expect(state.filtros._pendingProgressiveMarketIntent).toBeUndefined();
    expect(state.credits).toBe(2);
    const filteredCall = state.calls.find(call =>
      call.kind === "rpc" && call.name === "market_ai_filtered_exp_argentina",
    );
    expect(filteredCall?.args).toMatchObject({ p_dimension: "pais_destino" });
    expect(state.calls.filter(call =>
      call.kind === "rpc" && call.name === "market_ai_filtered_exp_argentina",
    ).some(call => Object.values(call.args as object).includes("VINHO ARGENTINO"))).toBe(false);
  });

  it("answers the complete reported destination sequence without inventing an exporter", async () => {
    state.filtros = {
      pais: "Argentina", source: "brasil", direcao: "exportacao",
      periodo: "3", produtos: [],
    };
    for (const question of [
      "Quais os principais destinos do vinho argentino?",
      "Quais os principais destinos?",
      "Quais os principais destinos de vinho?",
    ]) {
      const start = state.calls.length;
      const response = await request.post("/market-ai/chat").send({
        session_id: state.sessionId, question, lang: "pt", filtros: state.filtros,
      });
      expect(response.status).toBe(200);
      expect(response.body.answer).toContain("BRASIL");
      expect(response.body.answer).not.toMatch(/NÃO ENCONTRADO|especificar|exportadores = VINHO ARGENTINO/i);
      const rankings = state.calls.slice(start).filter(call =>
        call.kind === "rpc" && call.name === "market_ai_filtered_exp_argentina",
      );
      expect(rankings.length).toBeGreaterThan(0);
      for (const call of rankings) {
        expect(call.args).toMatchObject({ p_dimension: "pais_destino" });
        expect(Object.values(call.args as object)).not.toContain("VINHO ARGENTINO");
      }
    }
    expect(state.completions).toBe(0);
    expect(state.credits).toBe(0);
  });

  it.each([
    ["E de distribuidores?", "pt"],
    ["E os distribuidores?", "pt"],
    ["E de importadores?", "pt"],
    ["And distributors?", "en"],
    ["Y los distribuidores?", "es"],
    ["Et les distributeurs ?", "fr"],
    ["E i distributori?", "it"],
  ])("explains missing Argentina actor data without querying or charging: %s", async (question, lang) => {
    state.filtros = {
      pais: "Argentina", source: "brasil", direcao: "exportacao",
      periodo: "3", produtos: [],
      _validatedRankingIntent: {
        action: "ranking", dimension: "exportador", dimensions: ["exportador"],
        filters: [{ dim: "pais_destino", val: "BRASIL" }],
        rank_by: "value", ano: 2025, top_n: 15,
      },
    };
    const previous = structuredClone(state.filtros._validatedRankingIntent);
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question, lang, filtros: state.filtros,
    });
    expect(response.status).toBe(200);
    expect(response.body.answer).toMatch(/distrib/i);
    expect(response.body.answer).not.toContain("BODEGA NORTON");
    expect(state.credits).toBe(3);
    expect(state.completions).toBe(0);
    expect(state.calls.some(call => call.kind === "rpc"
      && /market_ai_filtered_exp_argentina|commit_market_ai_paid_turn|deduct/.test(call.name))).toBe(false);
    expect(state.filtros._validatedRankingIntent).toEqual(previous);
    expect(state.filtros._pendingProgressiveMarketIntent).toBeUndefined();

    if (lang === "pt") {
      const followUp = await request.post("/market-ai/chat").send({
        session_id: state.sessionId, question: "E por tipos?", lang, filtros: state.filtros,
      });
      expect(followUp.status).toBe(200);
      expect(followUp.body.pending_confirmation).toBe(true);
      expect((state.filtros._pendingMarketIntentConfirmation as any)?.intent).toMatchObject({
        dimension: "tipo", filters: [{ dim: "pais_destino", val: "BRASIL" }], ano: 2025,
      });
      expect(state.credits).toBe(3);
      const confirmed = await request.post("/market-ai/chat").send({
        session_id: state.sessionId, question: "Confirmar e consultar", lang, filtros: state.filtros,
      });
      expect(confirmed.status).toBe(200);
      expect(state.calls.some(call => call.kind === "rpc"
        && call.name === "market_ai_filtered_exp_argentina"
        && (call.args as any)?.p_dimension === "tipo")).toBe(true);
      expect(state.credits).toBe(2);
    }
  });

  it.each([
    "Quais os principais exportadores argentinos por market share?",
    "Quais os principais exportadores?",
  ])("recognizes a fresh exporter question without unsupported trade roles: %s", async question => {
    state.filtros = {
      pais: "Argentina", source: "brasil", direcao: "exportacao",
      periodo: "3", produtos: [],
    };
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question, lang: "pt", filtros: state.filtros,
    });
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("BODEGA NORTON");
    expect(response.body.answer).not.toMatch(/filtro que não existe|importadores|distribuidores/i);
    expect(state.completions).toBe(0);
    expect(state.credits).toBe(2);
  });

  it.each([
    ["Quais são os principais destinos de RUTINI WINES?", [{ dim: "exportador", val: "RUTINI WINES" }]],
    ["Quais são os principais destinos de espumantes?", [{ dim: "tipo", val: "SPARKLING" }]],
    ["E espumantes?", [{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "SPARKLING" }]],
  ])("uses the exact Argentina scope in confirmation and execution: %s", async (question, filters) => {
    state.filtros = {
      pais: "Argentina", source: "brasil", direcao: "exportacao", periodo: "3", produtos: [],
      _validatedRankingIntent: {
        action: "ranking", dimension: "pais_destino", dimensions: ["pais_destino"],
        filters: [{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "WINE" }],
        rank_by: "value", ano: 2025, top_n: 15,
      },
    };
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question, lang: "pt", filtros: state.filtros,
    });
    expect(response.status).toBe(200);
    expect(response.body.pending_confirmation).toBe(true);
    expect((state.filtros._pendingMarketIntentConfirmation as any)?.intent).toMatchObject({
      dimension: "pais_destino", filters, ano: 2025,
    });
    expect(state.credits).toBe(3);
    expect(state.calls.filter(call => call.kind === "rpc" && call.name === "market_ai_filtered_exp_argentina")).toHaveLength(0);
    const confirmed = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt", filtros: state.filtros,
    });
    expect(confirmed.status).toBe(200);
    const calls = state.calls.filter(call => call.kind === "rpc" && call.name === "market_ai_filtered_exp_argentina");
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const args = call.args as Record<string, unknown>;
      expect(args.p_dimension).toBe("pais_destino");
      const executedFilters = [1, 2, 3, 4, 5, 6]
        .filter(index => args[`p_filter_dim_${index}`])
        .map(index => ({ dim: args[`p_filter_dim_${index}`], val: args[`p_filter_val_${index}`] }));
      expect(executedFilters).toEqual(filters);
    }
    expect(state.completions).toBe(0);
    expect(state.credits).toBe(2);
  });

  it.each([
    ["Quais dimensões e filtros estão disponíveis nesta base?", "pt", "país de destino"],
    ["Which dimensions and filters are available in this dataset?", "en", "destination country"],
    ["Qué dimensiones y filtros están disponibles en esta base?", "es", "país de destino"],
    ["Quelles dimensions et filtres sont disponibles dans cette base ?", "fr", "pays de destination"],
    ["Quali dimensioni e filtri sono disponibili in questa base?", "it", "paese di destinazione"],
  ])("answers Argentina capabilities for free even without credits: %s", async (question, lang, destinationLabel) => {
    state.credits = 0;
    state.filtros = {
      pais: "Argentina", source: "brasil", direcao: "exportacao", periodo: "3", produtos: [],
      _validatedRankingIntent: {
        action: "ranking", dimension: "pais_destino", filters: [{ dim: "exportador", val: "RUTINI WINES" }],
        rank_by: "value", ano: 2025, top_n: 15,
      },
    };
    const previous = structuredClone(state.filtros._validatedRankingIntent);
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question, lang, filtros: state.filtros,
    });
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain(destinationLabel);
    expect(response.body.answer).toContain("SPARKLING");
    expect(response.body.answer).not.toMatch(/Período não disponível|garrafa/i);
    expect(state.completions).toBe(0);
    expect(state.credits).toBe(0);
    expect(state.filtros._validatedRankingIntent).toEqual(previous);
    expect(state.calls.some(call => call.kind === "rpc"
      && /market_ai_filtered|commit_market_ai_paid_turn|deduct/.test(call.name))).toBe(false);
  });
});