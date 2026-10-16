import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const state = vi.hoisted(() => ({
  userId: "retail-fixture-user", sessionId: "retail-fixture-session",
  filtros: {} as Record<string, any>, credits: 20, phase: 0,
  proposed: {} as Record<string, any>, sourceFail: false,
  proposedTool: "get_retail_stats", evidenceFail: false,
  evidenceMissing: false, repeatEvidencePage: false,
  rows: [] as Array<Record<string, any>>,
  messages: [] as Array<Record<string, any>>,
  commits: [] as Array<Record<string, any>>,
  queries: [] as Array<{ table: string; columns: string; eq: Record<string, unknown> }>,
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
      const query = { table, columns: "", eq: {} as Record<string, unknown> };
      const likes: Array<[string, string]> = [];
      let operation = "select";
      let slice: [number, number] | undefined;
      const chain: any = {
        select: (columns: string) => { query.columns = columns; return chain; },
        eq: (key: string, value: unknown) => { query.eq[key.replaceAll('"', "")] = value; return chain; },
        in: (key: string, values: unknown[]) => { query.eq[key.replaceAll('"', "")] = values; return chain; },
        ilike: (key: string, value: string) => { likes.push([key.replaceAll('"', ""), value]); return chain; },
        order: () => chain,
        range: (a: number, b: number) => { slice = [a, b + 1]; return chain; },
        limit: (n: number) => { slice = [0, n]; return chain; },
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
        single: async () => ({ data: { id: state.sessionId }, error: null }),
        maybeSingle: async () => {
          state.queries.push(query);
          return {
            data: table === "market_ai_sessions" ? { id: state.sessionId, user_id: state.userId, filtros: state.filtros } : null,
            error: null,
          };
        },
        then: (resolve: (result: unknown) => unknown) => {
          state.queries.push(query);
          let rows = operation === "select" && table === "market_brasil_retail" ? state.rows
            : operation === "select" && table === "market_ai_messages" ? state.messages : [];
          if (table === "market_brasil_retail") {
            rows = rows.filter(row => Object.entries(query.eq).every(([key, value]) => Array.isArray(value)
              ? value.some(item => String(item) === String(row[key])) : String(row[key]) === String(value))
              && likes.every(([key, value]) => {
                const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("%", ".*");
                return new RegExp(`^${escaped}$`, "i").test(String(row[key] ?? ""));
              }));
          }
          if (slice) rows = rows.slice(...slice);
          if (table === "market_brasil_retail" && Array.isArray(query.eq["CODIGO BARRA"])) {
            if (state.evidenceMissing) rows = [];
            if (state.repeatEvidencePage) rows = Array.from({ length: 1000 }, (_, id) => ({ ...state.rows[0], id }));
          }
          return Promise.resolve({
            data: rows, count: rows.length,
            error: table === "market_brasil_retail" && (state.sourceFail
              || (state.evidenceFail && Array.isArray(query.eq["CODIGO BARRA"])))
              ? { message: "fixture source unavailable" } : null,
          }).then(resolve);
        },
      };
      return chain;
    },
    rpc: async (name: string, args: Record<string, any> = {}) => {
      if (name === "sync_paid_plan_ai_credits") return { data: {
        ia_remaining: state.credits, ia_total: 20, ia_one_time_credits: 0,
        search_remaining: 20, search_total: 20, search_period_start: "2026-10-01",
      }, error: null };
      if (name === "commit_market_ai_paid_turn_v7") {
        state.commits.push(args);
        state.credits--;
        state.filtros._lastMarketAiExecutionPlan = args.p_execution_plan;
        state.filtros._marketAiValidationReceipts = [...(state.filtros._marketAiValidationReceipts ?? []), args.p_receipt];
        state.messages.push({ role: "user", content: args.p_user_content }, { role: "assistant", content: args.p_assistant_content });
        return { data: {
          charged: true, credits_remaining: state.credits, credits_total: 20,
          turn_id: args.p_receipt.turn_id, assistant_message_id: "fixture-assistant", usage_log_id: "fixture-usage",
        }, error: null };
      }
      if (name === "append_market_ai_validation_receipt") {
        state.filtros._marketAiValidationReceipts = [...(state.filtros._marketAiValidationReceipts ?? []), args.p_receipt];
        return { data: true, error: null };
      }
      if (name === "find_market_ai_paid_turn_v1") return { data: null, error: null };
      throw new Error(`Unexpected RPC in isolated Retail fixture: ${name}`);
    },
  }),
}));
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: async () => ({
      choices: [{ message: ++state.phase % 2 ? {
        role: "assistant", content: null, tool_calls: [{
          id: "retail-fixture-call", type: "function",
          function: { name: state.proposedTool, arguments: JSON.stringify(state.proposed) },
        }],
      } : { role: "assistant", content: "Model text is not the source of the delivered data." } }],
    }) } };
  },
}));

