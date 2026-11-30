import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const state = vi.hoisted(() => ({
  userId: "retail-fixture-user", sessionId: "retail-fixture-session",
  filtros: {} as Record<string, any>, credits: 20, phase: 0,
  proposed: {} as Record<string, any>, sourceFail: false,
  proposedCalls: null as null | Array<{ tool: string; args: Record<string, any> }>,
  proposedTool: "get_retail_stats", evidenceFail: false, commitFail: false,
  evidenceMissing: false, repeatEvidencePage: false,
  failedSources: [] as string[], missingEvidenceSources: [] as string[], truncatedSources: [] as string[],
  rows: [] as Array<Record<string, any>>,
  monthlyRows: [] as Array<Record<string, any>>, monthlyFail: false,
  ytdRows: null as null | Array<Record<string, any>>,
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
      const orders: Array<[string, boolean]> = [];
      const chain: any = {
        select: (columns: string) => { query.columns = columns; return chain; },
        eq: (key: string, value: unknown) => { query.eq[key.replaceAll('"', "")] = value; return chain; },
        in: (key: string, values: unknown[]) => { query.eq[key.replaceAll('"', "")] = values; return chain; },
        ilike: (key: string, value: string) => { likes.push([key.replaceAll('"', ""), value]); return chain; },
        order: (key: string, options?: { ascending?: boolean }) => {
          orders.push([key.replaceAll('"', ""), options?.ascending !== false]); return chain;
        },
        abortSignal: () => chain,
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
          let rows: Array<Record<string, any>> = operation === "select" && table === "market_ai_brasil_retail_mensal" ? state.monthlyRows
            : operation === "select" && table === "market_ai_brasil_retail_ytd" ? ytdFixtureRows()
            : operation === "select" && table === "market_brasil_retail" ? state.rows
            : operation === "select" && table === "market_ai_messages" ? state.messages : [];
          if (table === "market_brasil_retail" || table === "market_ai_brasil_retail_mensal"
            || table === "market_ai_brasil_retail_ytd") {
            rows = rows.filter(row => Object.entries(query.eq).every(([key, value]) => Array.isArray(value)
              ? value.some(item => String(item) === String(row[key])) : String(row[key]) === String(value))
              && likes.every(([key, value]) => {
                const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("%", ".*");
                return new RegExp(`^${escaped}$`, "i").test(String(row[key] ?? ""));
              }));
          }
          if (table === "market_ai_brasil_retail_mensal" || table === "market_ai_brasil_retail_ytd") rows = [...rows].sort((a,b) => {
            for (const [key,asc] of orders) {
              const cmp=String(a[key]).localeCompare(String(b[key]),"en",{numeric:true});
              if(cmp)return asc?cmp:-cmp;
            } return 0;
          });
          if (slice) rows = rows.slice(...slice);
          if (table === "market_brasil_retail" && Array.isArray(query.eq["CODIGO BARRA"])) {
            if (state.evidenceMissing || state.missingEvidenceSources.includes(String(query.eq.FONTE))) rows = [];
            if (state.repeatEvidencePage || state.truncatedSources.includes(String(query.eq.FONTE))) {
              rows = Array.from({ length: 1000 }, (_, id) => ({ ...state.rows.find(row => row.FONTE === query.eq.FONTE), id }));
            }
          }
          return Promise.resolve({
            data: rows, count: rows.length,
            error: (table === "market_ai_brasil_retail_mensal" && state.monthlyFail)
              || table === "market_brasil_retail" && (state.sourceFail || state.failedSources.includes(String(query.eq.FONTE))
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
        if (state.commitFail) return { data: null, error: { code: "P0001", message: "fixture atomic commit rejected" } };
        // Match the published atomic RPC guard, before recording any debit.
        const pending = state.filtros._pendingMarketIntentConfirmation;
        if (args.p_receipt.confirmation_plan_hash && (
          !pending || pending.plan_hash !== args.p_receipt.confirmation_plan_hash
          || args.p_receipt.confirmation_plan_hash !== args.p_execution_plan.plan_hash
          || pending.turn_id !== args.p_receipt.turn_id
        )) return { data: null, error: {
          code: "P0001", message: "Confirmed Market AI plan no longer matches the executed plan",
        } };
        if (args.p_receipt.confirmation_plan_hash) delete state.filtros._pendingMarketIntentConfirmation;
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
      if (name === "find_market_ai_paid_turn_v1") {
        const commit = state.commits.find(commit => commit.p_receipt.turn_id === args.p_turn_id
          && commit.p_execution_plan.plan_hash === args.p_plan_hash);
        return { data: commit ? {
          turn_id: args.p_turn_id, plan_hash: args.p_plan_hash, answer_content: commit.p_assistant_content,
          credits_remaining: state.credits, credits_total: 20,
          execution_plan: commit.p_execution_plan, receipt: commit.p_receipt,
        } : null, error: null };
      }
      throw new Error(`Unexpected RPC in isolated Retail fixture: ${name}`);
    },
  }),
}));
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: async () => ({
      choices: [{ message: ++state.phase % 2 ? {
        role: "assistant", content: null, tool_calls: state.proposedCalls?.map((call, i) => ({
          id: `retail-fixture-${i}`, type: "function",
          function: { name: call.tool, arguments: JSON.stringify(call.args) },
        })) ?? [{
          id: "retail-fixture-call", type: "function",
          function: { name: state.proposedTool, arguments: JSON.stringify(state.proposed) },
        }],
      } : { role: "assistant", content: "Model text is not the source of the delivered data." } }],
    }) } };
  },
}));

import marketAiRouter, { extractSuggestions, finalizeRetailToolCall } from "../routes/marketAi.js";
import { isRetailHistoryQuestion, isRetailLatestQuestion } from "../lib/marketAiRetailHistory.js";
import { appendRetailRemainingOffer, isRetailRemainingQuestion, retailRemainingSuggestions } from "../lib/marketAiRetailPagination.js";
import { selectRetailTemporalSource } from "../lib/marketAiRetailMonthly.js";
import * as retailScope from "../lib/marketAiRetailScope.js";
const app = express();
app.use(express.json());
app.use(marketAiRouter);
const request = supertest(app);
const rawAsk = (question: string, extraFilters = {}, receipt = {}, sourceForFixture: "consolidated" | "default" = "consolidated") => {
  state.phase = 0;
  const hasPreviousPlan = Boolean(state.filtros._lastMarketAiExecutionPlan
    || state.filtros._pendingRetailConfirmation || state.filtros._pendingRetailCatalog
    || state.filtros._marketAiValidationReceipts?.length);
  const sourceSelection = selectRetailTemporalSource(question);
  const explicitYtd = /\b(?:YTD|YEAR TO DATE|ACUMULADO|JAN(?:EIRO)?\s*[-/]\s*NOV(?:EMBRO)?|JANEIRO A NOVEMBRO)\b/i.test(question);
  const commandOrContinuation = isRetailHistoryQuestion(question) || isRetailLatestQuestion(question)
    || isRetailRemainingQuestion(question)
    || /^(?:CONFIRMAR|CANCELAR|ALTERAR PESQUISA|SIM\b|S[IÍ]\b|YES\b|OK\b|REGI[AÃ]O\b|MARCA:)/i.test(question.trim());
  const fixtureQuestion = sourceForFixture === "consolidated" && !hasPreviousPlan && !commandOrContinuation
    && sourceSelection.source === "ytd" && !explicitYtd
    ? `${question} na base consolidada de 24 meses` : question;
  return request.post("/market-ai/chat").send({
    session_id: state.sessionId, question: fixtureQuestion, lang: "pt",
    filtros: { pais: "Brasil", direcao: "retail", produtos: ["VINHOS"], ...extraFilters }, ...receipt,
  });
};
// Existing scope fixtures exercise the delivered answer, through the same
// mandatory approval step. Confirmation-specific fixtures use rawAsk.
const ask = async (question: string, extraFilters = {}, sourceForFixture: "consolidated" | "default" = "consolidated") => {
  const receipt = await rawAsk(question, extraFilters, {}, sourceForFixture);
  return receipt.body.pending_confirmation
    ? rawAsk(receipt.body.suggestions[0], extraFilters,
      { turn_id: receipt.body.turn_id, plan_hash: receipt.body.plan_hash }) : receipt;
};
const row = (id: number, marca: string, price: number, extra: Record<string, any> = {}) => ({
  id, FONTE: "SCANTECH", MARCA: marca, FABRICANTE: "PRODUTOR FIXTURE",
  "CODIGO BARRA": 7890000000000 + id, "DESCRICAO COMPLETA": `VINHO TINTO ${marca} 750ML`,
  CATEGORIA: "VINHO", TIPO: "VINHO TINTO", "PRECO RETAIL": String(price),
  GARRAFAS: "100", "TAM. EMBALAGEM": "750", "FINO / MESA": "Vinho Fino",
  "NAC / IMP": "Nacional", "PAIS DE ORIGEM": "BRASIL", "SEG PRECO RETAIL": "J", ...extra,
});
function ytdFixtureRows() {
  if (state.ytdRows) return state.ytdRows;
  return state.rows.map((item, index) => {
    const size = item["TAM. EMBALAGEM"], price = item["PRECO RETAIL"], bottles = item.GARRAFAS;
    const litres = item["LITROS TOTAIS"] ?? (Number(bottles) * Number(size) / 1000);
    return {
      ANO: 2026, "MÊS": "JAN-NOV", DATA: "2026-11-01",
      "Código Barras SKU": String(item["CODIGO BARRA"] ?? 7890000000000 + index + 1),
      "Nome SKU": item["DESCRICAO COMPLETA"], "Marca SKU": item.MARCA, EMPRESA: item.FABRICANTE,
      CATEGORIA: item.CATEGORIA, TIPO: item.TIPO, REGIAO: item.REGIAO, DOC: item.DOC, UVA: item.UVA,
      "TIPO ESPUMANTE": item["TIPO ESPUMANTE"], FORMATO_EMBALAGEM: item["FORMATO EMBALAGEM"],
      "NACIONAL / IMPORTADO": item["NAC / IMP"] === "Nacional" ? "NACIONAL" : "IMPORTADO",
      ORIGEM: item["PAIS DE ORIGEM"], "FINO / MESA / SIDRA": item["FINO / MESA"],
      "SEG PRECO RETAIL": item["SEG PRECO RETAIL"], "TAM. EMBALAGEM (ML)": size,
      "PREÇO": price, GARRAFAS: bottles, LITROS: litres,
      CX9L: item.CX9L ?? Number(litres) / 9,
      FATURAMENTO: item["FATURAMENTO TOTAL"] ?? Number(price) * Number(bottles),
    };
  });
}
const lastArgs = () => state.commits.at(-1)!.p_execution_plan.execution.tool_args[0];

const remainingQuestion = "Mostrar os demais SKUs deste mesmo recorte.";

