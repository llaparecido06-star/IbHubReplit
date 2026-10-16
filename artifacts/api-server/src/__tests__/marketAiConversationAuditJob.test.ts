import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  tables: {} as Record<string, any[]>,
  selects: [] as Array<{ table: string; columns: string; offset: number }>,
}));
vi.mock("../lib/logger.js", () => ({ logger: { info: vi.fn() } }));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from: (table: string) => {
      let columns = "", offset = 0, end = Infinity;
      const query: any = {
        select: (value: string) => { columns = value; return query; },
        gte: () => query, in: () => query, eq: () => query, order: () => query,
        range: (a: number, b: number) => { offset = a; end = b + 1; return query; },
        upsert: () => { throw new Error("A false-positive-only fixture must not persist findings"); },
        then: (resolve: (value: unknown) => unknown) => {
          state.selects.push({ table, columns, offset });
          if (!(table in state.tables)) throw new Error(`Unexpected table ${table}`);
          return Promise.resolve({ data: state.tables[table].slice(offset, end), error: null }).then(resolve);
        },
      };
      return query;
    },
  }),
}));

import { marketAiConversationAuditJob } from "../jobs/marketAiConversationAudit.js";

beforeEach(() => {
  state.tables = {
    market_ai_sessions: [], market_ai_messages: [], ai_credit_usage_log: [],
    market_ai_paid_turns: [], profiles: [], market_ai_audit_findings: [],
  };
  state.selects = [];
});

describe("conversation audit job evidence loading", () => {
  it("loads authoritative paid identities/plans and does not reuse the final scope for older answers", async () => {
    const time = new Date().toISOString();
    state.tables.market_ai_sessions = [{
      id: "session", user_id: "fixture-user", filtros: {
        _validatedRankingIntent: {
          action: "ranking", dimension: "rotulo", rank_by: "value", top_n: 15,
          filters: [{ dim: "distribuidor", val: "EPICE" }],
        },
      },
    }];
    for (const [turn, question, filters] of [
      ["1", "quais as marcas do Chile", [{ dim: "pais_origem", val: "CHILE" }]],
      ["2", "qual o portfolio da Epice?", [{ dim: "distribuidor", val: "EPICE" }]],
    ] as const) {
      state.tables.market_ai_messages.push(
        { id: `a${turn}`, session_id: "session", role: "assistant", content: "## Rótulos\n1. EXEMPLO — 10% valor", created_at: time, paid_turn_id: turn },
        { id: `u${turn}`, session_id: "session", role: "user", content: question, created_at: time, paid_turn_id: turn },
      );
      state.tables.ai_credit_usage_log.push({ id: `l${turn}`, session_id: "session", credits_used: 1, paid_turn_id: turn });
      state.tables.market_ai_paid_turns.push({
        turn_id: turn, session_id: "session", plan_hash: `h${turn}`, user_message_id: `u${turn}`, assistant_message_id: `a${turn}`,
        execution_plan: {
          plan_hash: `h${turn}`, table_name: "market_brasil_imports",
          execution: { tool_args: [{ filters }] },
        },
        receipt: { question, created_at: time, pre_ok: true, post_ok: true, charged: true, reasons: [] },
      });
    }
    const result = await marketAiConversationAuditJob();
    expect(result).toMatchObject({ sessions_scanned: 1, sessions_flagged: 0, critical_cases: 0 });
    expect(state.selects.some(q => q.table === "market_ai_paid_turns" && q.columns.includes("execution_plan"))).toBe(true);
    expect(state.selects.some(q => q.table === "market_ai_messages" && q.columns.includes("paid_turn_id"))).toBe(true);
  });
  it("paginates messages rather than dropping the tail of the audit window", async () => {
    const time = new Date().toISOString();
    state.tables.market_ai_sessions = [{ id: "session", user_id: "fixture-user", filtros: {} }];
    state.tables.market_ai_messages = Array.from({ length: 502 }, (_, index) => ({
      id: `message-${index}`, session_id: "session", role: "assistant",
      content: "Pesquisa cancelada. Nenhum dado foi consultado e nenhum crédito foi descontado.", created_at: time,
    }));
    const result = await marketAiConversationAuditJob();
    expect(result.sessions_flagged).toBe(0);
    expect(state.selects.filter(q => q.table === "market_ai_messages").map(q => q.offset)).toEqual([0, 500]);
  });
});