import marketAiRouter, { finalizeRetailToolCall } from "../routes/marketAi.js";
const app = express();
app.use(express.json());
app.use(marketAiRouter);
const request = supertest(app);
const ask = (question: string, extraFilters = {}) => {
  state.phase = 0;
  return request.post("/market-ai/chat").send({
    session_id: state.sessionId, question, lang: "pt",
    filtros: { pais: "Brasil", direcao: "retail", produtos: ["VINHOS"], ...extraFilters },
  });
};
const row = (id: number, marca: string, price: number, extra: Record<string, any> = {}) => ({
  id, MARCA: marca, FABRICANTE: "PRODUTOR FIXTURE",
  "CODIGO BARRA": 7890000000000 + id, "DESCRICAO COMPLETA": `VINHO TINTO ${marca} 750ML`,
  CATEGORIA: "VINHO", TIPO: "VINHO TINTO", "PRECO RETAIL": String(price),
  GARRAFAS: "100", "TAM. EMBALAGEM": "750", "FINO / MESA": "Vinho Fino",
  "NAC / IMP": "Nacional", "PAIS DE ORIGEM": "BRASIL", "SEG PRECO RETAIL": "J", ...extra,
});
const lastArgs = () => state.commits.at(-1)!.p_execution_plan.execution.tool_args[0];

beforeEach(() => {
  state.filtros = {};
  state.credits = 20; state.phase = 0; state.sourceFail = false;
  state.proposedTool = "get_retail_stats"; state.evidenceFail = false;
  state.evidenceMissing = false; state.repeatEvidencePage = false;
  state.proposed = { group_by: "marca", segmento: "J", fino_mesa: "Vinho Fino", top_n: 15 };
  state.messages = []; state.commits = []; state.queries = [];
  state.rows = [
    row(1, "BARATA", 29.39, { "SEG PRECO RETAIL": "C" }),
    row(2, "LIMITE", 300), row(3, "ALFA", 301), row(4, "BETA", 305),
    row(5, "GRANDE", 400, { "TAM. EMBALAGEM": "1500" }),
    row(6, "JURUPINGA DINALLE", 306, { TIPO: "OUTROS", "DESCRICAO COMPLETA": "COQUETEL DE VINHO" }),
    row(7, "BOLHAS", 310, { CATEGORIA: "ESPUMANTE", TIPO: "ESPUMANTE" }),
    row(8, "MESA", 310, { "FINO / MESA": "Mesa" }),
  ];
});