describe("Retail mandatory question check", () => {
  const tokens = (response: any) => ({ turn_id: response.body.turn_id, plan_hash: response.body.plan_hash });
  const prepare = () => {
    state.rows = [row(1, "CERTO", 60, { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", UVA: "MOSCATO" }),
      row(2, "ERRADO", 60, { CATEGORIA: "ESPUMANTE", TIPO: "ROSE", UVA: "MOSCATO" })];
    state.proposed = { group_by: "marca" };
  };
  it("changes alcohol-free monthly brands to manufacturers without adding filters and reports unidentified manufacturers", async () => {
    state.monthlyRows = [
      monthlyRow(1, "ALFA_ZERO", 40, { "MÊS": "OUTUBRO", EMPRESA: "FABRICANTE_ALFA",
        CATEGORIA: "ESPUMANTE", "TIPO ESPUMANTE": "ZERO ALCOOL", "NACIONAL / IMPORTADO": "NACIONAL" }),
      monthlyRow(2, "BETA_ZERO", 60, { "MÊS": "OUTUBRO", EMPRESA: "FABRICANTE_BETA",
        CATEGORIA: "VINHO", "TIPO ESPUMANTE": "ZERO ALCOOL", "NACIONAL / IMPORTADO": "IMPORTADO" }),
      monthlyRow(3, "GAMA_ZERO", 30, { "MÊS": "OUTUBRO", EMPRESA: "NAN", "TIPO ESPUMANTE": "ZERO ALCOOL" }),
      monthlyRow(4, "DELTA_ZERO", 20, { "MÊS": "OUTUBRO", EMPRESA: "OUTRO FABRICANTE", "TIPO ESPUMANTE": "ZERO ALCOOL" }),
      monthlyRow(5, "REGULAR", 10, { "MÊS": "OUTUBRO", EMPRESA: "FABRICANTE_REGULAR", "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT" }),
    ];
    const brands = await rawAsk("Quais as principais marcas de zero alcool do ultimo mes?");
    const original = structuredClone(state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0]);
    await rawAsk(brands.body.suggestions[0], {}, tokens(brands));
    expect(state.credits).toBe(19);
    state.proposed = { group_by: "fabricante", categoria: "VINHO", nac_imp: "Nacional", fino_mesa: "Vinho Fino" };
    const manufacturers = await rawAsk("E os fabricantes?");
    expect(manufacturers.body.pending_confirmation).toBe(true);
    expect(manufacturers.body.answer).toContain("10/2026");
    expect(state.phase).toBe(0);
    expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args)
      .toEqual([{ ...original, group_by: "fabricante" }]);
    expect(state.credits).toBe(19);
    const delivered = await rawAsk(manufacturers.body.suggestions[0], {}, tokens(manufacturers));
    expect(delivered.body.answer).toContain("FABRICANTE_ALFA");
    expect(delivered.body.answer).toContain("FABRICANTE_BETA");
    expect(delivered.body.answer).not.toContain("FABRICANTE_REGULAR");
    expect(delivered.body.answer).not.toContain("NAN");
    expect(delivered.body.answer).not.toContain("OUTRO FABRICANTE");
    expect(delivered.body.answer).toContain("2 de 4 registros elegíveis");
    expect(delivered.body.answer).toContain("fabricantes identificados, não ao recorte inteiro");
    expect(state.credits).toBe(18);
    const back = await rawAsk("E as marcas?");
    expect(back.body.pending_confirmation).toBe(true);
    expect(state.phase).toBe(0);
    expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args).toEqual([original]);
    expect(state.credits).toBe(18);
  });
  it("does not charge for a manufacturer ranking containing only unidentified names", async () => {
    state.rows = [
      row(1, "ALFA", 40, { FABRICANTE: "NAN", "TIPO ESPUMANTE": "BRANCO SEM ALCOOL" }),
      row(2, "BETA", 60, { FABRICANTE: "OUTRO FABRICANTE", "TIPO ESPUMANTE": "TINTO SEM ALCOOL" }),
    ];
    const brands = await rawAsk("Quais as principais marcas de zero alcool?");
    await rawAsk(brands.body.suggestions[0], {}, tokens(brands));
    const manufacturers = await rawAsk("E os fabricantes?");
    const delivered = await rawAsk(manufacturers.body.suggestions[0], {}, tokens(manufacturers));
    expect(delivered.body.answer).toContain("NÃO ENCONTRADO");
    expect(delivered.body.answer).toContain("2 de 2 registros elegíveis");
    expect(state.credits).toBe(19);
  });
  it.each([false, true])("queries alcohol-free brands with a complete canonical scope (monthly: %s)", async monthly => {
    state.rows = [
      row(1, "ZERO_ESPUMANTE", 40, { CATEGORIA: "ESPUMANTE", "TIPO ESPUMANTE": "BRANCO SEM ALCOOL" }),
      row(2, "ZERO_VINHO", 50, { CATEGORIA: "VINHO", "TIPO ESPUMANTE": "TINTO SEM ALCOOL" }),
      row(3, "REGULAR_ALCOOL", 30, { CATEGORIA: "ESPUMANTE", "TIPO ESPUMANTE": "BRUT" }),
    ];
    state.monthlyRows = [
      monthlyRow(1, "ZERO_ESPUMANTE", 40, { "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE", "TIPO ESPUMANTE": "ZERO ALCOOL" }),
      monthlyRow(2, "ZERO_VINHO", 50, { "MÊS": "OUTUBRO", CATEGORIA: "VINHO", "TIPO ESPUMANTE": "ZERO ALCOOL" }),
      monthlyRow(3, "REGULAR_ALCOOL", 30, { "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE", "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT" }),
    ];
    state.proposed = { group_by: "marca", categoria: "ESPUMANTE", tipo: "VINHO OUTROS", tipo_espumante: "BRUT",
      marca: "ZERO ALCOOL", fino_mesa: "Mesa", pais_origem: "Franca", nac_imp: "Nacional",
      tam_garrafa: 1500, preco_min: 100, top_n: 15 };
    const receipt = await rawAsk(`Quais as principais marcas de zero alcool${monthly ? " no ultimo mes" : ""}?`,
      {}, {}, monthly ? "consolidated" : "default");
    expect(receipt.body.pending_confirmation).toBe(true);
    expect(receipt.body.answer).toContain("sem álcool");
    const call = state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0];
    expect(call).toEqual({ tool: "get_retail_stats", group_by: "marca", result_kind: "ranking",
      rank_by: "value", top_n: 15, sem_alcool: true });
    expect(state.filtros._pendingRetailConfirmation.plan.execution.retail_data_policy.preferred)
      .toBe(monthly ? "monthly" : "ytd");
    expect(state.phase).toBe(0); // No model can append an unsolicited filter.
    expect(call.sem_alcool).toBe(true);
    expect(call.tipo).toBeUndefined();
    expect(receipt.body.answer).not.toContain("cor/tipo:");
    expect(call.tipo_espumante).toBeUndefined();
    expect(call.categoria).toBeUndefined();
    expect(call.marca).toBeUndefined();
    expect(state.credits).toBe(20);
    const response = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(response.body.answer).toContain("ZERO_ESPUMANTE");
    expect(response.body.answer).toContain("ZERO_VINHO");
    expect(response.body.answer).not.toContain("REGULAR_ALCOOL");
    expect(state.credits).toBe(19);
  });
  it("keeps zero alcohol on empty-result follow-ups and monthly revisions instead of returning unrelated manufacturers", async () => {
    state.rows = [row(1, "REGULAR_ALCOOL", 30, { "TIPO ESPUMANTE": "BRUT" })];
    state.monthlyRows = [monthlyRow(1, "MENSAL_ZERO", 40, {
      "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE", "TIPO ESPUMANTE": "ZERO ALCOOL",
    }), monthlyRow(2, "MENSAL_REGULAR", 20, { "MÊS": "OUTUBRO", "TIPO ESPUMANTE": "MOSCATEL / DOCE" })];
    state.proposed = { group_by: "marca", tipo_espumante: "ZERO ALCOOL" };
    const first = await rawAsk("Quais as principais marcas de zero alcool?");
    const empty = await rawAsk(first.body.suggestions[0], {}, tokens(first));
    expect(empty.body.answer).toContain("NÃO ENCONTRADO");
    expect(state.credits).toBe(20);
    state.proposed = { group_by: "fabricante", top_n: 30, nac_imp: "Nacional" };
    const similar = await rawAsk("Procure opções semelhantes que realmente existam nesta base.");
    expect(similar.body.answer).toContain("manter o filtro sem álcool");
    expect(similar.body.pending_confirmation).not.toBe(true);
    expect(state.phase).toBe(0);
    const latest = await rawAsk("ultimo mes Sem alcool");
    expect(latest.body.pending_confirmation).toBe(true);
    expect(latest.body.answer).toContain("10/2026");
    const repeated = await rawAsk("Sem alcool");
    expect(repeated.body.pending_confirmation).toBe(true);
    expect(repeated.body.answer).toContain("10/2026");
    const call = state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0];
    expect(call).toMatchObject({ sem_alcool: true, group_by: "marca" });
    expect(state.credits).toBe(20);
    const result = await rawAsk(repeated.body.suggestions[0], {}, tokens(repeated));
    expect(result.body.answer).toContain("MENSAL_ZERO");
    expect(result.body.answer).not.toContain("MENSAL_REGULAR");
    expect(state.credits).toBe(19);
  });
  it.each([false, true])("repairs an invalid legacy receipt on the exact reported correction (split: %s)", async split => {
    state.monthlyRows = [
      monthlyRow(1, "ZERO_DO_MES", 40, { "MÊS": "OUTUBRO", "TIPO ESPUMANTE": "ZERO ALCOOL" }),
      monthlyRow(2, "REGULAR_DO_MES", 40, { "MÊS": "OUTUBRO", "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT" }),
    ];
    const root = "Quais as principais marcas de zero alcool no ultimo mes?";
    const first = await rawAsk(root);
    const legacy = state.filtros._pendingRetailConfirmation;
    const originalCall = legacy.plan.execution.tool_args[0];
    const bad = { ...originalCall, tipo_espumante: "BRUT", categoria: "ESPUMANTE", fino_mesa: "Mesa" };
    legacy.plan.execution.tool_args = split
      ? [{ ...bad, nac_imp: "Nacional" }, { ...bad, nac_imp: "Importado" }] : [bad];
    if (split) {
      legacy.plan.question = "ultimo mes somente sem alcool";
      state.messages.push({ role: "user", content: "Alterar pesquisa" },
        { role: "user", content: "ultimo mes somente sem alcool" },
        { role: "assistant", content: "legacy split check" });
    }
    state.proposedCalls = [{ tool: "get_retail_stats", args: { ...bad, nac_imp: "Nacional" } },
      { tool: "get_retail_stats", args: { ...bad, nac_imp: "Importado" } }];
    const revised = await rawAsk("ultimo mes somente sem alcool");
    expect(revised.body.pending_confirmation).toBe(true);
    expect(revised.body.answer).toContain("10/2026");
    expect(state.phase).toBe(0);
    expect(state.credits).toBe(20);
    const pending = state.filtros._pendingRetailConfirmation;
    expect(pending.turn_id).not.toBe(first.body.turn_id);
    expect(pending.plan.execution.tool_args).toEqual([{ tool: "get_retail_stats",
      group_by: "marca", top_n: 15, rank_by: "value", sem_alcool: true, result_kind: "ranking" }]);
    const obsolete = await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(first));
    expect(obsolete.status).toBe(409);
    expect(state.credits).toBe(20);
    const result = await rawAsk(revised.body.suggestions[0], {}, tokens(revised));
    expect(result.body.answer).toContain("ZERO_DO_MES");
    expect(result.body.answer).not.toContain("REGULAR_DO_MES");
    expect(state.credits).toBe(19);
  });
  it.each([false, true])("recognizes table wine, including a legacy catalog clarification (%s)", async legacy => {
    const original = "Quais são principais vinhos de mesa no ultimo mes?";
    state.rows = [row(1, "HISTORICO_MESA", 12, { "FINO / MESA": "Vinho de Mesa" })];
    state.monthlyRows = [
      monthlyRow(1, "MESA_DO_MES", 18, { "MÊS": "OUTUBRO", "FINO / MESA / SIDRA": "Vinho de Mesa" }),
      monthlyRow(2, "FINO_DO_MES", 90, { "MÊS": "OUTUBRO", "FINO / MESA / SIDRA": "Vinho Fino" }),
    ];
    // Deliberately wrong provider interpretation must not override the class.
    state.proposed = { group_by: "marca", marca: "MESA", fino_mesa: "Vinho Fino", top_n: 15 };
    if (legacy) {
      state.filtros._pendingRetailCatalog = {
        question: "Vinho de Mesa é categoria",
        choices: ["marca", "regiao", "doc", "uva"].map(field => ({ field, value: "MESA E CATEGORIA" })),
      };
      state.messages = [{ role: "user", content: original },
        { role: "assistant", content: "Não identifiquei MESA..." },
        { role: "user", content: "Vinho de Mesa é categoria" }];
    }
    const receipt = await rawAsk(legacy ? "Vinho de Mesa é categoria" : original);
    expect(receipt.body.pending_confirmation).toBe(true);
    expect(receipt.body.answer).toContain("10/2026");
    expect(receipt.body.answer).toContain("Vinho de Mesa");
    expect(receipt.body.answer).not.toContain("Não identifiquei");
    expect(receipt.body.suggestions).toHaveLength(3);
    const calls = state.filtros._pendingRetailConfirmation.plan.execution.tool_args;
    expect(calls[0]).toMatchObject({ categoria: "VINHO", fino_mesa: "Vinho de Mesa" });
    expect(calls[0].marca).toBeUndefined();
    expect(state.queries.filter(query => query.columns === "*")).toHaveLength(0);
    expect(state.credits).toBe(20);
    const data = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(data.status).toBe(200);
    expect(data.body.answer).toContain("10/2026");
    expect(data.body.answer).toContain("MESA_DO_MES");
    expect(data.body.answer).not.toContain("FINO_DO_MES");
    expect(data.body.answer).not.toContain("HISTORICO_MESA");
    expect(state.credits).toBe(19);
  });
  it("changes fine wine to table wine without losing the monthly scope or other filters", async () => {
    state.monthlyRows = [monthlyRow(1, "MESA_DO_MES", 18, {
      "MÊS": "OUTUBRO", "FINO / MESA / SIDRA": "Vinho de Mesa",
    })];
    state.proposed = { group_by: "marca", fino_mesa: "Vinho Fino", top_n: 50 };
    const fine = await rawAsk("Top 50 vinhos finos no ultimo mes");
    expect(fine.body.pending_confirmation).toBe(true);
    const previous = structuredClone(state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0]);
    await rawAsk("Alterar pesquisa", {}, tokens(fine));
    const mesa = await rawAsk("Vinho de Mesa é categoria");
    expect(mesa.body.pending_confirmation).toBe(true);
    expect(mesa.body.answer).toContain("10/2026");
    expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0])
      .toEqual({ ...previous, fino_mesa: "Vinho de Mesa" });
    expect(state.phase).toBe(0);
    expect(state.credits).toBe(20);
  });
  it("replays the reported sequence with one scope, retained month and explicit paid confirmation only", async () => {
    state.rows = [row(1, "HISTORICO", 22, { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO" })];
    state.monthlyRows = [monthlyRow(1, "MENSAL_BRANCO", 77, {
      "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE", TIPO: "BRANCO",
    }), monthlyRow(2, "MENSAL_ROSE", 99, { "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE", TIPO: "ROSE" })];
    state.proposed = { group_by: "segmento", top_n: 15 };
    const first = await rawAsk("Qual o preço retail médio dos vinhos por segmento?");
    expect(first.body.pending_confirmation).toBe(true);
    await rawAsk("Alterar pesquisa", {}, tokens(first));
    for (const question of ["50 ranking", "Resultado: Ranking por segmentos · 50"]) {
      const edited = await rawAsk(question);
      expect(edited.body.pending_confirmation).toBe(true);
      expect(edited.body.answer).toContain("50");
      expect(edited.body.answer).toContain("faixas de preço");
      expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args).toHaveLength(1);
      expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0].top_n).toBe(50);
      expect(state.phase).toBe(0);
    }
    let monthly = await rawAsk("ultimo mes");
    monthly = await rawAsk("ultimo mes"); // Repeating a request is NOT acceptance.
    expect(monthly.body.pending_confirmation).toBe(true);
    expect(monthly.body.answer).toContain("10/2026");
    expect(state.credits).toBe(20);
    expect(state.queries.filter(query => query.columns === "*")).toHaveLength(0);
    expect((await rawAsk(first.body.suggestions[0], {}, tokens(first))).status).toBe(409);
    const segmentData = await rawAsk(monthly.body.suggestions[0], {}, tokens(monthly));
    expect(segmentData.status).toBe(200);
    expect(segmentData.body.answer).toContain("10/2026");
    expect(state.credits).toBe(19);

    // Even if the model repeats the same query twice, the new manifest has one block.
    state.proposedCalls = Array.from({ length: 2 }, () => ({ tool: "search_retail_products",
      args: { categoria: "ESPUMANTE", limit: 50, order_by: "value_desc" } }));
    const sparkling = await rawAsk("top 50 espumantes mais vendidos no ultimo mes");
    expect(sparkling.body.pending_confirmation).toBe(true);
    const frozen = structuredClone(state.filtros._pendingRetailConfirmation.plan.execution.tool_args);
    expect(frozen).toHaveLength(1);
    await rawAsk("Alterar pesquisa", {}, tokens(sparkling));
    let white = await rawAsk("tipo branco");
    white = await rawAsk("tipo branco");
    expect(white.body.pending_confirmation).toBe(true);
    expect(white.body.answer).toContain("10/2026");
    expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args).toEqual([{ ...frozen[0], tipo: "BRANCO" }]);
    expect(state.phase).toBe(0);
    expect(state.credits).toBe(19);
    const before = state.queries.filter(query => query.columns === "*").length;
    const data = await rawAsk(white.body.suggestions[0], {}, tokens(white));
    expect(data.status).toBe(200);
    expect(data.body.answer).toContain("10/2026");
    expect(data.body.answer).toContain("MENSAL_BRANCO");
    expect(data.body.answer).not.toContain("MENSAL_ROSE");
    expect(data.body.answer).not.toContain("HISTORICO");
    expect(state.queries.filter(query => query.columns === "*")).toHaveLength(before + 1);
    expect(state.commits).toHaveLength(2);
    expect(state.credits).toBe(18);
    const replay = await rawAsk(white.body.suggestions[0], {}, tokens(white));
    expect(replay.body.replayed).toBe(true);
    expect(state.commits).toHaveLength(2);
    expect(state.credits).toBe(18);
  });
  it("changes only the period for Último preço, preserves the product scope and asks for new approval", async () => {
    state.rows = [row(1, "ALMAVIVA", 1000)];
    state.monthlyRows = [monthlyRow(1, "ALMAVIVA", 3500, { "MÊS": "OUTUBRO" })];
    state.proposedTool = "search_retail_products";
    state.proposed = { descricao: "Almaviva", categoria: "VINHO", tipo: "VINHO TINTO", limit: 20 };
    const original = await rawAsk("Qual o preço do Almaviva?");
    expect(original.body.pending_confirmation).toBe(true);
    expect(original.body.answer).toContain("24 meses");
    const scope = structuredClone(state.filtros._pendingRetailConfirmation.plan.execution.tool_args);
    const changed = await rawAsk("Alterar pesquisa", {}, tokens(original));
    expect(changed.status).toBe(200);
    // A new model interpretation would lose the intended product and filters.
    state.proposed = { descricao: "OUTRO", tipo: "BRANCO", limit: 1 };
    const latest = await rawAsk("Ultimo preço");
    expect(latest.body.pending_confirmation).toBe(true);
    expect(latest.body.answer).toContain("10/2026");
    expect(latest.body.answer).toContain("Almaviva");
    expect(latest.body.answer).not.toContain("produtos/SKUs");
    expect(latest.body.answer).not.toContain("Ordenação");
    expect(latest.body.answer).not.toContain("💡");
    expect(latest.body.answer).not.toContain("Confirmar e consultar");
    expect(latest.body.suggestions).toHaveLength(3);
    expect(state.filtros._pendingRetailConfirmation.plan.execution.tool_args).toEqual(scope);
    expect(state.phase).toBe(0);
    expect(state.credits).toBe(20);
    expect(state.commits).toHaveLength(0);
    const outdated = await rawAsk(original.body.suggestions[0], {}, tokens(original));
    expect(outdated.status).toBe(409);
    const confirmed = await rawAsk(latest.body.suggestions[0], {}, tokens(latest));
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.answer).toContain("3500,00");
    expect(confirmed.body.answer).toContain("10/2026");
    expect(state.credits).toBe(19);
    const replay = await rawAsk(latest.body.suggestions[0], {}, tokens(latest));
    expect(replay.body.replayed).toBe(true);
    expect(state.credits).toBe(19);
  });
  it("executes the reported latest-month SKU question against the published confirmation guard", async () => {
    state.proposedTool = "search_retail_products";
    state.proposed = { limit: 15, order_by: "volume" };
    state.monthlyRows = [monthlyRow(1, "ALFA", 70, { "MÊS": "OUTUBRO" })];
    const receipt = await rawAsk("Quais são os vinhos mais vendidos da última base de preço?");
    expect(receipt.body.pending_confirmation).toBe(true);
    expect(receipt.body.answer).toContain("10/2026");
    expect(state.filtros._pendingMarketIntentConfirmation).toMatchObject({
      turn_id: receipt.body.turn_id, plan_hash: receipt.body.plan_hash,
    });
    const response = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("ALFA");
    expect(response.body.answer).toContain("10/2026");
    expect(state.credits).toBe(19);
    expect(state.commits).toHaveLength(1);
    expect(state.filtros._pendingMarketIntentConfirmation).toBeUndefined();
    expect(state.filtros._pendingRetailConfirmation).toBeUndefined();
    const replay = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(replay.body.replayed).toBe(true);
    expect(state.credits).toBe(19);
  });
  it("repairs a valid pre-fix receipt without changing its frozen plan or interpreting again", async () => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais até R$80");
    const frozen = structuredClone(state.filtros._pendingRetailConfirmation.plan);
    delete state.filtros._pendingMarketIntentConfirmation;
    const response = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(response.status).toBe(200);
    expect(state.phase).toBe(0);
    expect(state.commits[0].p_execution_plan).toEqual(frozen);
    expect(state.commits[0].p_receipt.turn_id).toBe(receipt.body.turn_id);
    expect(state.credits).toBe(19);
  });
  it("preserves the receipt and balance after an atomic failure and safely retries", async () => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais até R$80");
    state.commitFail = true;
    const failed = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(failed.status).toBe(500);
    expect(state.credits).toBe(20);
    expect(state.commits).toHaveLength(0);
    expect(state.filtros._pendingRetailConfirmation.turn_id).toBe(receipt.body.turn_id);
    state.commitFail = false;
    const retry = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(retry.status).toBe(200);
    expect(state.credits).toBe(19);
    expect(state.commits).toHaveLength(1);
  });
  it("shows source, rank, price and crossed filters before reading market rows or charging", async () => {
    prepare();
    const response = await rawAsk("Marcas de espumantes brancos nacionais, uva Moscato, 750ml entre R$40 e R$80");
    expect(response.status).toBe(200);
    expect(response.body.pending_confirmation).toBe(true);
    for (const text of ["24 meses", "ESPUMANTE", "BRANCO", "Nacional", "MOSCATO", "750 ml", "40,00", "80,00"])
      expect(response.body.answer).toContain(text);
    expect(state.queries.filter(q => q.table === "market_brasil_retail")).toHaveLength(0);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("executes the frozen manifest without another model proposal and charges once", async () => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais, uva Moscato, até R$80");
    state.proposed = { group_by: "categoria", tipo: "ROSE", nac_imp: "Importado" };
    const response = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(response.body.answer).toContain("CERTO");
    expect(response.body.answer).not.toContain("ERRADO");
    expect(state.phase).toBe(0);
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_receipt.confirmation_plan_hash).toBe(receipt.body.plan_hash);
    const repeated = await rawAsk(receipt.body.suggestions[0], {}, tokens(receipt));
    expect(repeated.body.replayed).toBe(true);
    expect(repeated.body.answer).toBe(response.body.answer);
    expect(state.credits).toBe(19);
    expect(state.commits).toHaveLength(1);
    expect(state.filtros._pendingRetailConfirmation).toBeUndefined();
  });
  it("cancels for free and rejects a reused cancelled receipt", async () => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais");
    const cancelled = await rawAsk("Cancelar", {}, tokens(receipt));
    expect(cancelled.body.answer).toContain("cancelada");
    expect((await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(receipt))).status).toBe(409);
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q => q.table === "market_brasil_retail")).toHaveLength(0);
  });
  it("revises the pending cut for free, preserving its other filters and rejecting the older version", async () => {
    prepare();
    const original = await rawAsk("Marcas de espumantes brancos nacionais, uva Moscato, até R$80");
    const change = await rawAsk("Alterar pesquisa", {}, tokens(original));
    expect(change.body.answer).toContain("corrigir");
    const revised = await rawAsk("Apenas importados");
    expect(state.filtros._pendingRetailConfirmation.plan.question).toBe("Apenas importados");
    expect(revised.body.pending_confirmation).toBe(true);
    expect(revised.body.plan_hash).not.toBe(original.body.plan_hash);
    for (const text of ["ESPUMANTE", "BRANCO", "Importado", "MOSCATO", "80,00"])
      expect(revised.body.answer).toContain(text);
    expect((await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(original))).status).toBe(409);
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q => q.table === "market_brasil_retail")).toHaveLength(0);
  });
  it.each(["expired", "tampered"])("rejects an %s frozen plan before reading business data", async problem => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais");
    if (problem === "expired") state.filtros._pendingRetailConfirmation.created_at = "2000-01-01T00:00:00Z";
    else state.filtros._pendingRetailConfirmation.plan.execution.tool_args[0].tipo = "ROSE";
    expect((await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(receipt))).status).toBe(409);
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q => q.table === "market_brasil_retail")).toHaveLength(0);
  });
  it("pins the monthly period and refuses a new latest month without a fresh approval", async () => {
    state.monthlyRows = [monthlyRow(1, "CERTO", 60, { "MÊS": "OUTUBRO", TIPO: "BRANCO" })];
    state.proposed = { group_by: "marca" };
    const receipt = await rawAsk("Marcas de vinhos brancos na última base disponível");
    expect(receipt.body.answer).toContain("10/2026");
    expect(state.queries.filter(q => q.table === "market_ai_brasil_retail_mensal" && q.columns === "*")).toHaveLength(0);
    state.monthlyRows.push(monthlyRow(2, "NOVO", 70, { "MÊS": "NOVEMBRO", TIPO: "BRANCO" }));
    const response = await rawAsk("Confirmar e consultar (1 crédito)", {}, {
      turn_id: receipt.body.turn_id, plan_hash: receipt.body.plan_hash,
    });
    expect(response.status).toBe(409);
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q => q.table === "market_ai_brasil_retail_mensal" && q.columns === "*")).toHaveLength(0);
  });
  it("presents a free understanding with an empty wallet but refuses paid execution", async () => {
    prepare(); state.credits = 0;
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais");
    expect(receipt.body.pending_confirmation).toBe(true);
    const response = await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(receipt));
    expect(response.status).toBe(402);
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q => q.table === "market_brasil_retail")).toHaveLength(0);
  });
  it("keeps the approved plan recoverable after a source failure, without charging the failed attempt", async () => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais");
    state.sourceFail = true;
    const failed = await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(receipt));
    expect(failed.body.answer).toContain("FALHA NA CONSULTA");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.filtros._pendingRetailConfirmation.turn_id).toBe(receipt.body.turn_id);
    state.sourceFail = false;
    const recovered = await rawAsk("Confirmar e consultar (1 crédito)", {}, tokens(receipt));
    expect(recovered.body.answer).toContain("CERTO");
    expect(recovered.body.turn_id).toBe(receipt.body.turn_id);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);
  });
  it("restores only the pending receipt identity and hides its internal plan from session filters", async () => {
    prepare();
    const receipt = await rawAsk("Marcas de espumantes brancos nacionais");
    const restored = await request.get(`/market-ai/sessions/${state.sessionId}`);
    expect(restored.body.pending_confirmation).toBe(true);
    expect(restored.body.retail_confirmation).toEqual(tokens(receipt));
    expect(restored.body.session.filtros._pendingRetailConfirmation).toBeUndefined();
    expect(state.commits).toHaveLength(0);
  });
});

