import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

type ImportRow = {
  ID: number;
  ANO: number;
  "MÊS": string;
  "MARCA COMPLETA": string;
  DESCRICAO_NCM: string;
  "FOB US$": number;
  C9L: number;
};

const state = vi.hoisted(() => ({
  sessionId: "label-session",
  userId: "label-user",
  filtros: {} as Record<string, unknown>,
  credits: 3,
  rows: [] as ImportRow[],
  catalog: [] as Array<{ dimension: string; normalized_value: string; display_value: string }>,
  aliases: [] as Array<{ dimension: string; normalized_alias: string; canonical_normalized_value: string; confirmed: boolean }>,
  queries: [] as Array<{ table: string; eq: Record<string, unknown>; in: Record<string, unknown[]>; gte: Record<string, unknown>; lte: Record<string, unknown> }>,
  messages: [] as Array<{ role: string; content: string }>,
  rpcs: [] as string[],
  paidCommits: [] as Array<Record<string, any>>,
  completions: 0,
  failImports: false,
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
      const query = {
        table, eq: {} as Record<string, unknown>, in: {} as Record<string, unknown[]>,
        gte: {} as Record<string, unknown>, lte: {} as Record<string, unknown>,
      };
      let limit: number | undefined;
      let range: [number, number] | undefined;
      const orders: Array<{ column: string; ascending: boolean }> = [];
      let operation = "select";
      const chain: any = {
        select: () => chain,
        eq: (column: string, value: unknown) => { query.eq[column] = value; return chain; },
        in: (column: string, values: unknown[]) => { query.in[column] = values; return chain; },
        gte: (column: string, value: unknown) => { query.gte[column] = value; return chain; },
        lte: (column: string, value: unknown) => { query.lte[column] = value; return chain; },
        order: (column: string, options: { ascending?: boolean } = {}) => {
          orders.push({ column, ascending: options.ascending !== false });
          return chain;
        },
        limit: (count: number) => { limit = count; return chain; },
        range: (start: number, end: number) => { range = [start, end]; return chain; },
        insert: (values: any) => {
          operation = "insert";
          if (table === "market_ai_messages") state.messages.push(...values);
          return chain;
        },
        update: (values: any) => {
          operation = "update";
          if (table === "market_ai_sessions" && values.filtros) state.filtros = values.filtros;
          return chain;
        },
        maybeSingle: async () => ({
          data: table === "market_ai_sessions"
            ? { id: state.sessionId, user_id: state.userId, filtros: state.filtros }
            : null,
          error: null,
        }),
        single: async () => ({ data: { id: state.sessionId }, error: null }),
        then: (resolve: (result: unknown) => unknown) => {
          state.queries.push(query);
          let data: any[] = [];
          if (operation === "select" && table === "market_ai_brasil_imports_entity_catalog") {
            data = state.catalog;
          } else if (operation === "select" && table === "market_ai_brasil_imports_entity_aliases") {
            data = state.aliases;
          } else if (operation === "select" && table === "market_brasil_imports") {
            data = state.rows;
          }
          data = data.filter(row =>
            Object.entries(query.eq).every(([key, value]) => row[key] === value)
            && Object.entries(query.in).every(([key, values]) => values.includes(row[key]))
            && Object.entries(query.gte).every(([key, value]) => row[key] >= (value as string | number))
            && Object.entries(query.lte).every(([key, value]) => row[key] <= (value as string | number)),
          );
          for (const { column, ascending } of orders.reverse()) {
            data = [...data].sort((a, b) => {
              const comparison = a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0;
              return ascending ? comparison : -comparison;
            });
          }
          if (range) data = data.slice(range[0], range[1] + 1);
          if (limit != null) data = data.slice(0, limit);
          return Promise.resolve({
            data, error: table === "market_brasil_imports" && state.failImports ? new Error("source query failed") : null,
            count: table === "market_ai_messages" ? 0 : data.length,
          }).then(resolve);
        },
      };
      return chain;
    },
    rpc: async (name: string, args?: Record<string, any>) => {
      state.rpcs.push(name);
      if (name === "commit_market_ai_paid_turn_v7") {
        state.paidCommits.push(args ?? {});
        if (state.credits <= 0) return { data: { charged: false, credits_remaining: 0, credits_total: 3 }, error: null };
        state.credits--;
        state.messages.push(
          { role: "user", content: args!.p_user_content },
          { role: "assistant", content: args!.p_assistant_content },
        );
        return {
          data: {
            charged: true, credits_remaining: state.credits, credits_total: 3,
            turn_id: args!.p_receipt.turn_id, assistant_message_id: "assistant-paid",
            usage_log_id: "usage-paid",
          },
          error: null,
        };
      }
      if (name === "find_market_ai_paid_turn_v1") {
        const committed = state.paidCommits.find(commit =>
          commit.p_receipt.turn_id === args?.p_turn_id
          && commit.p_receipt.plan_hash === args?.p_plan_hash
          && commit.p_session_id === args?.p_session_id,
        );
        return {
          data: committed ? {
            answer_content: committed.p_assistant_content,
            turn_id: committed.p_receipt.turn_id,
            user_id: args?.p_user_id,
            session_id: args?.p_session_id,
            plan_hash: committed.p_receipt.plan_hash,
            credits_remaining: state.credits,
            credits_total: 3,
            execution_plan: committed.p_execution_plan,
            receipt: committed.p_receipt,
          } : null,
          error: null,
        };
      }
      if (name === "sync_paid_plan_ai_credits") {
        return {
          data: {
            ia_remaining: state.credits, ia_total: 3, ia_one_time_credits: 0,
            search_remaining: 3, search_total: 3, search_period_start: "2026-09-01",
          },
          error: null,
        };
      }
      return { data: [], error: null };
    },
  }),
}));
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: async () => {
      state.completions++;
      throw new Error("Monthly label questions must not be turned into model rankings");
    } } };
  },
}));