describe("Retail real HTTP route with isolated database/provider fixtures", () => {
  const productQuestion = "Quais os rótulos de vinhos nacionais mais vendidos?";
  it.each([null, "", "   ", "-"])("refuses a nameless product (%s) without a partial result, charge or historical rewrite", async description => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: "value_desc" };
    state.rows = [row(1, "ALFA", 100, { "DESCRICAO COMPLETA": description }), row(2, "BETA", 200)];
    const history = { mode: "retail", plan_hash: "historical-fixture", execution: { tool_args: [] } };
    state.filtros._lastMarketAiExecutionPlan = structuredClone(history);
    const response = await ask(productQuestion);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("QUALIDADE DA FONTE RETAIL");
    expect(response.body.answer).toContain("sem descrição válida");
    expect(response.body.answer).not.toContain("VINHO TINTO BETA");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.filtros._lastMarketAiExecutionPlan).toEqual(history);
  });
  it.each(["value_desc", "preco_asc", "preco_desc"])("consolidates compatible observations for %s and reuses only a description actually present in that EAN", async order => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: order };
    state.rows = [
      row(1, "ALFA", 100, { GARRAFAS: "10", "DESCRICAO COMPLETA": " " }),
      row(2, "ALFA", 200, { GARRAFAS: "30", "CODIGO BARRA": 7890000000001 }),
    ];
    const original = structuredClone(state.rows);
    const response = await ask(order === "value_desc" ? productQuestion
      : `Quais os rótulos de vinhos nacionais mais ${order === "preco_asc" ? "baratos" : "caros"}?`);
    expect(response.body.answer).toContain("VINHO TINTO ALFA 750ML");
    expect(response.body.answer).toContain("175,00");
    expect(response.body.answer.match(/EAN 7890000000001/g)).toHaveLength(1);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);
    expect(state.rows).toEqual(original);
  });
  it.each(["brand", "price", "description", "package"])("detects conflicts even when the initial %s cut hides a sibling", async cut => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: "value_desc",
      ...(cut === "brand" ? { marca: "ALFA" } : {}),
      ...(cut === "description" ? { descricao: "ALFA" } : {}),
      ...(cut === "package" ? { tam_garrafa: 750 } : {}),
      ...(cut === "price" ? { preco_max: 150 } : {}),
    };
    state.rows = [
      row(1, "ALFA", 100),
      row(2, "BETA", 200, { "CODIGO BARRA": 7890000000001, "TAM. EMBALAGEM": "1500" }),
    ];
    const response = await ask(productQuestion);
    expect(response.body.answer).toContain("QUALIDADE DA FONTE RETAIL");
    expect(response.body.answer).toContain("identidades incompatíveis");
    expect(response.body.answer).not.toMatch(/R\$|preço médio/);
    expect(state.queries.some(query => Array.isArray(query.eq["CODIGO BARRA"]))).toBe(true);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("blocks a description-specific average when the EAN points to another brand", async () => {
    state.proposed = { group_by: "marca", descricao: "VINHO TINTO ALFA 750ML", result_kind: "price" };
    state.rows = [row(1, "ALFA", 100), row(2, "BETA", 200, { "CODIGO BARRA": 7890000000001 })];
    const response = await ask("Qual o preço médio do produto VINHO TINTO ALFA 750ML?");
    expect(response.body.answer).toContain("QUALIDADE DA FONTE RETAIL");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("does not treat missing complete-EAN evidence as proof of compatibility", async () => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: "value_desc" };
    state.evidenceFail = true;
    const response = await ask(productQuestion);
    expect(response.body.answer).toContain("FALHA NA CONSULTA");
    expect(response.body.answer).not.toContain("VINHO TINTO");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it.each(["missing", "truncated"])("refuses %s evidence rather than validating a partial source group", async mode => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: "value_desc" };
    state.evidenceMissing = mode === "missing";
    state.repeatEvidencePage = mode === "truncated";
    const response = await ask(productQuestion);
    expect(response.body.answer).toContain("FALHA NA CONSULTA");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.queries.length).toBeLessThan(60);
  });
  const granReservaRows = () => [
    row(1, "ALFA", 100, { GARRAFAS: "200", "PAIS DE ORIGEM": "CHILE", "DESCRICAO COMPLETA": "VINHO ALFA GRAN RESERVA CABERNET 750ML" }),
    row(2, "ALFA", 200, { "PAIS DE ORIGEM": "CHILE", "DESCRICAO COMPLETA": "VINHO ALFA GRAN RESERVA MERLOT 750ML" }),
    row(3, "BETA", 150, { "PAIS DE ORIGEM": "CHILE", "DESCRICAO COMPLETA": "VINHO BETA GRAN RESERVA 750ML" }),
    row(4, "ESPANHOLA", 400, { "PAIS DE ORIGEM": "ESPANHA", "DESCRICAO COMPLETA": "VINHO ESPANHOLA GRAN RESERVA 750ML" }),
    row(5, "SEM DESIGNACAO", 5000, { "PAIS DE ORIGEM": "CHILE" }),
  ];
  it("returns brands, not product prices, for Gran Reserva and keeps country-only follow-ups scoped", async () => {
    state.rows = granReservaRows();
    state.proposed = { group_by: "fabricante", descricao: "Gran Reserva", segmento: "Gran Reserva" };
    const first = await ask("quais as marcas Gran Reserva?");
    expect(first.status).toBe(200);
    expect(first.body.answer).toContain("Ranking retail por marcas");
    expect(first.body.answer).not.toContain("Preço médio retail do vinho/produto");
    expect(first.body.answer).not.toContain("SEM DESIGNACAO");
    const oldPlan = JSON.stringify(state.commits[0].p_execution_plan);
    expect(lastArgs()).toMatchObject({ group_by: "marca", descricao: "Gran Reserva", result_kind: "ranking" });
    expect(lastArgs()).not.toHaveProperty("segmento");

    state.proposed = { group_by: "fabricante", segmento: "Gran Reserva" };
    const next = await ask("apenas Chile");
    expect(next.status).toBe(200);
    expect(next.body.answer).toContain("Ranking retail por marcas");
    expect(next.body.answer).toContain("origem: CHILE");
    expect(next.body.answer).toContain("descrição: Gran Reserva");
    expect(next.body.answer).toContain("ALFA — preço médio R$ 133.33 | 72.7% valor");
    expect(next.body.answer).toContain("BETA — preço médio R$ 150.00 | 27.3% valor");
    expect(next.body.answer).not.toMatch(/ESPANHOLA|SEM DESIGNACAO/);
    expect(lastArgs()).toMatchObject({ group_by: "marca", descricao: "Gran Reserva", pais_origem: "CHILE", result_kind: "ranking" });
    expect(state.commits).toHaveLength(2);
    expect(state.credits).toBe(18);
    expect(JSON.stringify(state.commits[0].p_execution_plan)).toBe(oldPlan);
    expect(state.commits[1].p_receipt.plan_hash).toBe(state.commits[1].p_execution_plan.plan_hash);
    expect(state.commits[1].p_execution_plan.plan_hash).not.toBe(state.commits[0].p_execution_plan.plan_hash);
    expect(state.commits[1].p_receipt.billing_policy).toBe("data_returned");
  });
  it("honors an explicit Chile Gran Reserva brand request even if the provider proposes another grouping", async () => {
    state.rows = granReservaRows();
    state.proposed = { group_by: "fabricante", descricao: "Gran Reserva" };
    const response = await ask("as principais marcas de vinho do Chile Gran Reserva");
    expect(response.body.answer).toContain("Ranking retail por marcas");
    expect(response.body.answer).not.toMatch(/ESPANHOLA|SEM DESIGNACAO|Preço médio retail do vinho\/produto/);
    expect(lastArgs()).toMatchObject({ group_by: "marca", pais_origem: "CHILE", descricao: "Gran Reserva" });
    expect(state.credits).toBe(19);
  });
  it("keeps the designation when switching from brands to SKUs", async () => {
    state.rows = granReservaRows();
    state.proposed = { group_by: "marca", descricao: "Gran Reserva" };
    await ask("as principais marcas de vinho do Chile Gran Reserva");
    state.proposed = { group_by: "marca" };
    const response = await ask("quais os itens?");
    expect(lastArgs()).toMatchObject({ tool: "search_retail_products", pais_origem: "CHILE", descricao: "Gran Reserva" });
    expect(response.body.answer).toContain("VINHO ALFA GRAN RESERVA");
    expect(response.body.answer).not.toMatch(/ESPANHOLA|SEM DESIGNACAO/);
    expect(state.credits).toBe(18);
  });
  it("does not substitute an unfiltered ranking or debit when no designation matches", async () => {
    state.proposed = { group_by: "marca", segmento: "Gran Reserva" };
    await ask("quais as marcas Gran Reserva?");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it.each([300, 301, 305])("dispatches exact R$%s, bottle and category filters and commits the same immutable scope", async min => {
    const response = await ask(`Qual o ranking de marcas de vinhos finos tranquilos no segmento a partir de R$${min}, apenas garrafas 750ml?`);
    expect(response.status).toBe(200);
    expect(response.body.answer).not.toMatch(/BARATA|GRANDE|JURUPINGA|BOLHAS|MESA/);
    expect(response.body.answer).toContain("BETA");
    expect(response.body.answer.includes("ALFA")).toBe(min <= 301);
    expect(response.body.answer.includes("LIMITE")).toBe(min <= 300);
    expect(state.commits).toHaveLength(1);
    expect(lastArgs()).toMatchObject({ preco_min: min, tam_garrafa: 750, categoria: "VINHO", vinho_tranquilo: true, fino_mesa: "Vinho Fino" });
    expect(lastArgs()).not.toHaveProperty("segmento");
    const commit = state.commits[0];
    expect(commit.p_receipt.plan_hash).toBe(commit.p_execution_plan.plan_hash);
    expect(commit.p_receipt.billing_policy).toBe("data_returned");
    expect(state.credits).toBe(19);
    expect(state.queries.some(q => q.table === "market_brasil_retail" && q.columns.includes('"TAM. EMBALAGEM"'))).toBe(true);
  });
  it("preserves price bounds while correcting fine/still category", async () => {
    state.rows = [row(1, "VINHO VALIDO", 30, { "SEG PRECO RETAIL": "C" }),
      row(2, "JURUPINGA DINALLE", 34.05, { "SEG PRECO RETAIL": "C", TIPO: "VINHO BRANCO", "DESCRICAO COMPLETA": "JURUPINGA DINALLE" })];
    await ask("Qual o ranking de marcas de vinhos finos no segmento C entre 25 e 34,99?");
    state.proposed = { group_by: "marca" }; // The provider omitted all prior constraints.
    const response = await ask("apenas vinho tranquilo fino, jurupinga não é vinho");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("VINHO VALIDO");
    expect(response.body.answer).not.toMatch(/\d+\.\s+JURUPINGA/);
    expect(lastArgs()).toMatchObject({ preco_min: 25, preco_max: 34.99, categoria: "VINHO", vinho_tranquilo: true, fino_mesa: "Vinho Fino" });
    expect(lastArgs().exclude_entities).toContain("JURUPINGA");
    expect(state.credits).toBe(18); // Both data-bearing responses remain billable.
  });
  it("switches brands to products without losing national, price or size scope", async () => {
    state.rows = [row(1, "NACIONAL", 85), row(2, "IMPORTADO", 85, { "NAC / IMP": "Importado", "PAIS DE ORIGEM": "CHILE" }), row(3, "BARATA", 29.39)];
    await ask("Qual o ranking de vinhos finos tranquilos nacionais entre 75 e 99,99, apenas garrafas 750ml?");
    state.proposed = { group_by: "marca" };
    const response = await ask("quais os itens?");
    expect(response.status).toBe(200);
    expect(lastArgs()).toMatchObject({ tool: "search_retail_products", preco_min: 75, preco_max: 99.99, nac_imp: "Nacional", tam_garrafa: 750 });
    expect(response.body.answer).toContain("VINHO TINTO NACIONAL");
    expect(response.body.answer).not.toMatch(/IMPORTADO|BARATA/);
    expect(state.commits).toHaveLength(2);
  });
  it("applies a segment-only cut and 660 ml to stats, not just SKU search", async () => {
    state.rows = [row(1, "CERTO", 30, { CATEGORIA: "ESPUMANTE", TIPO: "ESPUMANTE", "TAM. EMBALAGEM": "660", "SEG PRECO RETAIL": "C" }),
      row(2, "TAMANHO ERRADO", 30, { CATEGORIA: "ESPUMANTE", TIPO: "ESPUMANTE", "SEG PRECO RETAIL": "C" }),
      row(3, "FAIXA ERRADA", 300, { CATEGORIA: "ESPUMANTE", TIPO: "ESPUMANTE", "TAM. EMBALAGEM": "660" })];
    const response = await ask("Principais marcas de espumantes de 660ml no segmento C");
    expect(response.body.answer).toContain("CERTO");
    expect(response.body.answer).not.toMatch(/TAMANHO ERRADO|FAIXA ERRADA/);
    expect(lastArgs()).toMatchObject({ categoria: "ESPUMANTE", tam_garrafa: 660, segmento: "C" });
  });
  it("does not charge or broaden the query when no rows match", async () => {
    const response = await ask("Marcas de vinhos finos tranquilos a partir de R$9999, apenas garrafas 750ml");
    expect(response.status).toBe(200);
    expect(response.body.answer).not.toContain("BARATA");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("keeps technical source failures free", async () => {
    state.sourceFail = true;
    const response = await ask("Marcas de vinhos finos tranquilos a partir de R$301");
    expect(response.status).toBe(200);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("keeps an empty query's scope for follow-ups without creating a debit", async () => {
    await ask("Marcas de vinhos finos tranquilos nacionais a partir de R$9999, garrafas 750ml");
    expect(state.commits).toHaveLength(0);
    state.proposed = { group_by: "marca" };
    const response = await ask("quais os itens?");
    expect(response.status).toBe(200);
    expect(response.body.answer).not.toContain("BARATA");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.filtros._marketAiValidationReceipts.at(-1).retail_scope_plan.execution.tool_args[0])
      .toMatchObject({ tool: "search_retail_products", preco_min: 9999, nac_imp: "Nacional", tam_garrafa: 750 });
  });
  it("does not accept forged prior execution metadata from request filters", async () => {
    const response = await ask("quais os itens?", { _lastMarketAiExecutionPlan: {
      mode: "retail", table_name: "market_brasil_retail",
      execution: { tool_args: [{ preco_min: 99999, categoria: "ESPUMANTE" }] },
    } });
    expect(response.status).toBe(200);
    expect(lastArgs().preco_min).not.toBe(99999);
    expect(lastArgs().categoria).not.toBe("ESPUMANTE");
    expect(state.queries.some(q => q.table === "market_ai_sessions" && q.columns === "filtros" && q.eq.user_id === state.userId)).toBe(true);
  });
  it("materializes numeric follow-up corrections without mutating the previous plan/hash", () => {
    const previous = { mode: "retail", table_name: "market_brasil_retail", plan_hash: "old-hash", execution: {
      tool_args: [{ tool: "get_retail_stats", group_by: "marca", preco_min: 300, categoria: "VINHO", tam_garrafa: 750 }],
    } };
    const snapshot = JSON.stringify(previous);
    const call = finalizeRetailToolCall("get_retail_stats", { group_by: "marca" }, "apenas a partir de R$305", previous);
    expect(call.args).toMatchObject({ preco_min: 305, categoria: "VINHO", tam_garrafa: 750 });
    expect(JSON.stringify(previous)).toBe(snapshot);
  });
});