describe("Retail untyped names resolved from physical catalog fixtures", () => {
  it("freezes catalog resolution in the receipt and confirms without rereading the catalog", async () => {
    state.rows = [row(1, "ALFA", 80, { REGIAO: "BORDEAUX" })];
    state.proposed = { marca: "Bordeaux" };
    const receipt = await rawAsk("Quais os SKUs de Bordeaux?");
    expect(receipt.body.pending_confirmation).toBe(true);
    expect(receipt.body.answer).toContain("BORDEAUX");
    expect(state.commits).toHaveLength(0);
    const catalogReadCount = () => state.queries.filter(query =>
      query.table === "market_brasil_retail" && query.columns.includes('"REGIAO"')
      && !query.columns.includes("DESCRICAO")).length;
    expect(catalogReadCount()).toBe(2);
    state.rows.push(row(2, "BORDEAUX", 90, { REGIAO: "OUTROS", FONTE: "VAREJO" }));
    const response = await rawAsk("Confirmar e consultar (1 crédito)", {}, {
      turn_id: receipt.body.turn_id, plan_hash: receipt.body.plan_hash,
    });
    expect(response.body.pending_confirmation).toBeUndefined();
    expect(response.body.answer).toContain("ALFA");
    expect(catalogReadCount()).toBe(2);
    expect(lastArgs().regiao).toBe("BORDEAUX");
    expect(lastArgs().marca).toBeUndefined();
    expect(state.commits).toHaveLength(1);
  });
  it("does not turn a physical CYT region into a commercial alias filter", async () => {
    state.rows = [row(1, "ALFA", 80, { REGIAO: "CYT" }),
      row(2, "BETA", 90, { REGIAO: "OUTROS" })];
    state.proposed = { marca: "CYT" };
    const first = await ask("Quais os SKUs de CYT?");
    expect(first.body.answer).toContain("ALFA");
    expect(first.body.answer).not.toContain("BETA");
    expect(lastArgs().regiao).toBe("CYT");
    expect(lastArgs().marca).toBeUndefined();
    expect(state.commits).toHaveLength(1);
    state.proposed = { marca: "Concha y Toro" };
    const followUp = await ask("E por faturamento?");
    expect(followUp.body.answer).toContain("ALFA");
    expect(lastArgs().regiao).toBe("CYT");
    expect(lastArgs().marca).toBeUndefined();
    expect(state.commits).toHaveLength(2);
  });
  it.each(["Região: CYT", "Marca: Concha y Toro"])("honors %s after a CYT alias/region collision", async choice => {
    state.rows = [row(1, "ALFA", 80, { REGIAO: "CYT" }),
      row(2, "Concha y Toro", 90, { REGIAO: "OUTROS" })];
    state.proposed = { marca: "CYT" };
    const first = await ask("Quais os SKUs de CYT?");
    expect(first.body.answer).toContain("mais de um campo");
    expect(first.body.suggestions).toEqual(expect.arrayContaining(["Região: CYT", "Marca: Concha y Toro"]));
    expect(state.commits).toHaveLength(0);
    expect(state.phase).toBe(0);
    const second = await ask(choice);
    if (choice.startsWith("Região")) {
      expect(second.body.answer).toContain("ALFA");
      expect(second.body.answer).not.toContain("**1. Concha y Toro");
      expect(lastArgs().regiao).toBe("CYT");
      expect(lastArgs().marca).toBeUndefined();
    } else {
      expect(second.body.answer).toContain("Concha y Toro");
      expect(second.body.answer).not.toContain("ALFA");
      expect(lastArgs().marca).toBe("Concha y Toro");
      expect(lastArgs().regiao).toBeUndefined();
    }
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);
  });
  it.each([
    ["Bordeaux", "REGIAO", "regiao", "BORDEAUX"],
    ["carmenere", "UVA", "uva", "CARMÉNÈRE"],
    ["sao emilion", "DOC", "doc", "São Émilion"],
  ])("resolves %s before the immutable plan and removes the model's guessed brand", async (name, column, key, canonical) => {
    state.rows = [row(1, "ALFA", 80, { [column]: canonical }),
      row(2, name, 90, { FONTE: "UNKNOWN", [column]: "OUTROS" })];
    state.proposed = { marca: name, descricao: name };
    const response = await ask(`Quais os SKUs de ${name}?`);
    expect(response.body.answer).toContain("ALFA");
    expect(lastArgs()[key]).toBe(canonical);
    expect(lastArgs().marca).toBeUndefined();
    expect(lastArgs().descricao).toBeUndefined();
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19); // Fixture-only simulated debit.
    const again = await ask("E por faturamento?");
    expect(again.body.answer).toContain("ALFA");
    expect(lastArgs()[key]).toBe(canonical);
    expect(lastArgs().order_by).toBe("value_desc");
  });
  it("offers a free choice then executes the chosen physical field, keeping price and period", async () => {
    state.rows = [
      row(1, "ALFA", 80, { REGIAO: "BORDEAUX" }),
      row(2, "BORDEAUX", 70, { REGIAO: "OUTROS", DOC: "BORDEAUX", FONTE: "VAREJO" }),
      row(3, "CARO", 110, { REGIAO: "BORDEAUX" }),
    ];
    state.proposed = { marca: "Bordeaux" };
    const first = await ask("Quais os SKUs de Bordeaux até R$ 90?");
    expect(first.body.answer).toContain("mais de um campo");
    expect(first.body.suggestions).toEqual(expect.arrayContaining(["Região: BORDEAUX", "Marca: BORDEAUX", "DOC: BORDEAUX"]));
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.phase).toBe(0); // No provider call during clarification.
    expect(state.queries.filter(query => query.table === "market_brasil_retail")
      .every(query => !query.columns.includes("PRECO") && !query.columns.includes("DESCRICAO"))).toBe(true);
    const ambiguous = await ask("sim");
    expect(ambiguous.body.answer).toContain("não identifica");
    expect(state.commits).toHaveLength(0);
    const second = await ask("Região: Bordeaux");
    expect(second.body.answer).toContain("ALFA");
    expect(second.body.answer).not.toContain("CARO");
    expect(lastArgs()).toMatchObject({ regiao: "BORDEAUX", preco_max: 90 });
    expect(lastArgs().marca).toBeUndefined();
    expect(state.filtros._pendingRetailCatalog).toBeNull();
    expect(state.commits).toHaveLength(1);
  });
  it("keeps an absent untyped name free and does not search descriptions for a region", async () => {
    state.rows = [row(1, "ALFA", 80, { REGIAO: "OUTROS", "DESCRICAO COMPLETA": "VINHO BORDEAUX TINTO" })];
    state.proposed = { marca: "Bordeaux" };
    const response = await ask("Quais os SKUs de Bordeaux?");
    expect(response.body.answer).toContain("Não identifiquei");
    expect(response.body.answer).toContain("não prova ausência do produto");
    expect(state.phase).toBe(0);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("fails free on an incomplete catalog, even if one supplier contains a unique match", async () => {
    state.rows = [row(1, "ALFA", 80, { REGIAO: "BORDEAUX" })];
    state.failedSources = ["VAREJO"];
    const response = await ask("Quais os SKUs de Bordeaux?");
    expect(response.body.answer).toContain("FALHA NA CONSULTA");
    expect(response.body.answer).toContain("catálogo");
    expect(state.phase).toBe(0);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("does not mix a monthly DOC with a historical region bearing the same name", async () => {
    state.monthlyRows = [monthlyRow(1, "MENSAL", 80, { "MÊS": "OUTUBRO", DOC: "BORDEAUX", REGIAO: "OUTROS" })];
    state.rows = [row(1, "HISTORICO", 120, { REGIAO: "BORDEAUX" })];
    state.proposed = { marca: "Bordeaux" };
    const response = await ask("Quais os SKUs de Bordeaux em outubro de 2026?");
    expect(response.body.answer).toContain("MENSAL");
    expect(response.body.answer).not.toContain("HISTORICO");
    expect(lastArgs().doc).toBe("BORDEAUX");
    expect(lastArgs().regiao).toBeUndefined();
    expect(state.commits[0].p_execution_plan.execution.retail_data_policy.period).toEqual({ year: 2026, month: 10 });
  });
  it("allows a catalog clarification with no balance, but never a paid data query", async () => {
    state.credits = 0;
    state.rows = [row(1, "BORDEAUX", 80, { REGIAO: "BORDEAUX" })];
    const response = await ask("Quais os SKUs de Bordeaux?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("mais de um campo");
    expect(state.phase).toBe(0);
    const chosen = await ask("Região: Bordeaux");
    expect(chosen.status).toBe(402);
    expect(state.phase).toBe(0);
    expect(state.commits).toHaveLength(0);
  });
  it("keeps monthly ambiguity choices on the frozen monthly period instead of falling back to history", async () => {
    state.monthlyRows = [monthlyRow(1, "ALFA", 80, { "MÊS": "OUTUBRO", REGIAO: "BORDEAUX" }),
      monthlyRow(2, "BORDEAUX", 90, { "MÊS": "OUTUBRO", REGIAO: "OUTROS" })];
    state.rows = [row(3, "HISTORICO", 200, { REGIAO: "BORDEAUX" })];
    state.proposed = { marca: "Bordeaux" };
    const first = await ask("Quais os SKUs de Bordeaux em outubro de 2026?");
    expect(first.body.answer).toContain("mais de um campo");
    expect(state.commits).toHaveLength(0);
    const chosen = await ask("Região");
    expect(chosen.body.answer).toContain("ALFA");
    expect(chosen.body.answer).not.toContain("HISTORICO");
    expect(chosen.body.answer).toContain("10/2026");
    expect(lastArgs().regiao).toBe("BORDEAUX");
    expect(state.commits[0].p_execution_plan.execution.retail_catalog_resolution).toMatchObject({
      source: "market_ai_brasil_retail_mensal", period: { year: 2026, month: 10 },
    });
  });
});

describe("standardized Retail dimensions over HTTP", () => {
  it.each([
    ["Quais as principais DOCs?", "doc", "DOC", "CHABLIS", "MEDOC"],
    ["Quais as principais uvas?", "uva", "UVA", "MERLOT", "CHARDONNAY"],
    ["Quais os principais formatos de embalagem?", "formato_embalagem", "FORMATO EMBALAGEM", "LATA", "BAG IN BOX"],
    ["Quais os principais estilos de espumantes?", "tipo_espumante", "TIPO ESPUMANTE", "BRANCO BRUT", "ROSE MOSCATEL"],
  ])("groups the physical dimension for %s", async (question, group, column, a, b) => {
    const category = group === "tipo_espumante" ? { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO BRUT" } : {};
    state.rows = [
      row(1, "ALFA", 80, { ...category, [column]: a }),
      row(2, "BETA", 80, { ...category, [column]: b }),
      row(3, "GAMMA", 80, { ...category, [column]: "NAO APLICADO" }),
    ];
    state.proposed = { group_by: "segmento" };
    const response = await ask(question);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain(a);
    expect(response.body.answer).toContain(b);
    expect(response.body.answer).toContain("Cobertura parcial");
    expect(lastArgs().group_by).toBe(group);
  });
  it("preserves monthly grouped sparkling styles rather than pretending to split them", async () => {
    state.monthlyRows = [
      monthlyRow(1, "ALFA", 80, { "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE",
        TIPO: "ESPUMANTE", "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT" }),
      monthlyRow(2, "BETA", 80, { "MÊS": "OUTUBRO", CATEGORIA: "ESPUMANTE",
        TIPO: "ESPUMANTE", "TIPO ESPUMANTE": "SEC / DEMI-SEC" }),
    ];
    state.proposed = { group_by: "tipo_espumante", categoria: "ESPUMANTE" };
    const response = await ask("Quais os principais estilos de espumantes em outubro de 2026?");
    expect(response.body.answer).toContain("BRUT / EXTRA-BRUT");
    expect(response.body.answer).toContain("SEC / DEMI-SEC");
    expect(response.body.answer).toContain("estilos agrupados não podem ser separados");
    expect(response.body.answer).toContain("10/2026");
  });
  it("ranks physical regions, not price bands, with unknown coverage excluded", async () => {
    state.rows = [
      row(1, "ALFA", 80, { REGIAO: "BORDEAUX", DOC: "MEDOC", UVA: "MERLOT", "PAIS DE ORIGEM": "FRANCA" }),
      row(2, "BETA", 80, { REGIAO: "BORGONHA", DOC: "CHABLIS", UVA: "CHARDONNAY", "PAIS DE ORIGEM": "FRANCA" }),
      row(3, "GAMMA", 80, { REGIAO: "OUTROS", "PAIS DE ORIGEM": "FRANCA" }),
    ];
    state.proposed = { group_by: "segmento", pais_origem: "FRANCA" };
    const response = await ask("Quais as principais regiões dos vinhos franceses?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Ranking retail por regiões");
    expect(response.body.answer).toContain("BORDEAUX");
    expect(response.body.answer).toContain("BORGONHA");
    expect(response.body.answer).toContain("Cobertura parcial");
    expect(response.body.answer).toContain("50.0% valor");
    expect(lastArgs()).toMatchObject({ group_by: "regiao", pais_origem: "FRANCA" });
  });
  it.each([
    ["região de Bordeaux", "regiao", "REGIAO", "BORDEAUX"],
    ["DOC Chablis", "doc", "DOC", "CHABLIS"],
    ["uva Malbec", "uva", "UVA", "MALBEC"],
    ["formato de embalagem BAG IN BOX", "formato_embalagem", "FORMATO EMBALAGEM", "BAG IN BOX"],
  ])("applies %s to products before ranking, not text in a name", async (phrase, key, column, value) => {
    state.rows = [
      row(1, "ALFA", 80, { [column]: value }),
      row(2, "BETA", 80, { [column]: "OUTROS", "DESCRICAO COMPLETA": `VINHO ${value} 750ML` }),
    ];
    state.proposedTool = "search_retail_products";
    state.proposed = { marca: value };
    const response = await ask(`Quais os SKUs da ${phrase}?`);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("ALFA");
    expect(response.body.answer).not.toContain("BETA");
    expect(lastArgs()[key]).toBe(value);
  });
  it("keeps new filters when offering and querying October instead of mixing the 24M source", async () => {
    state.rows = [row(1, "HISTORICA", 80, { REGIAO: "BORDEAUX" })];
    state.monthlyRows = [
      monthlyRow(1, "SETEMBRO", 90, { REGIAO: "BORDEAUX" }),
      monthlyRow(2, "OUTUBRO", 100, { "MÊS": "OUTUBRO", REGIAO: "BORDEAUX" }),
      monthlyRow(3, "ERRADA", 100, { "MÊS": "OUTUBRO", REGIAO: "OUTROS" }),
    ];
    state.proposedTool = "search_retail_products";
    state.proposed = { regiao: "BORDEAUX" };
    const first = await ask("Quais os SKUs da região de Bordeaux?");
    const latest = first.body.suggestions.find((value: string) => isRetailLatestQuestion(value));
    expect(latest).toBeTruthy();
    const second = await ask(latest);
    expect(second.body.answer).toContain("10/2026");
    expect(second.body.answer).toContain("OUTUBRO");
    expect(second.body.answer).not.toContain("HISTORICA");
    expect(second.body.answer).not.toContain("ERRADA");
    expect(lastArgs().regiao).toBe("BORDEAUX");
  });
  it("does not charge for an absent physical classification or broaden to another field", async () => {
    state.rows = [row(1, "BORDEAUX", 80, { REGIAO: "OUTROS" })];
    state.proposedTool = "search_retail_products";
    state.proposed = { regiao: "BORDEAUX" };
    const response = await ask("Quais os SKUs da região de Bordeaux?");
    expect(response.body.answer).toMatch(/NÃO ENCONTRADO|Nenhum registro/i);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
});

describe("Retail beverage category separation over HTTP", () => {
  const prepare = () => {
    state.rows = [
      row(1, "PURO ALFA", 80, { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO BRUT", "FINO / MESA": "VINHO ESPUMANTE", "DESCRICAO COMPLETA": "ESPUMANTE PURO ALFA BRUT", GARRAFAS: "10" }),
      row(2, "PURO BETA", 80, { CATEGORIA: "ESPUMANTE", TIPO: "ROSE BRUT", "FINO / MESA": "VINHO ESPUMANTE", "DESCRICAO COMPLETA": "ESPUMANTE PURO BETA BRUT", GARRAFAS: "30" }),
      row(3, "CLARA", 80, { CATEGORIA: "ESPUMANTE", TIPO: "OUTROS", "FINO / MESA": "ESPUMANTE", "DESCRICAO COMPLETA": "SIDRA CLARA 660ML", GARRAFAS: "9000" }),
      row(4, "DOCE", 80, { CATEGORIA: "ESPUMANTE", TIPO: "OUTROS", "FINO / MESA": "ESPUMANTE", "DESCRICAO COMPLETA": "ESPUMANTE FILTRADO DOCE 660ML", GARRAFAS: "9000" }),
      row(5, "MACA", 80, { CATEGORIA: "SIDRA", TIPO: "OUTROS", "FINO / MESA": "SIDRA", "DESCRICAO COMPLETA": "SIDRA MACA 660ML" }),
      row(6, "SUAVE", 80, { CATEGORIA: "VINHO", TIPO: "VINHO BRANCO", "FINO / MESA": "Vinho de Mesa", "DESCRICAO COMPLETA": "FILTRADO SUAVE 660ML" }),
    ];
    state.monthlyRows = state.rows.map(item => monthlyRow(item.id, item.MARCA, 80, {
      CATEGORIA: item.CATEGORIA, TIPO: item.TIPO, "FINO / MESA / SIDRA": item["FINO / MESA"],
      "Nome SKU": item["DESCRICAO COMPLETA"], GARRAFAS: item.GARRAFAS,
      FATURAMENTO: String(80 * Number(item.GARRAFAS)), LITROS: String(0.75 * Number(item.GARRAFAS)), CX9L: String(Number(item.GARRAFAS) / 12),
    }));
  };
  it.each(["consolidated", "monthly"])("excludes sidra and filtrado before ranking and calculating shares in %s", async source => {
    prepare();
    state.proposed = { group_by: "marca", categoria: "ESPUMANTE" };
    const response = await ask(`Principais marcas de espumantes nacionais por volume${source === "monthly" ? " da última base disponível" : ""}`);
    expect(response.body.answer).toContain("1. PURO BETA");
    expect(response.body.answer).toContain("75.0% vol");
    expect(response.body.answer).toContain("25.0% vol");
    expect(response.body.answer).not.toMatch(/CLARA|DOCE|MACA|SUAVE/);
    expect(response.body.answer).toContain(source === "monthly" ? "Retail mensal · 09/2026" : "consolidado de 24 meses");
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_receipt.evidence.retail_scope_checks[0]).toMatchObject({ pre_query_ok: true, post_query_ok: true });
  });
  it.each(["consolidated", "monthly"])("excludes incompatible beverages from sparkling SKUs in %s", async source => {
    prepare();
    state.proposedTool = "search_retail_products";
    state.proposed = { categoria: "ESPUMANTE", order_by: "volume_desc" };
    const response = await ask(`Quais os SKUs de espumantes${source === "monthly" ? " da última base disponível" : ""}?`);
    expect(response.body.answer).toContain("PURO BETA");
    expect(response.body.answer).not.toMatch(/CLARA|DOCE|MACA|SUAVE/);
    expect(response.body.answer.match(/\*\*\d+\. /g)).toHaveLength(2);
    expect(state.commits).toHaveLength(1);
  });
  it.each([["sidras", "SIDRA", "CLARA", "MACA"], ["filtrados", "FILTRADO", "DOCE", "SUAVE"]])(
    "can explicitly query %s despite inconsistent source category labels", async (word, category, first, second) => {
      prepare();
      state.proposed = { group_by: "marca", categoria: "ESPUMANTE" };
      const response = await ask(`Quais as principais marcas de ${word}?`);
      expect(response.body.answer).toContain(first);
      expect(response.body.answer).toContain(second);
      expect(response.body.answer).not.toContain("PURO");
      expect(lastArgs()).toMatchObject({ categoria: category });
      expect(state.rows[3].CATEGORIA).toBe("ESPUMANTE");
    },
  );
  it("keeps the categories separate in an unfiltered category ranking", async () => {
    prepare(); state.proposed = { group_by: "categoria" };
    const response = await ask("Quais as principais categorias?");
    expect(response.body.answer).toContain("SIDRA");
    expect(response.body.answer).toContain("FILTRADO");
    expect(response.body.answer).toMatch(/ESPUMANTE.*0\.2% vol/);
  });
});

describe("Retail color HTTP regression and pre-delivery double check", () => {
  afterEach(() => vi.restoreAllMocks());
  it("intersects category, color, origin, grape, region, DOC, format, size, style and exact price", async () => {
    const target = { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", "NAC / IMP": "Nacional",
      REGIAO: "SERRA GAUCHA", DOC: "VALE DOS VINHEDOS", UVA: "MOSCATO",
      "TIPO ESPUMANTE": "BRANCO BRUT", "FORMATO EMBALAGEM": "GARRAFA PADRAO (750ML)",
      "TAM. EMBALAGEM": "750", "PRECO RETAIL": "60" };
    const misses = [
      { CATEGORIA: "VINHO" }, { TIPO: "ROSE" }, { "NAC / IMP": "Importado" },
      { REGIAO: "OUTROS" }, { DOC: "OUTROS" }, { UVA: "CHARDONNAY" },
      { "TIPO ESPUMANTE": "BRANCO MOSCATEL" }, { "FORMATO EMBALAGEM": "LATA" },
      { "TAM. EMBALAGEM": "375" }, { "PRECO RETAIL": "100" },
    ];
    state.rows = [row(1, "COMBINACAO CERTA", 60, target),
      ...misses.map((miss, i) => row(i + 2, `FORA DO RECORTE ${i}`, 60, { ...target, ...miss }))];
    state.proposed = { group_by: "marca" };
    const question = "Quais as marcas de espumantes brancos nacionais da uva Moscato, região de Serra Gaúcha, DOC Vale dos Vinhedos, formato de embalagem Garrafa Padrao (750ml), estilo Brut, 750ml entre R$40 e R$80?";
    expect(finalizeRetailToolCall("get_retail_stats", state.proposed, question).args).toMatchObject({
      categoria: "ESPUMANTE", tipo: "BRANCO", nac_imp: "Nacional", uva: "MOSCATO",
      regiao: "SERRA GAUCHA", doc: "VALE DOS VINHEDOS",
      formato_embalagem: "GARRAFA PADRAO (750ML)", tipo_espumante: "BRUT",
      tam_garrafa: 750, preco_min: 40, preco_max: 80,
    });
    expect(retailScope.matchesRetailScope(state.rows[0],
      finalizeRetailToolCall("get_retail_stats", state.proposed, question).args)).toBe(true);
    const response = await ask(question);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("COMBINACAO CERTA");
    expect(response.body.answer).not.toContain("FORA DO RECORTE");
    expect(response.body.answer).toContain("100.0% vol");
    expect(lastArgs()).toMatchObject({ categoria: "ESPUMANTE", tipo: "BRANCO", nac_imp: "Nacional",
      uva: "MOSCATO", regiao: "SERRA GAUCHA", doc: "VALE DOS VINHEDOS",
      formato_embalagem: "GARRAFA PADRAO (750ML)", tipo_espumante: "BRUT",
      tam_garrafa: 750, preco_min: 40, preco_max: 80 });
    expect(lastArgs().rank_by).not.toBe("volume");
  });
  it("changes only color in a follow-up, retaining the sparkling category and other filters", async () => {
    state.rows = [
      row(1, "BRANCO CERTO", 60, { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", UVA: "MOSCATO" }),
      row(2, "ROSE CERTO", 60, { CATEGORIA: "ESPUMANTE", TIPO: "ROSE", UVA: "MOSCATO" }),
      row(3, "ROSE IMPORTADO", 60, { CATEGORIA: "ESPUMANTE", TIPO: "ROSE", UVA: "MOSCATO", "NAC / IMP": "Importado" }),
      row(4, "ROSE TRANQUILO", 60, { CATEGORIA: "VINHO", TIPO: "ROSE", UVA: "MOSCATO" }),
    ];
    state.proposed = { group_by: "marca" };
    await ask("Marcas de espumantes brancos nacionais da uva Moscato, até R$80");
    const response = await ask("E somente rosés?");
    expect(response.body.answer).toContain("ROSE CERTO");
    expect(response.body.answer).not.toContain("BRANCO CERTO");
    expect(response.body.answer).not.toContain("ROSE IMPORTADO");
    expect(response.body.answer).not.toContain("ROSE TRANQUILO");
    expect(lastArgs()).toMatchObject({ categoria: "ESPUMANTE", tipo: "ROSE",
      nac_imp: "Nacional", uva: "MOSCATO", preco_max: 80 });
  });
  it.each(["consolidated", "monthly"])(
    "crosses category, color and national origin in %s even when the model confuses color with style", async source => {
      const fixtures = [
        { name: "CERTO ALFA", CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", origin: "Nacional", bottles: 10 },
        { name: "CERTO BETA", CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", origin: "Nacional", bottles: 30 },
        { name: "ROSE EXCLUIDO", CATEGORIA: "ESPUMANTE", TIPO: "ROSE", origin: "Nacional", bottles: 9000 },
        { name: "IMPORTADO EXCLUIDO", CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", origin: "Importado", bottles: 9000 },
        { name: "TRANQUILO EXCLUIDO", CATEGORIA: "VINHO", TIPO: "BRANCO", origin: "Nacional", bottles: 9000 },
        { name: "SIDRA EXCLUIDA", CATEGORIA: "SIDRA", TIPO: "BRANCO", origin: "Nacional", bottles: 9000 },
        // A white-sounding name or a Brut style never supplies an absent color.
        { name: "BRANCO SEM COR EXCLUIDO", CATEGORIA: "ESPUMANTE", TIPO: "ESPUMANTE", origin: "Nacional", bottles: 9000 },
      ];
      const question = "Quais os principais espumantes brancos nacionais?";
      state.proposed = { group_by: "marca", categoria: "VINHO", tipo_espumante: "BRANCO" };
      if (source === "monthly") {
        state.monthlyRows = fixtures.map((f, i) => monthlyRow(i + 1, f.name, 80, {
          "MÊS": "OUTUBRO", CATEGORIA: f.CATEGORIA, TIPO: f.TIPO,
          "NACIONAL / IMPORTADO": f.origin.toUpperCase(),
          "Nome SKU": `${f.CATEGORIA} ${f.name} 750ML`,
          "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT",
          GARRAFAS: String(f.bottles), LITROS: String(f.bottles * .75),
          CX9L: String(f.bottles / 12), FATURAMENTO: String(f.bottles * 80),
        }));
      } else {
        state.rows = fixtures.map((f, i) => row(i + 1, f.name, 80, {
          CATEGORIA: f.CATEGORIA, TIPO: f.TIPO, "NAC / IMP": f.origin,
          "DESCRICAO COMPLETA": `${f.CATEGORIA} ${f.name} 750ML`,
          "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT", GARRAFAS: String(f.bottles),
        }));
      }
      const response = await ask(question + (source === "monthly" ? " Na última base disponível." : ""));
      expect(response.status).toBe(200);
      expect(response.body.answer).toContain("CERTO BETA");
      expect(response.body.answer).toContain("CERTO ALFA");
      expect(response.body.answer).toContain("75.0% vol");
      for (const f of fixtures.slice(2)) expect(response.body.answer).not.toContain(f.name);
      expect(lastArgs()).toMatchObject({ categoria: "ESPUMANTE", tipo: "BRANCO", nac_imp: "Nacional" });
      expect(lastArgs().tipo_espumante).toBeUndefined();
      expect(state.commits[0].p_receipt.evidence.retail_scope_checks)
        .toEqual([expect.objectContaining({ pre_query_ok: true, post_query_ok: true, reasons: [] })]);
      expect(state.credits).toBe(19);
    },
  );
  it.each([
    "Quais os principais espumantes nacionais brancos?",
    "Quais os principais espumantes brasileiros brancos?",
    "Quais os principais espumantes brancos nacionais?",
  ])("protects reordered compound syntax: %s", async question => {
    state.proposed = { group_by: "marca" };
    state.rows = [
      row(1, "CERTO", 80, { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO" }),
      row(2, "COR ERRADA", 80, { CATEGORIA: "ESPUMANTE", TIPO: "ROSE" }),
      row(3, "ORIGEM ERRADA", 80, { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", "NAC / IMP": "Importado" }),
    ];
    const response = await ask(question);
    expect(response.body.answer).toContain("CERTO");
    expect(response.body.answer).not.toContain("COR ERRADA");
    expect(response.body.answer).not.toContain("ORIGEM ERRADA");
    expect(lastArgs()).toMatchObject({ categoria: "ESPUMANTE", tipo: "BRANCO", nac_imp: "Nacional" });
  });
  it.each([["brancos", "BRANCO"], ["tintos", "TINTO"], ["rosés", "ROSE"]])(
    "ranks only %s, including source variants and the correct volume denominator", async (word, color) => {
      state.proposed = { group_by: "marca", tipo: "VINHO", rank_by: "value" };
      state.rows = [
        row(1, "COR ALFA", 50, { TIPO: `VINHO ${color}`, GARRAFAS: "100" }),
        row(2, "COR BETA", 50, { TIPO: color, GARRAFAS: "300" }),
        row(3, "COR GAMA", 50, { TIPO: `${color} SECO`, GARRAFAS: "100" }),
        row(4, "COR ERRADA", 50, { TIPO: color === "TINTO" ? "BRANCO" : "TINTO", GARRAFAS: "9000" }),
        row(5, "ESPUMANTE EXCLUIDO", 50, { CATEGORIA: "ESPUMANTE", TIPO: `${color} BRUT` }),
      ];
      const response = await ask(`Quais são as marcas de vinhos ${word} mais vendidas em volume?`);
      expect(response.status).toBe(200);
      expect(response.body.answer).toContain("1. COR BETA");
      expect(response.body.answer).toContain("60.0% vol");
      expect(response.body.answer).toContain("COR GAMA");
      expect(response.body.answer).not.toContain("COR ERRADA");
      expect(response.body.answer).not.toContain("ESPUMANTE EXCLUIDO");
      expect(response.body.answer).toContain(`cor/tipo: VINHO ${color}`);
      expect(lastArgs()).toMatchObject({ tipo: `VINHO ${color}`, categoria: "VINHO", rank_by: "volume" });
      expect(state.commits[0].p_receipt.evidence.retail_scope_checks)
        .toEqual([expect.objectContaining({ pre_query_ok: true, post_query_ok: true, reasons: [] })]);
      expect(state.credits).toBe(19);
    },
  );
  it("changes white to red during a follow-up while retaining price and commercial filters", async () => {
    state.proposed = { group_by: "marca", marca: "ALFA", result_kind: "ranking" };
    state.rows = [
      row(1, "ALFA", 80, { TIPO: "BRANCO" }),
      row(2, "ALFA", 90, { TIPO: "TINTO" }),
      row(3, "ALFA", 200, { TIPO: "TINTO" }),
      row(4, "BETA", 80, { TIPO: "TINTO" }),
    ];
    await ask("Ranking das marcas de vinhos brancos nacionais até R$ 100");
    expect(lastArgs()).toMatchObject({ tipo: "VINHO BRANCO", marca: "ALFA", preco_max: 100 });
    const saved = structuredClone(state.filtros._lastMarketAiExecutionPlan);
    state.proposed = { group_by: "marca", tipo: "VINHO BRANCO", marca: "BETA" };
    await ask("E os tintos?");
    expect(lastArgs()).toMatchObject({ tipo: "VINHO TINTO", marca: "ALFA", preco_max: 100, nac_imp: "Nacional" });
    expect(saved.execution.tool_args[0].tipo).toBe("VINHO BRANCO");
    await ask("E por volume?");
    expect(lastArgs()).toMatchObject({ tipo: "VINHO TINTO", marca: "ALFA", preco_max: 100, rank_by: "volume" });
  });
  it("filters the latest monthly snapshot without mixing historical prices or red wines", async () => {
    state.proposed = { group_by: "marca", tipo: "VINHO" };
    state.monthlyRows = [
      monthlyRow(1, "MENSAL BRANCO", 50, { TIPO: "BRANCO" }),
      monthlyRow(2, "MENSAL TINTO", 60, { TIPO: "TINTO" }),
    ];
    state.rows = [row(3, "HISTORICO BRANCO", 999, { TIPO: "VINHO BRANCO" })];
    const response = await ask("Quais são as marcas de vinhos brancos na última base disponível?");
    expect(response.body.answer).toContain("Retail mensal · 09/2026");
    expect(response.body.answer).toContain("MENSAL BRANCO");
    expect(response.body.answer).not.toContain("MENSAL TINTO");
    expect(response.body.answer).not.toContain("HISTORICO BRANCO");
    expect(lastArgs()).toMatchObject({ tipo: "VINHO BRANCO", categoria: "VINHO" });
    expect(state.commits[0].p_receipt.evidence.retail_scope_checks[0]).toMatchObject({ pre_query_ok: true, post_query_ok: true });
  });
  it.each(["consolidated", "monthly"])("applies color to SKU listings in %s, with full description and EAN", async source => {
    state.proposedTool = "search_retail_products";
    state.proposed = { tipo: "VINHO TINTO", order_by: "volume_desc" };
    state.rows = [
      row(1, "ALFA", 60, { TIPO: "BRANCO SUAVE", "DESCRICAO COMPLETA": "VINHO BRANCO ALFA SUAVE 750ML" }),
      row(2, "BETA", 70, { TIPO: "TINTO", "DESCRICAO COMPLETA": "VINHO TINTO BETA 750ML" }),
    ];
    state.monthlyRows = [
      monthlyRow(1, "ALFA", 61, { TIPO: "BRANCO", "Nome SKU": "VINHO BRANCO ALFA MENSAL 750ML" }),
      monthlyRow(2, "BETA", 72, { TIPO: "TINTO" }),
    ];
    const response = await ask(`Quais os SKUs de vinhos brancos${source === "monthly" ? " da última base disponível" : ""}?`);
    expect(response.body.answer).toContain("VINHO BRANCO ALFA");
    expect(response.body.answer).toContain("EAN 7890000000001");
    expect(response.body.answer).not.toContain("BETA");
    expect(response.body.answer).toContain(source === "monthly" ? "Retail mensal · 09/2026" : "consolidado de 24 meses");
    expect(state.commits).toHaveLength(1);
  });
  it("refuses a pre-query mismatch before reading Retail or delivering data", async () => {
    state.proposed = { group_by: "marca" };
    vi.spyOn(retailScope, "validateRetailScopeConstraints").mockReturnValue(["retail_scope_mismatch:tipo"]);
    const response = await ask("Quais são os vinhos brancos mais vendidos?");
    expect(response.body.answer).toContain("FALHA NA CONSULTA");
    expect(state.queries.filter(query => query.table === "market_brasil_retail")).toHaveLength(0);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("withholds a result that fails the post-query check, without debiting", async () => {
    state.proposed = { group_by: "marca" };
    state.rows = [row(1, "DADO NAO DEVE SAIR", 50, { TIPO: "VINHO BRANCO" })];
    vi.spyOn(retailScope, "validateRetailScopeExecution")
      .mockReturnValueOnce([]).mockReturnValue(["retail_execution_mismatch:tipo"]);
    const response = await ask("Quais são os vinhos brancos mais vendidos?");
    expect(response.body.answer).toContain("FALHA NA CONSULTA");
    expect(response.body.answer).not.toContain("DADO NAO DEVE SAIR");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.filtros._marketAiValidationReceipts.at(-1).evidence.retail_scope_checks[0])
      .toMatchObject({ pre_query_ok: true, post_query_ok: false, reasons: ["retail_execution_mismatch:tipo"] });
  });
});

beforeEach(() => {
  process.env.MARKET_AI_RETAIL_ACTIVE_SOURCES = "ytd,monthly,consolidated";
  state.proposedCalls = null;
  state.monthlyRows = []; state.monthlyFail = false; state.ytdRows = null;
  state.filtros = {};
  state.credits = 20; state.phase = 0; state.sourceFail = false; state.commitFail = false;
  state.proposedTool = "get_retail_stats"; state.evidenceFail = false;
  state.evidenceMissing = false; state.repeatEvidencePage = false;
  state.failedSources = []; state.missingEvidenceSources = []; state.truncatedSources = [];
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

describe("Retail SKU continuation", () => {
  it("shows 15 monthly SKUs then the other 41 with the same source, period and filters", async () => {
    state.proposedTool = "search_retail_products";
    state.proposed = { marca: "AURORA", limit: 50, pais_origem: "BRASIL" };
    state.monthlyRows = Array.from({ length: 56 }, (_, i) => monthlyRow(i + 1, "AURORA", 80, {
      GARRAFAS: String(1000 - i), "Nome SKU": `SKU AURORA ${i + 1} 750ML`,
    }));
    state.rows = [row(90, "AURORA", 999)];
    const first = await ask("Quais são os SKUs de Aurora da última base disponível?");
    expect(first.body.answer.match(/\*\*\d+\. /g)).toHaveLength(15);
    expect(first.body.answer).toContain("Exibindo 15 de 56 registros validados");
    expect(first.body.suggestions).toContain(remainingQuestion);
    expect(extractSuggestions(first.body.answer)).toContain(remainingQuestion);
    const original = structuredClone(lastArgs());
    state.proposed = { marca: "OUTRA", order_by: "preco_desc" };
    const second = await ask(remainingQuestion);
    expect(second.status).toBe(200);
    expect(second.body.answer).toContain("Retail mensal · 09/2026");
    expect(second.body.answer.match(/\*\*\d+\. /g)).toHaveLength(41);
    expect(second.body.answer).toContain("16. AURORA — SKU AURORA 16 750ML");
    expect(second.body.answer).toContain("56. AURORA — SKU AURORA 56 750ML");
    expect(second.body.answer).not.toContain("**1. AURORA —");
    expect(second.body.answer).not.toContain("R$ 999");
    expect(second.body.suggestions).not.toContain(remainingQuestion);
    expect(state.phase).toBe(0);
    expect(lastArgs()).toMatchObject({ ...original, product_offset: 15, limit: 50 });
    expect(state.commits).toHaveLength(2);
    expect(state.credits).toBe(18);
  });
  it("continues large consolidated lists without repeating pages and stops at the end", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca: "ALFA" };
    state.rows = Array.from({ length: 70 }, (_, i) => row(i + 1, "ALFA", 80, {
      GARRAFAS: String(1000 - i), "DESCRICAO COMPLETA": `SKU ALFA ${i + 1} 750ML`,
    }));
    const first = await ask("Quais os SKUs da ALFA?");
    expect(first.body.suggestions).toContain(remainingQuestion);
    const second = await ask(remainingQuestion);
    expect(second.body.answer).toContain("Exibindo 16 a 65 de 70 registros validados");
    expect(second.body.suggestions).toContain(remainingQuestion);
    const third = await ask(remainingQuestion);
    expect(third.body.answer).toContain("66. ALFA — SKU ALFA 66 750ML");
    expect(third.body.answer.match(/\*\*\d+\. /g)).toHaveLength(5);
    expect(third.body.suggestions).not.toContain(remainingQuestion);
    expect(lastArgs()).toMatchObject({ product_offset: 65, order_by: "volume_desc", marca: "ALFA" });
  });
  it("does not invent a missing prior scope or debit for a failed continuation", async () => {
    const response = await ask(remainingQuestion);
    expect(response.body.answer).toContain("Não foi possível recuperar o recorte");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("keeps explicit limits and does not offer continuation for a short list", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca: "ALFA" };
    state.rows = [row(1, "ALFA", 80), row(2, "ALFA", 90)];
    const response = await ask("Quais os top 10 SKUs da ALFA?");
    expect(lastArgs().limit).toBe(10);
    expect(response.body.suggestions).not.toContain(remainingQuestion);
  });
  it("does not debit when the monthly continuation source fails", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca: "ALFA" };
    state.monthlyRows = Array.from({ length: 18 }, (_, i) => monthlyRow(i + 1, "ALFA", 80));
    await ask("Quais os SKUs da ALFA na última base disponível?");
    state.monthlyFail = true;
    const response = await ask(remainingQuestion);
    expect(response.body.suggestions).not.toContain(remainingQuestion);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);
  });
  it.each(["pt", "en", "es", "fr", "it"])("replays localized continuation and preserves the monthly period (%s)", language => {
    const answer = appendRetailRemainingOffer("Exibindo 15 de 56 registros validados; a lista não é completa.", language);
    const [question] = retailRemainingSuggestions(answer);
    expect(isRetailRemainingQuestion(question)).toBe(true);
    expect(extractSuggestions(answer)).toContain(question);
    expect(selectRetailTemporalSource(question, {
      execution: { retail_data_policy: { preferred: "monthly", period: { year: 2026, month: 9 } } },
    })).toMatchObject({ source: "monthly", year: 2026, month: 9 });
  });
});

const monthlyRow = (id: number, marca: string, price: number, extra: Record<string, any> = {}) => ({
  ANO: 2026, "MÊS": "SETEMBRO", "Código Barras SKU": String(7890000000000 + id),
  "Nome SKU": `VINHO TINTO ${marca} 750ML`, "Marca SKU": marca, EMPRESA: "PRODUTOR FIXTURE",
  ORIGEM: "BRASIL", "NACIONAL / IMPORTADO": "NACIONAL", CATEGORIA: "VINHO", TIPO: "TINTO",
  "FINO / MESA / SIDRA": "Vinho Fino", "TAM. EMBALAGEM (ML)": "750", "TAM. GARRAFA (L)": "0,75",
  GARRAFAS: "10", LITROS: "7,5", CX9L: "0,83", "PREÇO": String(price).replace(".", ","),
  FATURAMENTO: String(price*10), "SEG PRECO RETAIL": "J", ...extra,
});
describe("Retail monthly price comparison HTTP fixtures", () => {
  const question = "Compare os preços dos produtos da marca ALFA em setembro e outubro de 2026";
  const prepare = () => {
    state.proposedTool = "search_retail_products";
    state.proposed = {marca:"ALFA"};
    state.rows = [row(1,"ALFA",9999)];
    state.monthlyRows = [
      monthlyRow(1,"ALFA",100,{FORMATO_EMBALAGEM:"GARRAFA"}),
      monthlyRow(1,"ALFA",120,{"MÊS":"OUTUBRO",FORMATO_EMBALAGEM:"GARRAFA"}),
    ];
  };
  it("confirms both months without reading prices, then executes and debits exactly once", async () => {
    prepare();
    const receipt = await rawAsk(question);
    expect(receipt.body.pending_confirmation).toBe(true);
    expect(receipt.body.answer).toContain("09/2026 → 10/2026");
    expect(receipt.body.answer).not.toContain("consolidado histórico");
    expect(state.queries.filter(q => q.table==="market_ai_brasil_retail_mensal" && q.columns==="*")).toHaveLength(0);
    expect(state.commits).toHaveLength(0);
    const tokens = {turn_id:receipt.body.turn_id,plan_hash:receipt.body.plan_hash};
    const response = await rawAsk(receipt.body.suggestions[0],{},tokens);
    expect(response.body.answer).toContain("+20,00 R$ (+20,00%)");
    expect(response.body.answer).not.toContain("9.999");
    expect(state.commits).toHaveLength(1);
    const execution = state.commits[0].p_execution_plan.execution;
    expect(execution.analysis_type).toBe("monthly_price_comparison");
    expect(execution.retail_data_policy.comparison_periods).toEqual([{year:2026,month:9},{year:2026,month:10}]);
    expect(state.commits[0].p_receipt.evidence.retail_temporal_attempts).toHaveLength(2);
    expect(state.queries.filter(q=>q.table==="market_brasil_retail")).toHaveLength(0);
    const replay = await rawAsk(receipt.body.suggestions[0],{},tokens);
    expect(replay.body.answer).toBe(response.body.answer);
    expect(state.commits).toHaveLength(1);
  });
  it("delivers partial pairs and missing-product coverage in the same paid answer",async()=>{
    prepare();
    state.monthlyRows.push(monthlyRow(2,"ALFA",80,{FORMATO_EMBALAGEM:"GARRAFA"}));
    const response = await ask(question);
    expect(response.body.answer).toContain("1 pares comparáveis");
    expect(response.body.answer).toContain("7890000000002: sem observação em 10/2026");
    expect(state.commits).toHaveLength(1);
  });
  it("shows price bounds in the receipt and treats leaving the band as coverage", async () => {
    prepare();
    state.proposed={marca:"ALFA",preco_max:110};
    const receipt=await rawAsk(`${question}, até R$110`);
    expect(receipt.body.answer).toContain("preço ≤ R$ 110,00");
    expect(receipt.body.answer).toContain("nos dois meses");
    const response=await rawAsk(receipt.body.suggestions[0],{},
      {turn_id:receipt.body.turn_id,plan_hash:receipt.body.plan_hash});
    expect(response.body.answer).toContain("fora do recorte em um dos meses");
    expect(response.body.answer).not.toContain("variação de preço:");
    expect(state.commits).toHaveLength(1);
  });
  it("does not silently replace an explicit sales comparison with prices", async () => {
    prepare();
    const response = await ask("Compare as vendas em setembro e outubro de 2026");
    expect(response.body.answer).toContain("não evolução de vendas");
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q=>q.columns==="*" && q.table==="market_ai_brasil_retail_mensal")).toHaveLength(0);
  });
  it("charges delivered coverage even when no pair is commercially compatible",async()=>{
    prepare();
    state.monthlyRows[1]["TAM. EMBALAGEM (ML)"]="1500";
    const response = await ask(question);
    expect(response.body.answer).toContain("0 pares comparáveis");
    expect(response.body.answer).toContain("embalagem");
    expect(response.body.answer).not.toContain("R$ 120,00");
    expect(state.commits).toHaveLength(1);
  });
  it("keeps absent months and technical failures free, without a historical fallback",async()=>{
    prepare();
    state.monthlyRows.pop();
    const absent = await ask(question);
    expect(absent.body.answer).toContain("séries mensais próprias");
    expect(state.commits).toHaveLength(0);
    state.monthlyFail=true;
    const failed = await ask(question);
    expect(failed.body.answer).toContain("FALHA NA CONSULTA");
    expect(state.commits).toHaveLength(0);
    expect(state.queries.filter(q=>q.table==="market_brasil_retail")).toHaveLength(0);
  });
  it("does not pair a reused barcode even if the conflicting sibling is outside the brand filter",async()=>{
    prepare();
    state.monthlyRows.push(monthlyRow(1,"BETA",90,{FORMATO_EMBALAGEM:"GARRAFA"}));
    const response=await ask(question);
    expect(response.body.answer).toContain("múltiplas observações");
    expect(response.body.answer).not.toContain("R$ 120,00");
    expect(state.commits).toHaveLength(1);
  });
});
describe("Explicit partial consolidated product coverage",()=>{
  const sparkling=(id:number,brand:string,extra:Record<string,any>={})=>row(id,brand,80,{
    CATEGORIA:"ESPUMANTE",TIPO:"ESPUMANTE",
    "DESCRICAO COMPLETA":`ESPUMANTE ${brand} BRUT 750ML`,...extra,
  });
  it("ranks validated sparkling products once, excludes GTIN-14 and whole conflicting identities, and records coverage",async()=>{
    state.proposedTool="search_retail_products";state.proposed={order_by:"volume_desc",limit:20};
    state.rows=[
      sparkling(1,"ALFA",{GARRAFAS:"100"}),
      sparkling(2,"CAIXA",{GARRAFAS:"99999","CODIGO BARRA":"17890000000001","PRECO RETAIL":"900"}),
      sparkling(3,"BETA",{FONTE:"VAREJO",GARRAFAS:"200"}),
      sparkling(4,"PACK",{FONTE:"VAREJO","CODIGO BARRA":"17890000000002","TAM. EMBALAGEM":"4500"}),
      sparkling(5,"CONFLITO"),
      sparkling(6,"OUTRO",{ "CODIGO BARRA":7890000000005 }),
    ];
    const original=structuredClone(state.rows);
    const response=await ask("Quais são os espumantes mais vendidos por volume?");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Resultado parcial");
    expect(response.body.answer).toContain("código de 14 dígitos excluído");
    expect(response.body.answer).toContain("identidade com cadastro ou descrição conflitante");
    expect(response.body.answer).toContain("4 registros candidatos avaliados");
    expect(response.body.answer).toContain("2 registros candidatos avaliados");
    expect(response.body.answer).toContain("SKU confirmado apto ao ranking");
    expect(response.body.answer).toContain("ESPUMANTE ALFA");
    expect(response.body.answer).toContain("ESPUMANTE BETA");
    expect(response.body.answer).not.toMatch(/ESPUMANTE (?:CAIXA|PACK|CONFLITO|OUTRO)|1789000000000[12]|Nenhum crédito|SCANTECH|VAREJO/);
    expect(response.body.answer.indexOf("ESPUMANTE BETA")).toBeLessThan(response.body.answer.indexOf("ESPUMANTE ALFA"));
    expect(state.commits).toHaveLength(1);expect(state.credits).toBe(19);
    expect(state.commits[0].p_receipt.evidence.retail_source_attempts).toMatchObject([
      {status:"data",result_count:1,excluded_identity_eans:["7890000000005"],
        barcode_coverage:{candidate_rows:4,excluded_gtin14_rows:1}},
      {status:"data",result_count:1,barcode_coverage:{candidate_rows:2,excluded_gtin14_rows:1}},
    ]);
    const replay=await request.post("/market-ai/chat").send({
      session_id:state.sessionId,question:"Quais são os espumantes mais vendidos por volume?",lang:"pt",
      turn_id:response.body.turn_id,plan_hash:response.body.plan_hash,
      filtros:{pais:"Brasil",direcao:"retail",produtos:["VINHOS"]},
    });
    expect(replay.status).toBe(200);expect(replay.body.replayed).toBe(true);
    expect(replay.body.answer).toBe(response.body.answer);
    expect(state.commits).toHaveLength(1);expect(state.credits).toBe(19);
    expect(state.rows).toEqual(original);
  });
  it("does not promote or truncate a GTIN-14 into the valid same-tail bottle EAN",async()=>{
    state.proposedTool="search_retail_products";state.proposed={order_by:"volume_desc"};
    state.rows=[sparkling(1,"GARRAFA",{"CODIGO BARRA":"7890000000001"}),
      sparkling(2,"CAIXA",{"CODIGO BARRA":"17890000000001",GARRAFAS:"99999","PRECO RETAIL":"900"})];
    const response=await ask("Quais são os espumantes mais vendidos?");
    expect(response.body.answer).toContain("EAN 7890000000001");
    expect(response.body.answer).toContain("R$ 80,00");
    expect(response.body.answer).not.toMatch(/EAN 17890000000001|R\$ 900,00|ESPUMANTE CAIXA/);
    expect(state.commits).toHaveLength(1);
  });
  it("remains free if all candidates are excluded and explains the missing coverage",async()=>{
    state.proposedTool="search_retail_products";state.proposed={order_by:"volume_desc"};
    state.rows=[sparkling(1,"CAIXA",{"CODIGO BARRA":"17890000000001"})];
    const response=await ask("Quais são os espumantes mais vendidos?");
    expect(response.body.answer).toContain("código de 14 dígitos excluído");
    expect(response.body.answer).not.toContain("R$ 80,00");
    expect(state.commits).toHaveLength(0);expect(state.credits).toBe(20);
  });
  it("keeps a source scan failure distinct from authorised quality exclusions",async()=>{
    state.proposedTool="search_retail_products";state.proposed={order_by:"volume_desc"};
    state.rows=[sparkling(1,"ALFA"),sparkling(2,"BETA",{FONTE:"VAREJO"})];
    state.failedSources=["VAREJO"];
    const response=await ask("Quais são os espumantes mais vendidos?");
    expect(response.body.answer).toContain("falha técnica");
    expect(response.body.answer).toContain("ESPUMANTE ALFA");
    expect(response.body.answer).not.toContain("ESPUMANTE BETA");
    expect(state.commits).toHaveLength(1);
  });
});

const askMonthly = (question: string) => ask(`${question} Na fonte mensal.`);
describe("Retail consolidated default and optional latest monthly prices", () => {
  it("offers a persisted latest-price chip without querying or charging for it automatically",async()=>{
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80)];state.rows=[row(1,"ALFA",120)];
    const response=await ask("Quais os SKUs da ALFA?");
    expect(response.body.answer).toContain("Fonte: consolidado de 24 meses");
    expect(response.body.answer).toContain("R$ 120,00");
    expect(response.body.answer).not.toContain("R$ 80,00");
    expect(response.body.answer).toContain("será consumido outro crédito");
    expect(response.body.suggestions).toHaveLength(1);
    expect(isRetailLatestQuestion(response.body.suggestions[0])).toBe(true);
    expect(extractSuggestions(state.commits[0].p_assistant_content)).toEqual(response.body.suggestions);
    expect(state.queries.filter(q=>q.table==="market_ai_brasil_retail_mensal")).toHaveLength(0);
    expect(state.commits).toHaveLength(1);expect(state.credits).toBe(19);
  });
  it("clicking the suggestion replays the owned scope and SKU ordering, with just one new debit",async()=>{
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80),monthlyRow(2,"ALFA",90,{GARRAFAS:"200"})];
    state.rows=[row(1,"ALFA",120),row(2,"ALFA",140,{GARRAFAS:"200"}),row(3,"BETA",999)];
    const first=await ask("Quais os SKUs da ALFA a partir de R$50, apenas 750ml?");
    const originalCall=structuredClone(state.commits[0].p_execution_plan.execution.tool_args[0]);
    const monthlyQueries=state.queries.filter(q=>q.table==="market_ai_brasil_retail_mensal").length;
    // A model proposal must not change the scope or turn this SKU list into a brand ranking.
    state.proposedTool="get_retail_stats";state.proposed={group_by:"categoria",marca:"BETA"};
    const second=await ask(first.body.suggestions[0]);
    expect(second.status).toBe(200);
    expect(second.body.answer).toContain("Retail mensal · 09/2026");
    expect(second.body.answer).toContain("Última atualização disponível");
    expect(second.body.answer).toContain("R$ 80,00");
    expect(second.body.answer).toContain("R$ 90,00");
    expect(second.body.answer).not.toMatch(/R\$ (?:120|140|999),00/);
    expect(second.body.answer.indexOf("R$ 90,00")).toBeLessThan(second.body.answer.indexOf("R$ 80,00"));
    expect(second.body.suggestions).toEqual([]);
    expect(state.phase).toBe(0);
    expect(state.commits).toHaveLength(2);expect(state.credits).toBe(18);
    expect(state.commits[1].p_execution_plan.execution.tool_args[0]).toEqual(originalCall);
    expect(state.commits[1].p_execution_plan.execution.retail_data_policy.preferred).toBe("monthly");
    expect(state.commits[1].p_execution_plan.plan_hash).not.toBe(state.commits[0].p_execution_plan.plan_hash);
    expect(state.queries.filter(q=>q.table==="market_ai_brasil_retail_mensal").length).toBeGreaterThan(monthlyQueries);
    const replay=await request.post("/market-ai/chat").send({
      session_id:state.sessionId,question:first.body.suggestions[0],lang:"pt",
      turn_id:second.body.turn_id,plan_hash:second.body.plan_hash,
      filtros:{pais:"Brasil",direcao:"retail",produtos:["VINHOS"]},
    });
    expect(replay.status).toBe(200);expect(replay.body.replayed).toBe(true);
    expect(replay.body.answer).toBe(second.body.answer);
    expect(state.commits).toHaveLength(2);expect(state.credits).toBe(18);
  });
  it.each(["empty","failure"])("does not charge the latest-price click when the monthly source is %s or repeat historical data",async outcome=>{
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80)];state.rows=[row(1,"ALFA",120)];
    const first=await ask("Quais os SKUs da ALFA?");
    if(outcome==="empty")state.monthlyRows=[];else state.monthlyFail=true;
    const second=await ask(first.body.suggestions[0]);
    expect(second.status).toBe(200);
    expect(state.commits).toHaveLength(1);expect(state.credits).toBe(19);
    expect(second.body.suggestions.some((s:string)=>isRetailLatestQuestion(s))).toBe(false);
    expect(second.body.answer).not.toContain("R$ 120,00");
  });
  it("does not guess a historical scope from a chip without an owned previous Retail plan",async()=>{
    const response=await ask("Consultar este mesmo recorte no consolidado dos últimos 24 meses.");
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("Informe novamente");
    expect(response.body.suggestions).toEqual([]);
    expect(state.commits).toHaveLength(0);expect(state.phase).toBe(0);
  });
  it("selects the latest chronological month and binds it to the paid plan/receipt", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca: "ALFA" };
    state.rows = [row(1,"ALFA",999)];
    state.monthlyRows = [
      monthlyRow(1,"ALFA",80), monthlyRow(1,"ALFA",90,{"MÊS":"OUTUBRO"}),
      monthlyRow(1,"ALFA",70,{ANO:2025,"MÊS":"DEZEMBRO"}),
    ];
    const original = structuredClone(state.monthlyRows);
    const response = await askMonthly("Quais os SKUs da ALFA?");
    expect(response.body.answer).toContain("R$ 90,00");
    expect(response.body.answer).toContain("Retail mensal · 10/2026");
    expect(response.body.answer).not.toMatch(/R\$ (?:999|80|70),00/);
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_execution_plan.execution.retail_data_policy).toMatchObject({
      preferred:"monthly",period:{year:2026,month:10},merge_periods:false,
    });
    expect(state.commits[0].p_receipt.evidence.retail_temporal_attempts).toMatchObject([
      {source:"market_ai_brasil_retail_mensal",year:2026,month:10,status:"completed"},
    ]);
    expect(state.monthlyRows).toEqual(original);
    expect(state.queries.filter(q=>q.table==="market_brasil_retail")).toHaveLength(0);
  });
  it("falls back only for a missing monthly product and labels historical prices", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca:"ALFA" };
    state.monthlyRows = [monthlyRow(2,"BETA",55)];
    state.rows = [row(1,"ALFA",120)];
    const response=await askMonthly("Quais os SKUs da ALFA?");
    expect(response.body.answer).toContain("R$ 120,00");
    expect(response.body.answer).toContain("Fonte alternativa: consolidado de 24 meses");
    expect(response.body.answer).toContain("não preços atuais");
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_receipt.evidence.retail_temporal_attempts).toMatchObject([
      {source:"market_ai_brasil_retail_mensal",status:"empty"},
      {source:"market_brasil_retail",status:"completed"},
    ]);
  });
  it("does not substitute a failed monthly source with historical data or charge", async () => {
    state.monthlyFail=true; state.rows=[row(1,"ALFA",120)];
    const response=await askMonthly("Quais os SKUs da ALFA?");
    expect(response.body.answer).toContain("indisponível");
    expect(response.body.answer).not.toContain("R$ 120");
    expect(state.commits).toHaveLength(0);expect(state.credits).toBe(20);
    expect(state.queries.filter(q=>q.table==="market_brasil_retail")).toHaveLength(0);
  });
  it("does not hide duplicated monthly identities with a consolidated fallback", async () => {
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80),monthlyRow(1,"OUTRA MARCA",90)];
    state.rows=[row(1,"ALFA",120)];
    const response=await askMonthly("Quais os SKUs da ALFA?");
    expect(response.body.answer).toContain("Não foi possível validar");
    expect(response.body.answer).not.toContain("R$ 120");
    expect(state.commits).toHaveLength(0);
  });
  it("uses only the consolidated source when explicitly requested", async () => {
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80)];state.rows=[row(1,"ALFA",120)];
    const response=await ask("Quais os SKUs da ALFA na base consolidada de 24 meses?");
    expect(response.body.answer).toContain("R$ 120,00");
    expect(response.body.answer).not.toContain("R$ 80,00");
    expect(response.body.answer).toContain("referência histórica");
    expect(state.queries.filter(q=>q.table==="market_ai_brasil_retail_mensal")).toHaveLength(0);
  });
  it("complements only missing compatible metadata, never the historical price or quantity", async () => {
    state.proposedTool="search_retail_products";state.proposed={};
    state.monthlyRows=[monthlyRow(1,"ALFA",80,{"Marca SKU":"OUTROS"})];
    state.rows=[row(1,"ALFA",120,{GARRAFAS:"99999"})];
    const response=await askMonthly("Quais os SKUs disponíveis?");
    expect(response.body.answer).toContain("ALFA — VINHO TINTO ALFA");
    expect(response.body.answer).toContain("R$ 80,00");
    expect(response.body.answer).not.toContain("R$ 120,00");
    expect(response.body.answer).toContain("Fonte: Retail mensal");
    expect(response.body.answer).not.toContain("Preços e métricas pertencem somente a este mês");
    expect(response.body.answer).not.toContain("Dados cadastrais complementados");
    expect(response.body.answer).not.toContain("preços e quantidades não foram copiados");
    expect(state.commits[0].p_receipt.evidence.retail_source_attempts).toMatchObject([
      {source:"MENSAL",status:"data",result_count:1},
    ]);
  });
  it("keeps current-month data without enrichment when historical identity conflicts", async () => {
    state.proposedTool="search_retail_products";state.proposed={};
    state.monthlyRows=[monthlyRow(1,"ALFA",80,{"Marca SKU":"OUTROS"})];
    state.rows=[row(1,"ALFA",120),row(2,"BETA",140,{"CODIGO BARRA":7890000000001})];
    const response=await askMonthly("Quais os SKUs disponíveis?");
    expect(response.body.answer).toContain("R$ 80,00");
    expect(response.body.answer).not.toContain("Dados cadastrais complementados");
    expect(response.body.answer).not.toMatch(/R\$ (?:120|140),00/);
  });
  it("keeps monthly aggregate denominators separate from consolidated volumes", async () => {
    state.proposedTool="get_retail_stats";state.proposed={group_by:"marca",result_kind:"ranking",rank_by:"volume"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80),monthlyRow(2,"BETA",80)];
    state.rows=[row(3,"ANTIGA",999,{GARRAFAS:"99999999"})];
    const response=await askMonthly("Principais marcas por volume");
    expect(response.body.answer).toContain("50.0% vol");
    expect(response.body.answer).not.toContain("ANTIGA");
    expect(response.body.answer).toContain("09/2026");
  });
  it("maps source casing and wine colours to existing deterministic scope filters", async()=>{
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA",tipo:"VINHO TINTO"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80),monthlyRow(2,"ALFA",90,{TIPO:"BRANCO"}),
      monthlyRow(3,"ALFA",100,{"NACIONAL / IMPORTADO":"IMPORTADO",ORIGEM:"CHILE"})];
    const response=await askMonthly("Quais os SKUs de vinhos tintos nacionais da ALFA?");
    expect(response.body.answer).toContain("R$ 80,00");
    expect(response.body.answer).not.toMatch(/R\$ (?:90|100),00/);
    expect(response.body.answer).toContain("09/2026");
    expect(state.commits).toHaveLength(1);
  });
  it("keeps an explicit monthly period through follow-ups when a new month arrives", async () => {
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA"};
    state.monthlyRows=[monthlyRow(1,"ALFA",80)];
    await ask("Quais os SKUs da ALFA em setembro de 2026?");
    state.monthlyRows.push(monthlyRow(1,"ALFA",90,{"MÊS":"OUTUBRO"}));
    const response=await ask("E por volume?");
    expect(response.body.answer).toContain("09/2026");
    expect(response.body.answer).toContain("R$ 80,00");
    expect(response.body.answer).not.toContain("R$ 90,00");
    expect(state.commits.at(-1)!.p_execution_plan.execution.retail_data_policy.period).toEqual({year:2026,month:9});
  });
  it("does not fabricate temporal comparisons using the 24-month consolidated base", async () => {
    state.monthlyRows=[monthlyRow(1,"ALFA",80)];state.rows=[row(1,"ALFA",120)];
    const response=await ask("Compare setembro e outubro de 2026, mês a mês");
    expect(response.body.answer).toContain("séries mensais próprias");
    expect(state.commits).toHaveLength(0);expect(state.credits).toBe(20);
  });
  it.each(["12345678901231","12345678901"])("preserves source code %s without truncating or padding it",async code=>{
    state.proposedTool="search_retail_products";state.proposed={marca:"ALFA",codigo_barra:code};
    state.monthlyRows=[monthlyRow(1,"ALFA",80,{"Código Barras SKU":code})];
    const response=await askMonthly("Quais os SKUs da ALFA?");
    expect(response.body.answer).toContain(code);
    expect(state.commits).toHaveLength(1);
    if(code.length===11)expect(response.body.answer).toContain("Código da fonte");
  });
});