import marketAiRouter from "../routes/marketAi.js";

const app = express();
app.use(express.json());
app.use(marketAiRouter);
const request = supertest(app);

const ask = (question: string, produtos = ["VINHOS"], period?: Record<string, unknown>) => request.post("/market-ai/chat").send({
  session_id: state.sessionId, question, lang: "pt",
  filtros: { pais: "Brasil", direcao: "importacao", produtos, ...(period ? { periodoConfig: period } : {}) },
});
const askConfirmed = async (question: string, produtos = ["VINHOS"], period?: Record<string, unknown>) => {
  const filtros = { pais: "Brasil", direcao: "importacao", produtos, ...(period ? { periodoConfig: period } : {}) };
  const preview = await request.post("/market-ai/chat").send({
    session_id: state.sessionId, question, lang: "pt", filtros,
  });
  if (!preview.body.pending_confirmation) return preview;
  return request.post("/market-ai/chat").send({
    session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt", filtros,
    turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
  });
};
const imported = () => state.queries.filter(query => query.table === "market_brasil_imports");
const noDebit = () => {
  expect(state.credits).toBe(3);
  expect(state.rpcs.some(name => /commit_market_ai_paid_turn|consume_ia_credit/.test(name))).toBe(false);
  expect(state.completions).toBe(0);
};
const paidOnce = (response: { body: Record<string, any> }) => {
  expect(state.credits).toBe(2);
  expect(response.body.pending_confirmation).not.toBe(true);
  expect(response.body.credits_remaining).toBe(2);
  expect(response.body.turn_id).toBeTruthy();
  expect(response.body.plan_hash).toBeTruthy();
  expect(state.paidCommits).toHaveLength(1);
  const commit = state.paidCommits[0];
  expect(commit.p_user_content).toBe(commit.p_receipt.question);
  expect(commit.p_receipt).toMatchObject({
    charged: true, pre_ok: true, post_ok: true,
    plan_hash: response.body.plan_hash,
    confirmation_required: true,
    confirmation_plan_hash: response.body.plan_hash,
  });
  expect(commit.p_receipt.evidence.executed_blocks).toEqual(
    commit.p_execution_plan.execution.required_blocks,
  );
  expect(commit.p_execution_plan.execution.tool_args[0].label).toBeTruthy();
  expect(state.messages.map(message => message.role)).toEqual(["user", "assistant", "user", "assistant"]);
  expect(state.completions).toBe(0);
};