describe("Retail YTD-only source rollout", () => {
  it("keeps YTD active, hides alternatives, and rejects direct requests without charging", async () => {
    process.env.MARKET_AI_RETAIL_ACTIVE_SOURCES = "ytd";
    state.proposedTool = "search_retail_products";
    state.proposed = { marca: "ALFA" };
    state.rows = [row(1, "ALFA", 120)];
    state.monthlyRows = [monthlyRow(1, "ALFA", 80)];

    const ytd = await ask("Quais os SKUs da ALFA?", {}, "default");
    expect(ytd.body.answer).toContain("Fonte: Retail YTD · JAN-NOV/2026");
    expect(ytd.body.suggestions).toEqual([]);
    expect(ytd.body.answer).not.toContain("Explore também");
    expect(state.commits[0].p_execution_plan.execution.retail_data_policy.preferred).toBe("ytd");
    expect(state.queries.some(query => query.table === "market_ai_brasil_retail_ytd")).toBe(true);
    expect(state.queries.some(query => query.table === "market_ai_brasil_retail_mensal"
      || query.table === "market_brasil_retail")).toBe(false);

    const monthly = await rawAsk("Quais os SKUs da ALFA na última base mensal?", {}, {}, "default");
    expect(monthly.body.answer).toContain("somente a base Retail YTD");
    expect(monthly.body.suggestions).toEqual([]);

    const consolidated = await rawAsk("Quais os SKUs da ALFA no consolidado de 24 meses?", {}, {}, "default");
    expect(consolidated.body.answer).toContain("somente a base Retail YTD");
    expect(consolidated.body.suggestions).toEqual([]);
    expect(state.queries.some(query => query.table === "market_ai_brasil_retail_mensal"
      || query.table === "market_brasil_retail")).toBe(false);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);

    const legacyAnswer = "Resultado\n💡 Explore também:\n- Consultar este mesmo recorte na última base mensal de preços disponível.\n- Consultar este mesmo recorte no consolidado dos últimos 24 meses.";
    expect(extractSuggestions(legacyAnswer, "market_brasil_retail")).toEqual([]);
  });
});

describe("Retail SKU inventory contract", () => {
  const inventory = () => [
    row(1, "GARZON", 500, { GARRAFAS: "2", "FATURAMENTO TOTAL": "9000",
      "DESCRICAO COMPLETA": "VINHO GARZON SINGLE VINEYARD TANNAT DESCRICAO COMPLETA 750ML" }),
    row(2, "GARZON", 70, { GARRAFAS: "300", "FATURAMENTO TOTAL": "1000",
      "DESCRICAO COMPLETA": "VINHO GARZON ESTATE TANNAT DE CORTE DESCRICAO COMPLETA 750ML" }),
    row(3, "GARZON", 200, { FONTE: "VAREJO", GARRAFAS: "30", "FATURAMENTO TOTAL": "4000",
      "DESCRICAO COMPLETA": "VINHO GARZON RESERVA MERLOT DESCRICAO COMPLETA 750ML" }),
  ];
  it.each(["Quais todos os skus de GARZON?", "Qual SKU da GARZON?", "Quais os SKUs da GARZON?"])(
    "overrides an inferred brand aggregate and revenue sorting for %s", async question => {
      state.rows = inventory();
      const before = structuredClone(state.rows);
      state.proposedTool = "get_retail_stats";
      state.proposed = { group_by: "marca", marca: "GARZON", order_by: "value_desc" };
      const response = await ask(question);
      expect(response.status).toBe(200);
      const answer = response.body.answer;
      const expectedOrder = [state.rows[1], state.rows[2], state.rows[0]];
      for (const record of expectedOrder) {
        expect(answer).toContain(record["DESCRICAO COMPLETA"]);
        expect(answer).toContain(`EAN ${record["CODIGO BARRA"]}`);
      }
      expect(answer.indexOf(expectedOrder[0]["DESCRICAO COMPLETA"])).toBeLessThan(answer.indexOf(expectedOrder[1]["DESCRICAO COMPLETA"]));
      expect(answer.indexOf(expectedOrder[1]["DESCRICAO COMPLETA"])).toBeLessThan(answer.indexOf(expectedOrder[2]["DESCRICAO COMPLETA"]));
      expect(answer).toContain("ordenados por volume");
      expect(answer).not.toContain("maior faturamento");
      expect(lastArgs()).toMatchObject({ tool: "search_retail_products", marca: "GARZON", order_by: "volume_desc" });
      expect(lastArgs()).not.toHaveProperty("group_by");
      expect(state.commits).toHaveLength(1);
      expect(state.rows).toEqual(before);
    });
  it.each([
    ["Quais os SKUs da GARZON por faturamento?", "value_desc", 0],
    ["Quais os SKUs mais caros da GARZON?", "preco_desc", 0],
    ["Quais os SKUs mais baratos da GARZON?", "preco_asc", 1],
  ])("honors an explicit metric instead of the SKU default: %s", async (question, order, first) => {
    state.rows = inventory(); state.proposedTool = "search_retail_products";
    state.proposed = { marca: "GARZON", order_by: "volume_desc" };
    const response = await ask(question);
    expect(lastArgs().order_by).toBe(order);
    expect(response.body.answer).toContain(`1. GARZON — ${state.rows[first]["DESCRICAO COMPLETA"]}`);
  });
  it("switches a prior revenue context to SKU volume without losing filters or rewriting the prior plan", async () => {
    state.rows = inventory();
    state.proposedTool = "search_retail_products";
    state.proposed = { marca: "GARZON", preco_min: 50, preco_max: 600, categoria: "VINHO", tam_garrafa: 750 };
    await ask("Quais produtos da GARZON?");
    const previous = JSON.stringify(state.commits[0].p_execution_plan);
    expect(lastArgs().order_by).toBe("value_desc");
    state.proposedTool = "get_retail_stats";
    state.proposed = { group_by: "marca", order_by: "value_desc" };
    const response = await ask("E os SKUs?");
    expect(lastArgs()).toMatchObject({ tool: "search_retail_products", order_by: "volume_desc",
      marca: "GARZON", preco_min: 50, preco_max: 600, categoria: "VINHO", tam_garrafa: 750 });
    expect(response.body.answer).toContain("ordenados por volume");
    expect(JSON.stringify(state.commits[0].p_execution_plan)).toBe(previous);
  });
  it("lists validated products from both sources when three other EANs lack descriptions", async () => {
    state.proposedTool = "search_retail_products";
    state.proposed = { marca: "GARZON" };
    state.rows = inventory();
    for (let index = 0; index < 3; index++) state.rows.push(row(10 + index, "GARZON", 100,
      { "DESCRICAO COMPLETA": null }));
    const before = structuredClone(state.rows);
    const response = await ask("Quais todos os SKUs da GARZON?");
    expect(response.body.answer).toMatch(/^\*\*Resultado parcial/);
    expect(response.body.answer).toContain("Conjunto A: 3 SKUs sem descrição completa não foram incluídos");
    expect(response.body.answer).toContain(state.rows[2]["DESCRICAO COMPLETA"]);
    expect(response.body.answer).toContain(`EAN ${state.rows[2]["CODIGO BARRA"]}`);
    expect(response.body.answer).toContain(state.rows[0]["DESCRICAO COMPLETA"]);
    expect(response.body.answer).toContain(state.rows[1]["DESCRICAO COMPLETA"]);
    expect(response.body.answer).not.toContain("identificação inconclusiva");
    expect(state.commits[0].p_receipt.evidence.retail_source_attempts[0]).toMatchObject({
      status: "data", result_count: 2,
      excluded_description_eans: ["7890000000010", "7890000000011", "7890000000012"],
    });
    expect(state.rows).toEqual(before);
    // Data delivered still follows the existing billing policy; these are fixture credits only.
    expect(state.commits).toHaveLength(1); expect(state.credits).toBe(19);
  });
  it("reproduces 23 source-A records with 3 nameless identities and one separately preserved source-B record", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca: "GARZON" };
    state.rows = Array.from({ length: 23 }, (_, index) => row(index + 1, "GARZON", 100, {
      GARRAFAS: String(index + 10), "DESCRICAO COMPLETA": index < 3 ? null : `GARZON ROTULO COMPLETO ${index + 1} 750ML`,
    }));
    state.rows.push(row(24, "GARZON", 120, { FONTE: "VAREJO", "CODIGO BARRA": 7890000000023,
      GARRAFAS: "999", "DESCRICAO COMPLETA": "GARZON ESTATE TANNAT B 750ML" }));
    const before = structuredClone(state.rows);
    const response = await ask("Principais skus de garzon na base consolidada dos últimos 24 meses?");
    // SKU lists start with the top 15; the remaining records are a separate follow-up.
    expect(response.body.answer).toContain("Exibindo 15 de 21 registros validados");
    const all = await ask("Quais todos os SKUs da GARZON na base consolidada dos últimos 24 meses?");
    expect(all.body.answer.match(/\*\*\d+\. /g)).toHaveLength(15);
    expect(all.body.answer).toContain("1. GARZON — GARZON ESTATE TANNAT B 750ML");
    expect(all.body.answer.match(/EAN 7890000000023/g)).toHaveLength(2);
    expect(all.body.answer).toContain("3 SKUs sem descrição completa");
    for (const record of state.rows.slice(0, 3)) expect(all.body.answer).not.toContain(`EAN ${record["CODIGO BARRA"]}`);
    expect(state.commits.at(-1)!.p_receipt.evidence.retail_source_attempts).toMatchObject([
      { status: "data", result_count: 20, excluded_description_eans: [
        "7890000000001", "7890000000002", "7890000000003",
      ] },
      { status: "data", result_count: 1 },
    ]);
    expect(state.rows).toEqual(before); expect(state.commits).toHaveLength(2);
  });
  it("still returns validated source-A products when source B has no matches", async () => {
    state.proposedTool = "search_retail_products"; state.proposed = { marca: "GARZON" };
    state.rows = [row(1, "GARZON", 100), row(2, "GARZON", 100, { "DESCRICAO COMPLETA": null })];
    const response = await ask("Quais todos os SKUs da GARZON?");
    expect(response.body.answer).toContain("VINHO TINTO GARZON 750ML");
    expect(response.body.answer).toContain("1 SKU sem descrição completa não foi incluído");
    expect(response.body.answer).not.toContain("Nenhum crédito");
    expect(state.commits).toHaveLength(1);
  });
  it("makes the initial 15-result cap explicit instead of calling it a complete inventory", async () => {
    state.rows = Array.from({ length: 51 }, (_, index) => row(index + 1, "GARZON", 100,
      { GARRAFAS: String(index + 1), "DESCRICAO COMPLETA": `GARZON SKU COMPLETO ${index + 1} 750ML` }));
    state.proposedTool = "search_retail_products";
    state.proposed = { marca: "GARZON", order_by: "value_desc", limit: 20 };
    const response = await ask("Quais todos os SKUs da GARZON?");
    expect(lastArgs()).toMatchObject({ order_by: "volume_desc", limit: 15 });
    expect(response.body.answer).toContain("Exibindo 15 de 51 registros validados; a lista não é completa.");
    expect(response.body.answer).toContain("1. GARZON — GARZON SKU COMPLETO 51 750ML");
    expect(response.body.answer).not.toContain("GARZON SKU COMPLETO 1 750ML");
  });
});