beforeEach(() => {
  state.filtros = { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] };
  state.credits = 3;
  state.queries = [];
  state.messages = [];
  state.rpcs = [];
  state.paidCommits = [];
  state.completions = 0;
  state.failImports = false;
  state.catalog = [
    { dimension: "rotulo", normalized_value: "don melchor", display_value: "DON MELCHOR" },
    { dimension: "rotulo", normalized_value: "chateau belle", display_value: "CHÂTEAU BELLE" },
  ];
  state.aliases = [];
  state.rows = [
    { ID: 1, ANO: 2025, "MÊS": "A-JAN", "MARCA COMPLETA": "DON MELCHOR", DESCRICAO_NCM: "VINHOS", "FOB US$": 90, C9L: 10 },
    { ID: 2, ANO: 2025, "MÊS": "C-MAR", "MARCA COMPLETA": "DON MELCHOR", DESCRICAO_NCM: "VINHOS", "FOB US$": 60, C9L: 5 },
    { ID: 3, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "DON MELCHOR", DESCRICAO_NCM: "VINHOS", "FOB US$": 100, C9L: 5 },
    { ID: 4, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "DON MELCHOR", DESCRICAO_NCM: "VINHOS", "FOB US$": 300, C9L: 15 },
    { ID: 5, ANO: 2026, "MÊS": "L-DEZ", "MARCA COMPLETA": "DON MELCHOR", DESCRICAO_NCM: "CHAMPANHA", "FOB US$": 900, C9L: 1 },
  ];
});

describe("monthly label questions over HTTP", () => {
  it.each([
    "Última importação de Bico Amarelo em 2026",
    "Qual foi a última importação do rótulo Bico Amarelo em 2026?",
  ])("answers the latest recorded month instead of a circular label ranking: %s", async question => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "bico amarelo", display_value: "BICO AMARELO" });
    state.rows = [
      { ID: 1, ANO: 2026, "MÊS": "A-JAN", "MARCA COMPLETA": "BICO AMARELO", DESCRICAO_NCM: "VINHOS", "FOB US$": 999, C9L: 1 },
      { ID: 2, ANO: 2026, "MÊS": "I-SET", "MARCA COMPLETA": "BICO AMARELO", DESCRICAO_NCM: "VINHOS", "FOB US$": 100, C9L: 5 },
      { ID: 3, ANO: 2026, "MÊS": "I-SET", "MARCA COMPLETA": "BICO AMARELO", DESCRICAO_NCM: "VINHOS", "FOB US$": 300, C9L: 15 },
    ];
    const response = await askConfirmed(question);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("setembro de 2026");
    expect(response.body.answer).toContain("20.00");
    expect(response.body.answer).not.toMatch(/100%|Top 15|ranking/i);
    expect(imported().every(query => query.eq["MARCA COMPLETA"] === "BICO AMARELO")).toBe(true);
    paidOnce(response);
  });

  it("shows a persisted confirmation receipt before any source query or debit", async () => {
    const preview = await ask("preço no mês mais recente de Don Melchor");
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    expect(preview.body.answer).toContain("DON MELCHOR");
    expect(preview.body.suggestions).toEqual(["Confirmar e consultar", "Alterar pesquisa", "Cancelar"]);
    expect(preview.body.turn_id).toMatch(/[0-9a-f-]{36}/i);
    expect(preview.body.plan_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(state.filtros._pendingRecentLabelConfirmation).toMatchObject({
      kind: "brasil_recent_label_confirmation",
      label: "DON MELCHOR",
      turn_id: preview.body.turn_id,
      plan_hash: preview.body.plan_hash,
    });
    expect(imported()).toHaveLength(0);
    noDebit();
    expect(state.messages).toHaveLength(2);
  });

  it("cancels a pending monthly search for free without querying imports", async () => {
    const preview = await ask("preço no mês mais recente de Don Melchor");
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Cancelar", lang: "pt",
      filtros: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
    });
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Pesquisa cancelada");
    expect(state.filtros._pendingRecentLabelConfirmation).toBeUndefined();
    expect(imported()).toHaveLength(0);
    noDebit();
    expect(response.body.session_id).toBe(preview.body.session_id);
  });

  it("lets the user revise a pending query and presents a fresh plan without charge", async () => {
    const first = await ask("preço no mês mais recente de Don Melchor");
    const revise = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Alterar pesquisa", lang: "pt",
      filtros: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
    });
    expect(revise.status).toBe(200);
    expect(revise.body.answer).toContain("pergunta completa revisada");
    const revised = await ask("Em quais meses o rótulo Don Melchor entrou em 2025?");
    expect(revised.body.pending_confirmation).toBe(true);
    expect(revised.body.turn_id).not.toBe(first.body.turn_id);
    expect((state.filtros._pendingRecentLabelConfirmation as any).question).toContain("Em quais meses");
    expect(imported()).toHaveLength(0);
    noDebit();
  });

  it("rejects a mismatched confirmation hash and keeps the pending plan", async () => {
    const preview = await ask("preço no mês mais recente de Don Melchor");
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt",
      filtros: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
      turn_id: preview.body.turn_id, plan_hash: "0".repeat(64),
    });
    expect(response.status).toBe(409);
    expect(imported()).toHaveLength(0);
    expect((state.filtros._pendingRecentLabelConfirmation as any).plan_hash).toBe(preview.body.plan_hash);
    noDebit();
  });

  it("keeps a failed source query uncharged and pending for retry", async () => {
    const preview = await ask("preço no mês mais recente de Don Melchor");
    state.failImports = true;
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt",
      filtros: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
      turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
    });
    expect(response.status).toBe(503);
    expect(state.filtros._pendingRecentLabelConfirmation).toBeTruthy();
    expect(state.paidCommits).toHaveLength(0);
    noDebit();
  });

  it("answers an absent confirmation freely without querying imports", async () => {
    const response = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Confirmar", lang: "pt",
      filtros: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
    });
    expect(response.status).toBe(409);
    expect(response.body.error).toContain("confirmação expirou");
    expect(imported()).toHaveLength(0);
    noDebit();
  });

  it("replays the confirmed turn with its preview turn ID and immutable plan hash", async () => {
    const preview = await ask("preço no mês mais recente de Don Melchor");
    const confirmBody = {
      session_id: state.sessionId, question: "Confirmar e consultar", lang: "pt",
      filtros: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
      turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
    };
    const first = await request.post("/market-ai/chat").send(confirmBody);
    expect(first.status).toBe(200);
    expect(first.body.turn_id).toBe(preview.body.turn_id);
    expect(first.body.plan_hash).toBe(preview.body.plan_hash);
    expect(state.paidCommits).toHaveLength(1);
    const replay = await request.post("/market-ai/chat").send(confirmBody);
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.turn_id).toBe(first.body.turn_id);
    expect(replay.body.plan_hash).toBe(first.body.plan_hash);
    expect(state.paidCommits).toHaveLength(1);
    expect(state.credits).toBe(2);
    expect(state.messages).toHaveLength(4);
  });

  it("answers when Chilano was last imported with its own month and weighted price, not a ranking", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push(
      { ID: 6, ANO: 2025, "MÊS": "L-DEZ", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 300, C9L: 10 },
      { ID: 7, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 100, C9L: 5 },
      { ID: 8, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 300, C9L: 15 },
    );
    const response = await askConfirmed("Quando foi a ultima importação de Chilano?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("CHILANO, junho de 2026");
    expect(response.body.answer).toContain("US$ 20.00/C9L");
    expect(response.body.answer).toContain("não informa a data de uma operação individual");
    expect(response.body.answer).not.toMatch(/100.0%|participação do faturamento|ranking/i);
    expect(imported()).toHaveLength(2);
    expect(imported()[0]).toMatchObject({ eq: { "MARCA COMPLETA": "CHILANO" }, in: { DESCRICAO_NCM: ["VINHOS"] } });
    expect(imported()[1]).toMatchObject({ eq: { "MARCA COMPLETA": "CHILANO", ANO: 2026, "MÊS": "F-JUN" }, in: { DESCRICAO_NCM: ["VINHOS"] } });
    paidOnce(response);
  });

  it("handles the exact attached question with no product filter, without turning it into a label ranking", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push(
      { ID: 6, ANO: 2025, "MÊS": "L-DEZ", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 999, C9L: 1 },
      { ID: 7, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 100, C9L: 5 },
      { ID: 8, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 300, C9L: 15 },
    );
    const response = await askConfirmed("Quando foi a última importação do rotulo Chilano?", []);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("CHILANO, junho de 2026");
    expect(response.body.answer).toContain("US$ 20.00/C9L");
    expect(response.body.answer).not.toMatch(/999|100.0%|participação do faturamento|ranking/i);
    expect(imported()).toHaveLength(2);
    expect(imported()[1]).toMatchObject({ eq: { "MARCA COMPLETA": "CHILANO", ANO: 2026, "MÊS": "F-JUN" } });
    expect(imported()[1].in).toEqual({});
    paidOnce(response);
  });

  it("finds Toro Centenario when the question says 'do rotulo de Toro Centenario' and charges once", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "toro centenario", display_value: "TORO CENTENARIO" });
    state.rows.push(
      { ID: 6, ANO: 2025, "MÊS": "L-DEZ", "MARCA COMPLETA": "TORO CENTENARIO", DESCRICAO_NCM: "VINHOS", "FOB US$": 500, C9L: 10 },
      { ID: 7, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "TORO CENTENARIO", DESCRICAO_NCM: "VINHOS", "FOB US$": 144, C9L: 10 },
    );
    const response = await askConfirmed("Quando foi a última importação do rotulo de Toro Centenario?", []);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("TORO CENTENARIO, junho de 2026");
    expect(response.body.answer).toContain("US$ 14.40/C9L");
    expect(imported()[1]).toMatchObject({ eq: { "MARCA COMPLETA": "TORO CENTENARIO", ANO: 2026, "MÊS": "F-JUN" } });
    paidOnce(response);
  });

  it("charges separately for each answered question, even when the question is repeated", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push({ ID: 6, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 180, C9L: 10 });
    const first = await askConfirmed("Quando foi a última importação de Chilano?");
    const second = await askConfirmed("Quando foi a última importação de Chilano?");
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.credits_remaining).toBe(2);
    expect(second.body.credits_remaining).toBe(1);
    expect(first.body.turn_id).not.toBe(second.body.turn_id);
    expect(state.paidCommits).toHaveLength(2);
    expect(state.messages).toHaveLength(8);
  });

  it("does not deliver or persist a paid answer if the wallet is empty", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push({ ID: 6, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 180, C9L: 10 });
    state.credits = 0;
    const response = await askConfirmed("Quando foi a última importação de Chilano?");
    expect(response.status).toBe(402);
    expect(state.paidCommits).toHaveLength(1);
    expect(state.messages).toHaveLength(2);
  });

  it("does not charge when the latest month's weighted price is invalid", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push({ ID: 6, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 180, C9L: 0 });
    const response = await askConfirmed("Quando foi a última importação de Chilano?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("não foi possível calcular o preço médio");
    expect(state.messages).toHaveLength(4);
    noDebit();
  });

  it("answers the exact Chilano follow-up with the latest month's weighted price, not a label ranking", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push(
      { ID: 6, ANO: 2025, "MÊS": "L-DEZ", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 900, C9L: 1 },
      { ID: 7, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 100, C9L: 5 },
      { ID: 8, ANO: 2026, "MÊS": "F-JUN", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 300, C9L: 15 },
    );
    const response = await askConfirmed("Quando e Qual foi o PREÇO MÉDIO da última importação de Chilano?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("CHILANO, junho de 2026");
    expect(response.body.answer).toContain("US$ 20.00/C9L");
    expect(response.body.answer).not.toMatch(/participação do faturamento|CYT RESERVADO|US\$ 900/i);
    expect(response.body.credits_remaining).toBe(2);
    expect(imported()).toHaveLength(2);
    expect(imported()[1]).toMatchObject({ eq: { "MARCA COMPLETA": "CHILANO", ANO: 2026, "MÊS": "F-JUN" }, in: { DESCRICAO_NCM: ["VINHOS"] } });
    paidOnce(response);
  });

  it("does not turn the exact 'when and value of the latest Chilano import' request into a paid all-market total", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "chilano", display_value: "CHILANO" });
    state.rows.push({ ID: 6, ANO: 2026, "MÊS": "E-MAI", "MARCA COMPLETA": "CHILANO", DESCRICAO_NCM: "VINHOS", "FOB US$": 150, C9L: 10 });
    const response = await askConfirmed("Quando e Qual foi o valor da última importação de Chilano?", []);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("O último mês com registros do rótulo CHILANO é maio de 2026");
    expect(response.body.answer).toContain("Não posso informar o valor da última importação de CHILANO");
    expect(response.body.answer).toContain("totais absolutos por rótulo são confidenciais");
    expect(response.body.answer).not.toMatch(/Valor FOB importado|US\\$ 1\\.3B|ranking|país de origem/i);
    expect(response.body.credits_remaining).toBe(3);
    expect(imported()).toHaveLength(1);
    expect(imported()[0].eq["MARCA COMPLETA"]).toBe("CHILANO");
    noDebit();
  });

  it("explains why the last import's absolute value cannot be reported without charging or invoking the paid RPC", async () => {
    state.catalog.push({ dimension: "rotulo", normalized_value: "cyt sweet", display_value: "CYT SWEET" });
    const response = await askConfirmed("Qual foi o valor da última importação de CYT Sweet?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("valor da última importação de CYT SWEET");
    expect(response.body.answer).toContain("totais absolutos por rótulo são confidenciais");
    expect(response.body.answer).toContain("mês e ano");
    expect(response.body.answer).toContain("Nenhum crédito foi descontado");
    expect(response.body.credits_remaining).toBe(3);
    expect(imported()).toHaveLength(1);
    expect(state.messages.map(message => message.role)).toEqual(["user", "assistant", "user", "assistant"]);
    noDebit();
  });

  it("interprets an explicit year, retains the label and selected product, and lists only matching months", async () => {
    const response = await askConfirmed("Em quais meses o rótulo Don Melchor entrou em 2025?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Em 2025");
    expect(response.body.answer).toContain("janeiro, março");
    expect(response.body.answer).toContain("A base informa mês e ano");
    expect(response.body.answer).toContain("Produtos selecionados: VINHOS");
    expect(response.body.answer).not.toMatch(/ranking|distribuidor|FOB total/i);
    expect(imported()).toHaveLength(1);
    expect(imported()[0]).toMatchObject({ eq: { "MARCA COMPLETA": "DON MELCHOR", ANO: 2025 }, in: { DESCRICAO_NCM: ["VINHOS"] } });
    expect(state.messages.map(message => message.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(response.body.credits_remaining).toBe(2);
    paidOnce(response);
  });

  it("calculates FOB/C9L in the most recent month within the selected product, never the global ranking", async () => {
    const response = await askConfirmed("preco no mes mais recente de Don Melchor");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("junho de 2026");
    expect(response.body.answer).toContain("US$ 20.00/C9L");
    expect(response.body.answer).toContain("data de uma operação individual");
    expect(imported()).toHaveLength(2);
    expect(imported()[1]).toMatchObject({ eq: { "MARCA COMPLETA": "DON MELCHOR", ANO: 2026, "MÊS": "F-JUN" }, in: { DESCRICAO_NCM: ["VINHOS"] } });
    paidOnce(response);
  });

  it("does not substitute another entity for an unknown label", async () => {
    const response = await ask("Quando foram as importacoes de Outro Rotulo em 2025?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Não encontrei o rótulo Outro Rotulo no catálogo");
    expect(imported()).toHaveLength(0);
    noDebit();
  });

  it("reports no records for an existing label in the requested year", async () => {
    const response = await askConfirmed("Quais meses Don Melchor foi importado em 2024?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Não encontrei registros de importação do rótulo DON MELCHOR em 2024");
    expect(imported()[0].eq.ANO).toBe(2024);
    noDebit();
  });

  it("restricts the last month to the selected product and an explicit year", async () => {
    const response = await askConfirmed("Qual foi o preço médio da importação mais recente do rótulo Don Melchor em 2025?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("março de 2025");
    expect(response.body.answer).toContain("US$ 12.00/C9L");
    expect(imported()[0].eq.ANO).toBe(2025);
    paidOnce(response);
  });

  it("keeps the selected year and month bounds on both the latest-month lookup and weighted-price rows", async () => {
    const selectedPeriod = {
      label: "2025 até março", anoInicio: 2025, anoFim: 2025,
      mesMin: 1, mesMax: 3, comparar: false,
    };
    const response = await askConfirmed("preço no mês mais recente de Don Melchor", ["VINHOS"], selectedPeriod);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("março de 2025");
    expect(response.body.answer).toContain("US$ 12.00/C9L");
    expect(response.body.answer).toContain("Período selecionado: 2025 até março");
    expect(imported()).toHaveLength(2);
    for (const query of imported()) {
      expect(query.gte).toMatchObject({ ANO: 2025, "MÊS": "A" });
      expect(query.lte).toMatchObject({ ANO: 2025, "MÊS": "C-\uffff" });
      expect(query.in).toMatchObject({ DESCRICAO_NCM: ["VINHOS"] });
    }
    paidOnce(response);
  });

  it("keeps accents in an existing label's identity", async () => {
    state.rows.push({ ID: 6, ANO: 2025, "MÊS": "B-FEV", "MARCA COMPLETA": "CHÂTEAU BELLE", DESCRICAO_NCM: "VINHOS", "FOB US$": 20, C9L: 1 });
    const response = await askConfirmed("Em quais meses o rótulo Château Belle entrou em 2025?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("CHÂTEAU BELLE em fevereiro");
    expect(imported()[0].eq["MARCA COMPLETA"]).toBe("CHÂTEAU BELLE");
    paidOnce(response);
  });
});