describe("Retail real HTTP route with isolated database/provider fixtures", () => {
  const productQuestion = "Quais os rótulos de vinhos nacionais mais vendidos?";
  it.each([null, "", "   ", "-"])("refuses a wholly nameless result (%s) without data, charge or historical rewrite", async description => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: "value_desc" };
    state.rows = [row(1, "ALFA", 100, { "DESCRICAO COMPLETA": description })];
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
    expect(state.queries.filter(query => query.table === "market_brasil_retail"
      && Array.isArray(query.eq["CODIGO BARRA"])).length).toBeLessThanOrEqual(50);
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
    expect(next.body.answer).not.toMatch(/Denominadores:|Registros sem preço\/volume válido|entidades genéricas não entram na base/);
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

  const bothSources = () => [
    row(1, "ALFA", 100, { GARRAFAS: "10", "FATURAMENTO TOTAL": "1000" }),
    row(2, "BETA", 600, { FONTE: "VAREJO", "CODIGO BARRA": 7890000000001,
      "DESCRICAO COMPLETA": "PACK BETA 6X750ML", TIPO: "PACK 06 UNIDADES",
      "TAM. EMBALAGEM": "4500", FABRICANTE: "DISTRIBUIDOR", "PAIS DE ORIGEM": "CHILE",
      GARRAFAS: "5", "FATURAMENTO TOTAL": "3000" }),
  ];
  const useProducts = (args: Record<string, any> = {}) => {
    state.proposedTool = "search_retail_products";
    state.proposed = { order_by: "value_desc", ...args };
  };
  const sourceEvidence = () => state.commits.at(-1)!.p_receipt.evidence.retail_source_attempts;

  it.each(["value", "volume"])("sorts both sources in one %s ranking, never merges same-EAN products or leaks suppliers", async metric => {
    useProducts();
    state.rows = bothSources();
    const original = structuredClone(state.rows);
    const response = await ask(`Quais os produtos por ${metric === "value" ? "faturamento" : "volume vendido"}?`);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("VINHO TINTO ALFA 750ML");
    expect(response.body.answer).toContain("PACK BETA 6X750ML");
    expect(response.body.answer.match(/EAN 7890000000001/g)).toHaveLength(2);
    expect(response.body.answer).toMatch(/100,00[\s\S]*750 ml|750 ml[\s\S]*100,00/);
    expect(response.body.answer).toContain("600,00 · embalagem: 4500 ml");
    expect(response.body.answer).not.toMatch(/SCANTECH|VAREJO|FONTE|3000|1000|C9L|Nenhum crédito/);
    const first = metric === "value" ? "PACK BETA" : "VINHO TINTO ALFA";
    const second = metric === "value" ? "VINHO TINTO ALFA" : "PACK BETA";
    expect(response.body.answer.indexOf(first)).toBeLessThan(response.body.answer.indexOf(second));
    expect(response.body.answer.match(/\*\*1\. /g)).toHaveLength(1);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);
    expect(sourceEvidence()).toMatchObject([{ source: "SCANTECH", status: "data", result_count: 1 },
      { source: "VAREJO", status: "data", result_count: 1 }]);
    expect(state.commits[0].p_execution_plan.execution.product_source_policy)
      .toMatchObject({ presentation: "single_ranking_separate_records", limit: "global", merge_sources: false });
    expect(state.rows).toEqual(original);
  });
  it("applies Top N once after cross-source sorting, not one limit per source", async () => {
    useProducts({ limit: 50 });
    state.rows = bothSources();
    const response = await ask("Top 1 produtos por faturamento");
    expect(response.body.answer).toContain("PACK BETA");
    expect(response.body.answer).not.toContain("VINHO TINTO ALFA");
    expect(response.body.answer.match(/\*\*\d+\. /g)).toHaveLength(1);
    expect(lastArgs().limit).toBe(1);
    expect(state.commits).toHaveLength(1);
  });
  it("finds the exact EAN in both sources without comparing their identity or price", async () => {
    useProducts({ codigo_barra: "7890000000001" });
    state.rows = bothSources();
    state.rows.push(row(3, "OUTRO", 9000));
    const response = await ask("Detalhe o EAN 7890000000001");
    expect(response.body.answer).toContain("PACK BETA");
    expect(response.body.answer).toContain("VINHO TINTO ALFA");
    expect(response.body.answer).not.toContain("OUTRO");
    expect(state.queries.filter(query => query.table === "market_brasil_retail")
      .every(query => ["SCANTECH", "VAREJO"].includes(String(query.eq.FONTE)))).toBe(true);
    expect(state.commits).toHaveLength(1);
  });
  it.each(["SCANTECH", "VAREJO"])("uses the other source when %s fails and bills only once", async unavailable => {
    useProducts();
    state.rows = bothSources();
    state.failedSources = [unavailable];
    const response = await ask("Quais os produtos por faturamento?");
    const available = unavailable === "SCANTECH" ? "PACK BETA" : "VINHO TINTO ALFA";
    const hidden = unavailable === "SCANTECH" ? "VINHO TINTO ALFA" : "PACK BETA";
    expect(response.body.answer).toContain(available);
    expect(response.body.answer).not.toContain(hidden);
    expect(response.body.answer).toContain("Cobertura limitada");
    expect(response.body.answer).toContain("indisponível por falha técnica");
    expect(response.body.answer).not.toMatch(/FALHA NA CONSULTA|Nenhum crédito|SCANTECH|VAREJO/);
    expect(sourceEvidence().find((item: any) => item.source === unavailable).status).toBe("technical_failure");
    expect(state.credits).toBe(19);
    expect(state.commits).toHaveLength(1);
  });
  it.each(["SCANTECH", "VAREJO"])("omits the whole conflicting identity in %s while retaining its independently valid products", async source => {
    useProducts();
    state.rows = bothSources();
    const bad = state.rows.find(row => row.FONTE === source)!;
    state.rows.push({ ...bad, id: 40, MARCA: "CONFLITO" }, row(4, "VALIDO MAS OCULTO", 1000, { FONTE: source }));
    const response = await ask("Quais os produtos por faturamento?");
    expect(response.body.answer).toContain(source === "SCANTECH" ? "PACK BETA" : "VINHO TINTO ALFA");
    expect(response.body.answer).toContain("VALIDO MAS OCULTO");
    expect(response.body.answer).not.toMatch(/CONFLITO|QUALIDADE DA FONTE|Nenhum crédito/);
    expect(response.body.answer).not.toContain(source === "SCANTECH" ? "VINHO TINTO ALFA" : "PACK BETA");
    expect(response.body.answer).toContain("Resultado parcial");
    expect(response.body.answer).toContain("identidade com cadastro ou descrição conflitante");
    expect(sourceEvidence().find((item: any) => item.source === source)).toMatchObject({
      status:"data",excluded_identity_eans:["7890000000001"],
    });
    expect(state.credits).toBe(19);
  });
  it.each(["missing", "truncated"])("retains the valid set when the other has %s complete-EAN evidence", async mode => {
    useProducts();
    state.rows = bothSources();
    if (mode === "missing") state.missingEvidenceSources = ["VAREJO"];
    else state.truncatedSources = ["VAREJO"];
    const response = await ask("Quais os produtos na base consolidada dos últimos 24 meses?");
    expect(response.body.answer).toContain("VINHO TINTO ALFA");
    expect(response.body.answer).not.toMatch(/PACK BETA|FALHA NA CONSULTA|Nenhum crédito/);
    expect(response.body.answer).toContain("identificação inconclusiva");
    expect(sourceEvidence().map((item: any) => item.status)).toEqual(["data", "quality_refusal"]);
    expect(state.commits).toHaveLength(1);
  });
  it("distinguishes empty and failed coverage, and does not borrow another source's description", async () => {
    useProducts();
    state.rows = bothSources();
    state.rows[0]["DESCRICAO COMPLETA"] = null;
    let response = await ask("Quais os produtos na base consolidada dos últimos 24 meses?");
    expect(response.body.answer).toContain("PACK BETA");
    expect(response.body.answer).toContain("Conjunto A: identificação inconclusiva");
    expect(sourceEvidence()[0].status).toBe("quality_refusal");
    state.rows = bothSources();
    state.rows = state.rows.filter(row => row.FONTE === "VAREJO");
    response = await ask("Quais os produtos na base consolidada dos últimos 24 meses?");
    expect(response.body.answer).toContain("Conjunto A: sem registros correspondentes");
    expect(sourceEvidence()[0].status).toBe("empty");
    expect(response.body.answer).not.toContain("falha técnica");
  });
  it("never treats unknown or absent provenance as a known source", async () => {
    useProducts({ _retailSource: "UNKNOWN" });
    state.rows = [row(1, "DESCONHECIDO", 100, { FONTE: "UNKNOWN" }), row(2, "SEM ORIGEM", 200, { FONTE: null })];
    const response = await ask("Quais os produtos?");
    expect(response.body.answer).toContain("NÃO ENCONTRADO");
    expect(response.body.answer).not.toMatch(/DESCONHECIDO|SEM ORIGEM/);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
  });
  it("keeps both unavailable sources free and records their real statuses", async () => {
    useProducts();
    state.rows = bothSources();
    state.failedSources = ["SCANTECH", "VAREJO"];
    const response = await ask("Quais os produtos?");
    expect(response.body.answer).toContain("FALHA NA CONSULTA");
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(20);
    expect(state.filtros._marketAiValidationReceipts.at(-1).evidence.retail_source_attempts)
      .toMatchObject([{ status: "technical_failure" }, { status: "technical_failure" }]);
  });
  it("applies description, numeric bounds, size and exclusions independently after complete evidence", async () => {
    useProducts({ descricao: "ALFA", marca: "ALFA", preco_min: 75, preco_max: 150, tam_garrafa: 750 });
    state.rows = [
      row(1, "ALFA", 100),
      row(2, "ALFA", 140, { FONTE: "VAREJO", "CODIGO BARRA": 7890000000001 }),
      row(3, "ALFA", 160, { FONTE: "VAREJO" }),
      row(4, "ALFA", 100, { FONTE: "VAREJO", "TAM. EMBALAGEM": "1500" }),
      row(5, "ALFA", 100, { "DESCRICAO COMPLETA": "VINHO ALFA EXCLUIDO 750ML" }),
    ];
    state.proposed.exclude_entities = ["EXCLUIDO"];
    const response = await ask("Quais os produtos ALFA entre R$75 e R$150, apenas 750ml?");
    expect(response.body.answer.match(/EAN 7890000000001/g)).toHaveLength(2);
    expect(response.body.answer).not.toMatch(/EAN 789000000000[345]|VINHO ALFA EXCLUIDO/);
    expect(response.body.answer).toContain("140,00");
    expect(state.commits).toHaveLength(1);
  });
  it("averages a named product within each source, never across sources", async () => {
    state.proposed = { group_by: "marca", descricao: "ALFA", result_kind: "price" };
    state.rows = [
      row(1, "ALFA", 100, { GARRAFAS: "10" }),
      row(2, "ALFA", 200, { GARRAFAS: "30", "CODIGO BARRA": 7890000000001 }),
      row(3, "OUTRA MARCA", 600, { FONTE: "VAREJO", "CODIGO BARRA": 7890000000001,
        "DESCRICAO COMPLETA": "PACK ALFA 6X750ML", "TAM. EMBALAGEM": "4500", TIPO: "PACK" }),
    ];
    const response = await ask("Qual o preço médio do produto ALFA?");
    expect(response.body.answer).toContain("175.00");
    expect(response.body.answer).toContain("600.00");
    expect(response.body.answer).toContain("4500 ml");
    expect(response.body.answer.match(/EAN 7890000000001/g)).toHaveLength(2);
    expect(sourceEvidence().map((item: any) => item.status)).toEqual(["data", "data"]);
    expect(state.commits).toHaveLength(1);
  });
  it("retains source policy, EAN and scope on a metric-only follow-up after reloading the owned session", async () => {
    useProducts({ codigo_barra: "7890000000001", limit: 5 });
    state.rows = bothSources();
    const first = await ask("Detalhe o EAN 7890000000001 por faturamento");
    const oldPlan = JSON.stringify(state.commits[0].p_execution_plan);
    state.filtros = JSON.parse(JSON.stringify(state.filtros));
    state.proposedTool = "get_retail_stats";
    state.proposed = { group_by: "marca" };
    const next = await ask("E em volume?");
    expect(first.body.answer.indexOf("PACK BETA")).toBeLessThan(first.body.answer.indexOf("VINHO TINTO ALFA"));
    expect(next.body.answer.indexOf("VINHO TINTO ALFA")).toBeLessThan(next.body.answer.indexOf("PACK BETA"));
    expect(lastArgs()).toMatchObject({ tool: "search_retail_products", codigo_barra: "7890000000001", order_by: "volume_desc", limit: 5 });
    expect(JSON.stringify(state.commits[0].p_execution_plan)).toBe(oldPlan);
    expect(state.commits).toHaveLength(2);
    expect(state.credits).toBe(18);
  });
  it("runs deterministic multi-product prices through both sources and charges one logical research", async () => {
    state.rows = [row(1, "ALFA", 100), row(2, "BETA", 200),
      row(3, "ALFA", 300, { FONTE: "VAREJO", "CODIGO BARRA": 7890000000001 }),
      row(4, "BETA", 400, { FONTE: "VAREJO", "CODIGO BARRA": 7890000000002 })];
    const response = await ask("Na base consolidada dos últimos 24 meses, qual o preço médio do vinho ALFA e do vinho BETA?");
    expect(response.body.answer).toContain("100.00");
    expect(response.body.answer).toContain("200.00");
    expect(response.body.answer).toContain("300.00");
    expect(response.body.answer).toContain("400.00");
    expect(state.phase).toBe(0);
    expect(sourceEvidence()).toHaveLength(4);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(19);
  });
  it("replays a committed result without new source calls or a second debit, even at zero credits", async () => {
    useProducts();
    state.rows = bothSources();
    const first = await ask("Quais os produtos?");
    expect(first.body.plan_hash).toMatch(/^[a-f0-9]{64}$/);
    const sourceQueryCount = state.queries.filter(query => query.table === "market_brasil_retail").length;
    state.credits = 0;
    state.sourceFail = true;
    const replay = await request.post("/market-ai/chat").send({
      session_id: state.sessionId, question: "Quais os produtos?", lang: "pt",
      filtros: { pais: "Brasil", direcao: "retail", produtos: ["VINHOS"] },
      turn_id: first.body.turn_id, plan_hash: first.body.plan_hash,
    });
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ answer: first.body.answer, replayed: true, turn_id: first.body.turn_id });
    expect(state.commits).toHaveLength(1);
    expect(state.queries.filter(query => query.table === "market_brasil_retail")).toHaveLength(sourceQueryCount);
    expect(state.credits).toBe(0);
  });
});
