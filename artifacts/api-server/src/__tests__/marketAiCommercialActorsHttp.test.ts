import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const state = vi.hoisted(() => ({
  sessionId: "commercial-http-session", userId: "commercial-http-user",
  filtros: {} as Record<string, any>,
  credits: 5,
  calls: [] as Array<{ kind: string; name: string; args?: any }>,
  messages: [] as Array<{ role: string; content: string }>,
  commits: [] as any[],
  committed: new Map<string, any>(),
  completions: 0, empty: false, wrongData: false, failCommit: false,
  geography: false, geographyRaw: null as any,
  geographyRows: [
    { producer: "DOMAINE EXEMPLE", distributor: "CASA FLORA", entity: "BORDEAUX LABEL", country: "FRANÇA", region: "BORDEAUX", doc: "BORDEAUX SUPERIEUR", color: "TINTO", grape: "CABERNET SAUVIGNON" },
    { producer: "DOMAINE EXEMPLE", distributor: "WINE", entity: "BOURGOGNE LABEL", country: "FRANÇA", region: "BOURGOGNE", doc: "CHABLIS", color: "BRANCO", grape: "CHARDONNAY" },
    { producer: "VILLA FIXTURE", distributor: "CASA FLORA", entity: "TOSCANA LABEL", country: "ITÁLIA", region: "TOSCANA", doc: "BRUNELLO", color: "TINTO", grape: "SANGIOVESE" },
    { producer: "DOMAINE EXEMPLE", distributor: "OUTRO", entity: "DECOY ORIGIN", country: "CHILE", region: "BORDEAUX", doc: "", color: "TINTO", grape: "CABERNET SAUVIGNON" },
    { producer: "BODEGA FIXTURE", distributor: "WINE", entity: "CHILE LABEL", country: "CHILE", region: "", doc: "", color: "TINTO", grape: "CABERNET SAUVIGNON" },
  ],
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
      const chain: any = {};
      let selected = "";
      let head = false;
      let actorScoped = false;
      const physicalFilters: Array<{ column: string; value: unknown }> = [];
      for (const method of ["select", "eq", "order", "limit", "range", "or", "gte", "lte", "in", "ilike", "neq", "not"]) {
        chain[method] = () => chain;
      }
      for (const method of ["eq", "ilike"]) {
        chain[method] = (column: string, value: unknown) => {
          state.calls.push({ kind: "filter", name: table, args: { column, value } });
          physicalFilters.push({ column, value });
          if (["MARCA RELATORIO", "PROVÁVEL DISTRIBUIDOR"].includes(column)) actorScoped = true;
          return chain;
        };
      }
      chain.or = (expression: string) => {
        state.calls.push({ kind: "filter", name: table, args: { column: expression } });
        return chain;
      };
      chain.select = (columns: string, options?: { head?: boolean }) => {
        selected = columns;
        head = options?.head === true;
        return chain;
      };
      chain.insert = (value: any) => {
        if (table === "market_ai_messages") state.messages.push(...(Array.isArray(value) ? value : [value]));
        return chain;
      };
      chain.update = (value: any) => {
        if (table === "market_ai_sessions" && value.filtros) state.filtros = structuredClone(value.filtros);
        return chain;
      };
      chain.maybeSingle = async () => ({
        data: table === "market_ai_sessions"
          ? { id: state.sessionId, user_id: state.userId, filtros: structuredClone(state.filtros) }
          : null,
        error: null,
      });
      chain.single = chain.maybeSingle;
      chain.then = (resolve: (value: unknown) => unknown) => {
        if (table === "market_brasil_imports") {
          if (head) return Promise.resolve({ data: null, error: null, count: state.empty && actorScoped ? 0 : 6 }).then(resolve);
          if (selected.replaceAll('"', "") === "ANO" || selected.replaceAll('"', "") === "ANO,MÊS") {
            return Promise.resolve({ data: [{ ANO: 2025, "MÊS": "L-DEZ" }], error: null }).then(resolve);
          }
          // DOC rankings deliberately use scoped physical rows, not a raw
          // fallback after an RPC error. Apply every pushed-down AND filter.
          if (state.geography && selected.includes('"FOB US$"') && physicalFilters.some(filter =>
            filter.column.replaceAll('"', "") === "DOC")) {
            state.calls.push({ kind: "scoped_rows", name: table, args: { filters: structuredClone(physicalFilters) } });
            const fold = (value: unknown) => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
            const valueAt = (row: typeof state.geographyRows[number], column: string): unknown => {
              const key = fold(column.replaceAll('"', ""));
              if (/DISTRIBUIDOR|IMPORTADOR/.test(key)) return row.distributor;
              if (/ROTULO|DESCRICAO DETALHADA DO PRODUTO|MARCA COMPLETA/.test(key)) return row.entity;
              if (/MARCA RELATORIO/.test(key)) return row.producer;
              if (/PAIS/.test(key) && /ORIGEM/.test(key)) return row.country;
              if (/NCM/.test(key)) return "VINHOS";
              if (key === "REGIAO") return row.region;
              if (key === "DOC") return row.doc;
              if (key === "TIPO") return row.color;
              if (key === "UVA") return row.grape;
              if (key === "ANO") return 2025;
              if (key === "MES") return "L-DEZ";
              state.calls.push({ kind: "fixture_error", name: column, args: {} });
              throw new Error(`Unexpected physical fixture column: ${column}`);
            };
            const rows = state.geographyRows.filter(row => physicalFilters.every(filter =>
              fold(valueAt(row, filter.column)).includes(fold(filter.value).replaceAll("%", ""))));
            const columns = [...selected.matchAll(/"([^"]+)"/g)].map(match => match[1]);
            return Promise.resolve({ data: state.empty ? [] : rows.map((row, id) => ({
              ...Object.fromEntries(columns.filter(col => !["ID", "FOB US$", "C9L"].includes(col)).map(col => [col, valueAt(row, col)])),
              ID: id + 1, "FOB US$": 1200, C9L: 10,
            })), error: null }).then(resolve);
          }
          state.calls.push({ kind: "fixture_error", name: selected, args: { filters: physicalFilters } });
          throw new Error(`Commercial ranking must use the filtered aggregate, not raw-table fallback (${selected})`);
        }
        const data = table === "market_ai_messages" ? [...state.messages].reverse()
          : table === "market_ai_brasil_imports_entity_catalog" ? [
            { dimension: "produtor", normalized_value: "santa carolina", display_value: "SANTA CAROLINA" },
            { dimension: "produtor", normalized_value: "undurraga", display_value: "UNDURRAGA" },
            { dimension: "distribuidor", normalized_value: "casa flora", display_value: "CASA FLORA" },
            { dimension: "distribuidor", normalized_value: "wine", display_value: "WINE" },
            { dimension: "produtor", normalized_value: "domaine exemple", display_value: "DOMAINE EXEMPLE" },
          ] : table === "market_ai_brasil_imports_geography_catalog" ? [
            { dimension: "regiao", normalized_value: "bordeaux", display_value: "BORDEAUX" },
            { dimension: "regiao", normalized_value: "bourgogne", display_value: "BOURGOGNE" },
            { dimension: "regiao", normalized_value: "toscana", display_value: "TOSCANA" },
            { dimension: "doc", normalized_value: "chablis", display_value: "CHABLIS" },
            { dimension: "doc", normalized_value: "bordeaux superieur", display_value: "BORDEAUX SUPERIEUR" },
            { dimension: "regiao", normalized_value: "valpolicella", display_value: "VALPOLICELLA" },
            { dimension: "doc", normalized_value: "valpolicella", display_value: "VALPOLICELLA" },
          ] : [];
        return Promise.resolve({ data, error: null, count: data.length }).then(resolve);
      };
      return chain;
    },
    rpc: async (name: string, args: any) => {
      state.calls.push({ kind: "rpc", name, args: structuredClone(args) });
      if (name === "sync_paid_plan_ai_credits") {
        return { data: {
          ia_remaining: state.credits, ia_total: 5, ia_one_time_credits: 0,
          search_remaining: 5, search_total: 5, search_period_start: "2026-10-01",
        }, error: null };
      }
      if (name === "append_market_ai_validation_receipt") {
        state.filtros._marketAiValidationReceipts ??= [];
        state.filtros._marketAiValidationReceipts.push(structuredClone(args.p_receipt));
        return { data: true, error: null };
      }
      if (name === "find_market_ai_paid_turn_v1") {
        const committed = state.committed.get(args.p_turn_id);
        if (committed && committed.plan_hash !== args.p_plan_hash) {
          return { data: null, error: { message: "turn_id was already used for another paid turn" } };
        }
        return { data: committed ?? null, error: null };
      }
      if (name === "commit_market_ai_paid_turn_v7") {
        const receipt = args.p_receipt;
        const committed = state.committed.get(receipt.turn_id);
        if (committed) return { data: { ...committed, replayed: true }, error: null };
        if (state.failCommit) return { data: null, error: { message: "fixture atomic commit failed" } };
        // Model the DB boundary, not the policy: the real route decides whether
        // to call this RPC. No real database or wallet is ever accessed.
        if (state.credits < 1 || state.filtros._pendingMarketIntentConfirmation?.plan_hash !== receipt.plan_hash) {
          return { data: null, error: { message: "confirmation or credits invalid" } };
        }
        state.credits -= 1;
        const result = {
          turn_id: receipt.turn_id, plan_hash: receipt.plan_hash,
          answer_content: args.p_assistant_content,
          credits_remaining: state.credits, credits_total: 5,
          user_id: state.userId, session_id: state.sessionId,
          assistant_message_id: "fixture-message", usage_log_id: "fixture-usage",
        };
        state.committed.set(receipt.turn_id, result);
        state.commits.push(structuredClone(args));
        state.filtros._validatedRankingIntent = structuredClone(args.p_execution_plan.intent);
        state.filtros._lastMarketAiExecutionPlan = structuredClone(args.p_execution_plan);
        state.messages.push(
          { role: "user", content: args.p_user_content },
          { role: "assistant", content: args.p_assistant_content },
        );
        delete state.filtros._pendingMarketIntentConfirmation;
        return { data: { ...result, replayed: false }, error: null };
      }
      if (name === "market_brasil_imports_filtered") {
        // Decoys share only one actor. Dropping either filter would leak them.
        const rows = state.geography ? state.geographyRows : [
          { producer: "SANTA CAROLINA", distributor: "CASA FLORA", entity: "CAROLINA RESERVA" },
          { producer: "UNDURRAGA", distributor: "WINE", entity: "UNDURRAGA RESERVA" },
          { producer: "SANTA CAROLINA", distributor: "WINE", entity: "CAROLINA WINE" },
          { producer: "UNDURRAGA", distributor: "CASA FLORA", entity: "UNDURRAGA FLORA" },
          { producer: "SANTA CAROLINA", distributor: "OUTRO", entity: "DECOY IMPORTER" },
          { producer: "OUTRO", distributor: "CASA FLORA", entity: "DECOY PRODUCER" },
        ];
        const filters = Array.from({ length: 10 }, (_, index) => ({
          dim: args[`p_filter${index + 1}_dim`], val: args[`p_filter${index + 1}_val`],
        })).filter(filter => filter.dim && filter.val);
        const data = state.empty ? [] : (state.wrongData
          ? [{ producer: "OUTRO", distributor: "OUTRO", entity: "RÓTULO FORA DO RECORTE" }]
          : rows.filter(row => filters.every(filter => {
          const values: Record<string, string> = {
            produtor: row.producer, marca: row.producer,
            distribuidor: row.distributor, importador: row.distributor,
            descricao_ncm: "VINHOS", pais_origem: "country" in row ? String(row.country) : "CHILE", rotulo: row.entity,
            regiao: "region" in row ? String(row.region) : "", doc: "doc" in row ? String(row.doc) : "",
            tipo: "color" in row ? String(row.color) : "", uva: "grape" in row ? String(row.grape) : "",
          };
          if (!(filter.dim in values)) throw new Error(`Unexpected fixture dimension ${filter.dim}`);
          const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
          return normalize(values[filter.dim]).includes(normalize(String(filter.val)));
        }))).map(row => ({
          entity: state.geography && args.p_dimension === "distribuidor" ? row.distributor
            : state.geography && ["marca", "produtor"].includes(args.p_dimension) ? row.producer
            : state.geography && args.p_dimension === "regiao" && "region" in row ? row.region : row.entity,
          share_pct: 100, avg_price_c9l: 120,
          fob_usd: 1200, volume_cx9l: 10, total_value: 1200, total_volume: 10,
        }));
        return { data, error: null };
      }
      throw new Error(`Unexpected RPC in isolated commercial HTTP fixture: ${name}`);
    },
  }),
}));
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: async (request: any) => {
      state.completions += 1;
      if (request.tools?.[0]?.function?.name !== "validate_market_query_intent") {
        throw new Error("Structured commercial queries must not use free-form model synthesis");
      }
      // Deliberately bad field-only interpretation: server-side constraints
      // must repair it using the persisted pending plan, in every language.
      return { choices: [{ message: { tool_calls: [{ function: {
        name: "validate_market_query_intent",
        arguments: JSON.stringify(state.geographyRaw ?? {
          action: "ranking", dimension: "distribuidor", dimensions: ["distribuidor"],
          filters: [], clear_filters: true, remove_filter_dimensions: ["produtor", "distribuidor"],
          ano: 2024, rank_by: "value", confidence: 1, ambiguities: [], unsupported_filters: [],
        }),
      } }] } }] };
    } } };
  },
}));

import marketAiRouter from "../routes/marketAi.js";

const app = express();
app.use(express.json());
app.use(marketAiRouter);
const request = supertest(app);
const ask = (question: string, lang = "pt", extra: Record<string, unknown> = {}) =>
  request.post("/market-ai/chat").send({
    session_id: state.sessionId, question, lang, filtros: state.filtros, ...extra,
  });
const sources = () => state.calls.filter(call => call.kind === "rpc" && call.name === "market_brasil_imports_filtered");
const pending = () => structuredClone(state.filtros._pendingMarketIntentConfirmation);
const filtersOfRpc = (args: any) => Array.from({ length: 10 }, (_, index) => ({
  dim: args[`p_filter${index + 1}_dim`], val: args[`p_filter${index + 1}_val`],
})).filter(filter => filter.dim && filter.val);
const expectedFilters = (producer: string, distributor: string) => [
  // Logical "produtor" is deliberately translated to the physical RPC "marca".
  { dim: "marca", val: producer }, { dim: "distribuidor", val: distributor },
];
const assertPlan = (value: any, producer: string, distributor: string) => {
  expect(JSON.stringify(value)).toContain(producer);
  expect(JSON.stringify(value)).toContain(distributor);
  if (value.intent?.filters) {
    expect(value.intent.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: producer }, { dim: "distribuidor", val: distributor },
    ]));
  }
};
const confirm = (preview: any, lang = "pt") => ask(preview.body.suggestions?.[0] ?? "Confirmar e consultar", lang, {
  turn_id: preview.body.turn_id, plan_hash: preview.body.plan_hash,
});

beforeEach(() => {
  // Supertest uses in-process HTTP, not fetch. Any accidental external access
  // fails the test rather than touching a real provider, database or account.
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("External network forbidden in fixture"); }));
  state.filtros = { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] };
  state.credits = 5;
  state.calls = []; state.messages = []; state.commits = []; state.committed.clear();
  state.completions = 0; state.empty = false; state.wrongData = false; state.failCommit = false;
  state.geography = false; state.geographyRaw = null;
});
afterEach(() => vi.unstubAllGlobals());

describe("real Market AI HTTP endpoint: commercial intersections", () => {
  it.each(["quais foram os principais vinhos brancos?", "Quais são os vinhos brancos mais vendidos?"])(
    "ranks labels with white-wine filters, not a circular ranking of color: %s", async question => {
      state.geography = true;
      state.geographyRaw = { action: "ranking", dimension: "tipo", dimensions: ["tipo"],
        filters: [{ dim: "tipo", val: "BRANCO" }], rank_by: "value", confidence: 1 };
      const preview = await ask(question);
      expect(preview.status).toBe(200);
      expect(preview.body.pending_confirmation).toBe(true);
      expect(pending().intent).toMatchObject({ dimension: "rotulo" });
      expect(pending().intent.filters).toEqual(expect.arrayContaining([
        { dim: "tipo", val: "BRANCO" }, { dim: "descricao_ncm", val: "VINHOS" },
      ]));
      expect(sources()).toHaveLength(0);
      expect(state.credits).toBe(5);
      const response = await confirm(preview);
      expect(response.status).toBe(200);
      expect(response.body.answer).toContain("BOURGOGNE LABEL");
      expect(response.body.answer).not.toContain("BORDEAUX LABEL");
      expect(state.credits).toBe(4);
      const replay = await confirm(preview);
      expect(replay.body.replayed).toBe(true);
      expect(state.credits).toBe(4);
    },
  );
  it("recovers Sim after the old circular warning by issuing a new free receipt, not executing", async () => {
    state.geography = true;
    const original = "quais foram os principais vinhos brancos?";
    state.messages.push({ role: "user", content: original }, { role: "assistant",
      content: "Essa busca mistura o nome procurado com o tipo de informação solicitado. Posso procurar outra informação sobre esse nome?" });
    const preview = await ask("Sim");
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    expect(pending().question).toBe(original);
    expect(pending().intent.dimension).toBe("rotulo");
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    const response = await confirm(preview);
    expect(response.status).toBe(200);
    expect(response.body.answer).toContain("BOURGOGNE LABEL");
    expect(state.credits).toBe(4);
  });
  it("never treats an old formal confirmation as a conversational recovery", async () => {
    state.messages.push({ role: "user", content: "quais foram os principais vinhos brancos?" },
      { role: "assistant", content: "Entendimento validado — Brasil · Importação" });
    const response = await ask("Sim");
    expect(response.status).toBe(409);
    expect(response.body.error).toContain("confirmação expirou");
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
  });
  it("rejects supplied stale receipt IDs even after a recoverable circular warning", async () => {
    state.messages.push({ role: "user", content: "quais foram os principais vinhos brancos?" },
      { role: "assistant", content: "Essa busca mistura o nome procurado com o tipo de informação solicitado." });
    const response = await ask("Sim", "pt", {
      turn_id: "11111111-1111-4111-8111-111111111111", plan_hash: "a".repeat(64),
    });
    expect(response.status).toBe(409);
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
  });
  it.each([
    { question: "Quais rótulos de vinhos tintos da França do distribuidor Casa Flora, região de Bordeaux em 2025 por volume?",
      filters: [{ dim: "tipo", val: "TINTO" }, { dim: "regiao", val: "BORDEAUX" }], country: "FRANÇA", distributor: "CASA FLORA", label: "BORDEAUX LABEL", dimension: "rotulo", metric: "volume" },
    { question: "Quais rótulos do país França do distribuidor Casa Flora, DOC Bordeaux Superieur em 2025 por volume?",
      filters: [{ dim: "doc", val: "BORDEAUX SUPERIEUR" }], country: "FRANÇA", distributor: "CASA FLORA", label: "BORDEAUX LABEL", dimension: "rotulo", metric: "volume" },
    { question: "Quais rótulos de vinhos tintos do Chile do distribuidor Wine, uva Cabernet Sauvignon em 2025 por volume?",
      filters: [{ dim: "tipo", val: "TINTO" }, { dim: "uva", val: "CABERNET SAUVIGNON" }], country: "CHILE", distributor: "WINE", label: "CHILE LABEL", dimension: "rotulo", metric: "volume" },
    { question: "Quais produtores de vinhos tintos da Itália do distribuidor Casa Flora, região de Toscana em 2025 por valor?",
      filters: [{ dim: "tipo", val: "TINTO" }, { dim: "regiao", val: "TOSCANA" }], country: "ITÁLIA", distributor: "CASA FLORA", label: "VILLA FIXTURE", dimension: "produtor", metric: "value" },
  ])("keeps additional attributes intersected with country and company: $question", async ({ question, filters, country, distributor, label, dimension, metric }) => {
    state.geography = true;
    state.geographyRaw = {
      action: "ranking", dimension, dimensions: [dimension], filters,
      ano: 2025, rank_by: metric, confidence: 1, ambiguities: [], unsupported_filters: [],
    };
    const preview = await ask(question);
    expect(preview.body.pending_confirmation, JSON.stringify(preview.body)).toBe(true);
    expect(pending().intent).toMatchObject({ dimension, ano: 2025, rank_by: metric });
    expect(pending().intent.filters).toEqual(expect.arrayContaining([
      { dim: "pais_origem", val: country }, { dim: "distribuidor", val: distributor }, ...filters,
    ]));
    expect(sources()).toHaveLength(0);
    expect(state.calls.filter(call => call.kind === "scoped_rows")).toHaveLength(0);
    const result = await confirm(preview);
    expect(result.body.answer, JSON.stringify(state.calls.filter(call => call.kind === "fixture_error"))).toContain(label);
    expect(result.body.answer).not.toContain("DECOY ORIGIN");
    expect(state.commits, JSON.stringify(result.body)).toHaveLength(1);
    expect(state.commits[0].p_execution_plan.plan_hash).toBe(preview.body.plan_hash);
    const numerator = sources().filter(source => filtersOfRpc(source.args).length > 0);
    if (filters.some(filter => filter.dim === "doc")) {
      const query = state.calls.find(call => call.kind === "scoped_rows");
      expect(query).toBeDefined();
      const physical = query!.args.filters as Array<{ column: string; value: unknown }>;
      expect(physical.some(filter => /DOC/.test(filter.column) && String(filter.value).includes("BORDEAUX SUPERIEUR"))).toBe(true);
      expect(physical.some(filter => /DISTRIBUIDOR/.test(filter.column) && String(filter.value).includes(distributor))).toBe(true);
      expect(physical.some(filter => /ORIGEM/.test(filter.column)
        && String(filter.value).includes(country.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))).toBe(true);
      return;
    }
    expect(numerator.length).toBeGreaterThan(0);
    for (const source of numerator) expect(filtersOfRpc(source.args)).toEqual(expect.arrayContaining([
      { dim: "pais_origem", val: country.normalize("NFD").replace(/[\u0300-\u036f]/g, "") },
      { dim: "distribuidor", val: distributor }, ...filters,
    ]));
  });
  it("does not drop an unavailable French grape filter to deliver a broader paid ranking", async () => {
    state.geography = true;
    const response = await ask("Quais rótulos de vinhos brancos da França do distribuidor Wine, uva Chardonnay em 2025 por volume?");
    expect(response.body.answer).toContain("uva para este país de origem");
    expect(state.credits).toBe(5);
    expect(state.commits).toHaveLength(0);
    expect(sources()).toHaveLength(0);
  });
  it.each([
    ["Quais os principais rótulos de vinhos da França do distribuidor Casa Flora em 2025 por volume?", "FRANÇA", "CASA FLORA", "BORDEAUX LABEL"],
    ["Quais os principais rótulos do distribuidor Casa Flora com origem França em 2025 por volume?", "FRANÇA", "CASA FLORA", "BORDEAUX LABEL"],
    ["Quais rótulos do distribuidor Casa Flora, país de origem França, em 2025 por volume?", "FRANÇA", "CASA FLORA", "BORDEAUX LABEL"],
    ["Quais os principais rótulos do distribuidor Casa Flora do país Itália em 2025 por volume?", "ITÁLIA", "CASA FLORA", "TOSCANA LABEL"],
    ["Quais os principais rótulos de vinhos franceses importados pela Casa Flora em 2025 por volume?", "FRANÇA", "CASA FLORA", "BORDEAUX LABEL"],
    ["Quais os principais rótulos da França importados pela Casa Flora em 2025 por volume?", "FRANÇA", "CASA FLORA", "BORDEAUX LABEL"],
    ["Quais os principais rótulos de vinhos italianos do importador Casa Flora em 2025 por volume?", "ITÁLIA", "CASA FLORA", "TOSCANA LABEL"],
    ["Quais os principais rótulos do país França do distribuidor Wine em 2025 por volume?", "FRANÇA", "WINE", "BOURGOGNE LABEL"],
  ])("keeps country AND distributor through approval and execution: %s", async (question, country, distributor, label) => {
    state.geography = true;
    state.geographyRaw = {
      action: "ranking", dimension: "rotulo", dimensions: ["rotulo"], filters: [],
      ano: 2025, rank_by: "volume", confidence: 1, ambiguities: [], unsupported_filters: [],
    };
    const preview = await ask(question);
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation, JSON.stringify(preview.body)).toBe(true);
    const intent = pending().intent;
    expect(intent.dimension).toBe("rotulo");
    expect(intent.filters).toEqual(expect.arrayContaining([
      { dim: "pais_origem", val: country }, { dim: "distribuidor", val: distributor },
    ]));
    expect(intent.filters.some((filter: any) => filter.dim === "produtor")).toBe(false);
    expect(sources()).toHaveLength(0);
    const result = await confirm(preview);
    expect(result.status).toBe(200);
    expect(result.body.answer).toContain(label);
    for (const decoy of ["DECOY ORIGIN", "BORDEAUX LABEL", "BOURGOGNE LABEL", "TOSCANA LABEL", "CHILE LABEL"].filter(item => item !== label))
      expect(result.body.answer).not.toContain(decoy);
    expect(sources().length).toBeGreaterThan(0);
    // The executor also requests an unfiltered denominator. Only the numerator
    // must carry the cut; the denominator is deliberately not a second ranking.
    const numeratorCalls = sources().filter(source => filtersOfRpc(source.args).length > 0);
    expect(numeratorCalls.length).toBeGreaterThan(0);
    for (const source of numeratorCalls) expect(filtersOfRpc(source.args)).toEqual(expect.arrayContaining([
      { dim: "pais_origem", val: country.normalize("NFD").replace(/[\u0300-\u036f]/g, "") },
      { dim: "distribuidor", val: distributor },
    ]));
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_execution_plan.plan_hash).toBe(preview.body.plan_hash);
  });
  it.each([false, true, "short"] as const)("ranks French regions through confirmation and dispatch, price correction=%s", async correctPrice => {
    state.geography = true;
    state.geographyRaw = {
      action: "ranking", dimension: "segmento", dimensions: ["segmento"],
      filters: [{ dim: "pais_origem", val: "FRANCA" }],
      ano: 2025, rank_by: "volume", confidence: 1, ambiguities: [], unsupported_filters: [],
    };
    let oldHash: string | undefined;
    if (correctPrice) {
      const price = await ask("Quais os principais segmentos de preço dos vinhos franceses em 2025 por volume?");
      expect(price.body.pending_confirmation, JSON.stringify(price.body)).toBe(true);
      expect(pending().intent.dimension).toBe("segmento");
      oldHash = price.body.plan_hash;
    }
    const preview = await ask(correctPrice === "short"
      ? "E por regiões?"
      : "Quais as principais regiões da França em 2025 por volume?");
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation, JSON.stringify(preview.body)).toBe(true);
    expect(pending().intent).toMatchObject({
      dimension: "regiao", dimensions: ["regiao"], ano: 2025, rank_by: "volume",
      filters: expect.arrayContaining([{ dim: "pais_origem", val: "FRANÇA" }]),
    });
    if (oldHash) expect(preview.body.plan_hash).not.toBe(oldHash);
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    const response = await confirm(preview);
    expect(response.status).toBe(200);
    expect(sources().some(call => call.args.p_dimension === "regiao")).toBe(true);
    expect(sources().some(call => call.args.p_dimension === "segmento")).toBe(false);
    expect(response.body.answer).toContain("BORDEAUX");
    expect(response.body.answer).toContain("BOURGOGNE");
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_execution_plan.plan_hash).toBe(preview.body.plan_hash);
    expect(state.commits[0].p_receipt).toMatchObject({
      billing_policy: "data_returned", plan_hash: preview.body.plan_hash,
    });
  });
  it.each([
    ["Quais distribuidores de vinhos franceses da Região de Bordeaux em 2025 por volume?", "regiao", "BORDEAUX", "REGIAO"],
    ["Quais distribuidores de vinhos franceses da Região de Bourgogne em 2025 por volume?", "regiao", "BOURGOGNE", "REGIAO"],
    ["Quais distribuidores de vinhos italianos da Região de Toscana em 2025 por volume?", "regiao", "TOSCANA", "REGIAO"],
    ["Quais distribuidores de vinhos franceses do DOC Chablis em 2025 por volume?", "doc", "CHABLIS", "DOC"],
  ])("confirms and dispatches the physical geography without a fake producer: %s", async (question, dimension, place, column) => {
    state.geography = true;
    const preview = await ask(question);
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation, JSON.stringify(preview.body)).toBe(true);
    const saved = pending();
    expect(saved.intent.dimension).toBe("distribuidor");
    expect(saved.intent.filters).toContainEqual({ dim: dimension, val: place });
    expect(saved.intent.filters.some((f: any) => f.dim === "produtor")).toBe(false);
    expect(preview.body.answer).toContain(place);
    expect(preview.body.answer).not.toMatch(/produtor:\s*(?:REGIÃO|REGIAO|BORDEAUX|BOURGOGNE|TOSCANA|CHABLIS)/i);
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    const result = await confirm(preview);
    expect(result.status).toBe(200);
    expect(state.commits, JSON.stringify({ body: result.body, sources: sources() })).toHaveLength(1);
    const dispatched = sources().filter(call => call.args.p_dimension === "distribuidor");
    for (const call of dispatched) {
      expect(filtersOfRpc(call.args)).toContainEqual({ dim: dimension, val: place });
      expect(filtersOfRpc(call.args).some(f => f.dim === "marca")).toBe(false);
    }
    if (dimension === "regiao") expect(dispatched.length).toBeGreaterThan(0);
    else expect(state.calls.some(call => call.kind === "filter" && call.args.column.replaceAll('"', "") === column)).toBe(true);
    expect(state.commits[0].p_execution_plan.plan_hash).toBe(preview.body.plan_hash);
    expect(state.commits[0].p_receipt).toMatchObject({ billing_policy: "data_returned", charged: true, plan_hash: preview.body.plan_hash });
  });
  it("revises geography successively without losing a legitimate producer, period or metric", async () => {
    state.geography = true;
    const first = await ask("Quais os distribuidores do produtor Domaine Exemple da região de Bordeaux em 2025 por volume?");
    expect(first.body.pending_confirmation, JSON.stringify(first.body)).toBe(true);
    const original = pending();
    expect(original.intent.filters).toContainEqual({ dim: "produtor", val: "DOMAINE EXEMPLE" });
    expect(original.intent.filters).toContainEqual({ dim: "regiao", val: "BORDEAUX" });
    state.geographyRaw = {
      action: "ranking", dimension: "distribuidor", filters: [{ dim: "regiao", val: "BOURGOGNE" }],
      follow_up: true, confidence: 1, ambiguities: [], unsupported_filters: [],
    };
    const revised = await ask("Troque a região para Bourgogne");
    expect(revised.body.pending_confirmation, JSON.stringify(revised.body)).toBe(true);
    const next = pending();
    expect(next.intent).toMatchObject({ ano: 2025, rank_by: "volume" });
    expect(next.intent.filters).toContainEqual({ dim: "produtor", val: "DOMAINE EXEMPLE" });
    expect(next.intent.filters).toContainEqual({ dim: "regiao", val: "BOURGOGNE" });
    expect(next.intent.filters).not.toContainEqual({ dim: "regiao", val: "BORDEAUX" });
    expect(next.plan_hash).not.toBe(original.plan_hash);
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    state.geographyRaw.filters = [{ dim: "regiao", val: "BORDEAUX" }];
    const back = await ask("Troque a região para Bordeaux");
    expect(back.body.pending_confirmation, JSON.stringify(back.body)).toBe(true);
    expect(pending().intent.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "DOMAINE EXEMPLE" }, { dim: "regiao", val: "BORDEAUX" },
    ]));
    await confirm(back);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(4);
    expect(original.intent.filters).toContainEqual({ dim: "regiao", val: "BORDEAUX" });
    expect(state.commits[0].p_execution_plan.intent).toMatchObject({ ano: 2025, rank_by: "volume" });
  });
  it("keeps a geographically filtered no-records result free", async () => {
    state.geography = true;
    const preview = await ask("Quais distribuidores de vinhos franceses da região de Bordeaux em 2025?");
    expect(preview.body.pending_confirmation).toBe(true);
    state.empty = true;
    await confirm(preview);
    expect(state.commits).toHaveLength(0);
    expect(state.credits).toBe(5);
  });
  it.each([
    ["Quais rótulos que a Casa Flora importa de Santa Carolina em 2025 por volume?", "SANTA CAROLINA", "CASA FLORA", "CAROLINA RESERVA"],
    ["Quais rótulos da Undurraga que a wine.com.br importa em 2025 por volume?", "UNDURRAGA", "WINE", "UNDURRAGA RESERVA"],
  ])("persists, confirms and bills the exact crossing: %s", async (question, producer, distributor, label) => {
    const preview = await ask(question);
    expect(preview.status).toBe(200);
    expect(preview.body.pending_confirmation).toBe(true);
    const saved = pending();
    expect(saved.plan_hash).toBe(preview.body.plan_hash);
    expect(saved.turn_id).toBe(preview.body.turn_id);
    assertPlan(saved, producer, distributor);
    expect(preview.body.answer).toContain(producer);
    expect(preview.body.answer).toContain(distributor);
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    expect(state.completions).toBe(0);
    const result = await confirm(preview);
    expect(result.status).toBe(200);
    expect(result.body.credits_remaining).toBe(4);
    expect(result.body.answer).toContain(label);
    expect(result.body.answer).not.toContain("DECOY");
    expect(sources().length).toBeGreaterThan(0);
    for (const call of sources()) {
      expect(filtersOfRpc(call.args), JSON.stringify(call.args)).toEqual(expect.arrayContaining(expectedFilters(producer, distributor)));
    }
    expect(state.commits).toHaveLength(1);
    const commit = state.commits[0];
    assertPlan(commit.p_execution_plan, producer, distributor);
    expect(commit.p_receipt).toMatchObject({
      charged: true, pre_ok: true, post_ok: true, billing_policy: "data_returned",
      plan_hash: preview.body.plan_hash, confirmation_plan_hash: preview.body.plan_hash,
    });
    expect(commit.p_execution_plan.plan_hash).toBe(preview.body.plan_hash);
    expect(commit.p_receipt.evidence.executed_blocks).toEqual(commit.p_execution_plan.execution.required_blocks);
    expect(state.credits).toBe(4);
    expect(state.filtros._pendingMarketIntentConfirmation).toBeUndefined();
    assertPlan(state.filtros._validatedRankingIntent, producer, distributor);
  });

  it("keeps both roles through successive corrections and rejects a superseded hash without charging", async () => {
    const first = await ask("Quais rótulos que a Casa Flora importa de Santa Carolina em 2025 por volume?");
    const alter = await ask("Alterar pesquisa");
    expect(alter.status).toBe(200);
    expect(pending().plan_hash).toBe(first.body.plan_hash);
    const second = await ask("O distribuidor é wine.com.br");
    expect(second.body.pending_confirmation).toBe(true);
    expect(second.body.plan_hash).not.toBe(first.body.plan_hash);
    assertPlan(pending(), "SANTA CAROLINA", "WINE");
    const third = await ask("O produtor é Undurraga");
    expect(third.body.pending_confirmation).toBe(true);
    expect(third.body.plan_hash).not.toBe(second.body.plan_hash);
    assertPlan(pending(), "UNDURRAGA", "WINE");
    expect(third.body.answer).toContain("2025");
    expect(third.body.answer).toMatch(/volume|C9L/i);
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    const stale = await confirm(first);
    expect(stale.status).toBe(409);
    expect(state.credits).toBe(5);
    expect(state.commits).toHaveLength(0);
    const result = await confirm(third);
    expect(result.status).toBe(200);
    expect(result.body.answer).toContain("UNDURRAGA RESERVA");
    expect(sources()[0].args).toMatchObject({ p_ano_corte: 2025, p_rank_by: "volume" });
    expect(filtersOfRpc(sources()[0].args)).toEqual(expect.arrayContaining(expectedFilters("UNDURRAGA", "WINE")));
    expect(state.credits).toBe(4);
  });

  it("replays a delivered turn without a second source query or debit, but bills a new identical research turn", async () => {
    const question = "Quais rótulos da Undurraga que a wine.com.br importa em 2025?";
    const preview = await ask(question);
    const delivered = await confirm(preview);
    expect(delivered.status).toBe(200);
    const replay = await confirm(preview);
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.answer).toBe(delivered.body.answer);
    expect(sources()).toHaveLength(1);
    expect(state.commits).toHaveLength(1);
    expect(state.credits).toBe(4);
    const fresh = await ask(question);
    expect(fresh.body.pending_confirmation).toBe(true);
    expect(fresh.body.turn_id).not.toBe(preview.body.turn_id);
    const next = await confirm(fresh);
    expect(next.status).toBe(200);
    expect(state.commits).toHaveLength(2);
    expect(state.credits).toBe(3);
  });

  it("does not debit or broaden a confirmed crossing with no records", async () => {
    state.empty = true;
    const preview = await ask("Quais rótulos da Undurraga que a wine.com.br importa em 2025?");
    const result = await confirm(preview);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ credits_remaining: 5 });
    expect(result.body.answer).toMatch(/não encontrado|sem (?:dados|registros)|nenhum/i);
    expect(state.credits).toBe(5);
    expect(state.commits).toHaveLength(0);
    expect(sources().length).toBeGreaterThan(0);
    expect(state.filtros._marketAiValidationReceipts.at(-1)).toMatchObject({
      charged: false, billing_policy: "data_returned",
    });
    for (const call of sources()) {
      expect(filtersOfRpc(call.args)).toEqual(expect.arrayContaining(expectedFilters("UNDURRAGA", "WINE")));
    }
  });

  it("does not deliver a paid answer if the atomic commit fails", async () => {
    const preview = await ask("Quais rótulos que a Casa Flora importa de Santa Carolina em 2025?");
    state.failCommit = true;
    const result = await confirm(preview);
    expect(result.status).toBeGreaterThanOrEqual(500);
    expect(result.body.answer ?? "").not.toContain("CAROLINA RESERVA");
    expect(state.credits).toBe(5);
    expect(state.commits).toHaveLength(0);
    expect(pending().plan_hash).toBe(preview.body.plan_hash);
  });

  it("preserves billing for data actually delivered even if the fixture returns an incompatible label", async () => {
    state.wrongData = true;
    const preview = await ask("Quais rótulos da Undurraga que a wine.com.br importa em 2025?");
    const delivered = await confirm(preview);
    expect(delivered.status).toBe(200);
    expect(delivered.body.answer).toContain("RÓTULO FORA DO RECORTE");
    expect(state.credits).toBe(4);
    expect(state.commits).toHaveLength(1);
    expect(state.commits[0].p_receipt).toMatchObject({
      charged: true, billing_policy: "data_returned",
    });
  });

  it.each([
    {
      lang: "en",
      question: "Which labels from producer Santa Carolina are imported by distributor Casa Flora in 2025 by volume?",
      distributor: "The distributor is wine.com.br", producer: "Change the producer to Undurraga",
    },
    {
      lang: "es",
      question: "Qué etiquetas del productor Santa Carolina son importadas por el distribuidor Casa Flora en 2025 por volumen?",
      distributor: "El distribuidor es wine.com.br", producer: "Corrige el productor a Undurraga",
    },
    {
      lang: "fr",
      question: "Quelles étiquettes du producteur Santa Carolina sont importées par le distributeur Casa Flora en 2025 par volume ?",
      distributor: "Le distributeur est wine.com.br", producer: "Corrigez le producteur par Undurraga",
    },
    {
      lang: "it",
      question: "Quali etichette del produttore Santa Carolina sono importate dal distributore Casa Flora nel 2025 per volume?",
      distributor: "Il distributore è wine.com.br", producer: "Correggi il produttore con Undurraga",
    },
  ])("preserves the HTTP confirmation and corrections in $lang", async ({ lang, question, distributor, producer }) => {
    const initial = await ask(question, lang);
    expect(initial.status).toBe(200);
    expect(initial.body.pending_confirmation).toBe(true);
    assertPlan(pending(), "SANTA CAROLINA", "CASA FLORA");
    const changedDistributor = await ask(distributor, lang);
    expect(changedDistributor.body.pending_confirmation).toBe(true);
    assertPlan(pending(), "SANTA CAROLINA", "WINE");
    const changedProducer = await ask(producer, lang);
    expect(changedProducer.body.pending_confirmation).toBe(true);
    assertPlan(pending(), "UNDURRAGA", "WINE");
    expect(sources()).toHaveLength(0);
    expect(state.credits).toBe(5);
    const result = await confirm(changedProducer, lang);
    expect(result.status).toBe(200);
    expect(result.body.answer).toContain("UNDURRAGA RESERVA");
    expect(state.credits).toBe(4);
    expect(sources()).toHaveLength(1);
    expect(filtersOfRpc(sources()[0].args)).toEqual(expect.arrayContaining(expectedFilters("UNDURRAGA", "WINE")));
    expect(sources()[0].args).toMatchObject({ p_ano_corte: 2025, p_rank_by: "volume" });
    expect(state.commits[0].p_receipt).toMatchObject({
      charged: true, pre_ok: true, post_ok: true,
      plan_hash: changedProducer.body.plan_hash, confirmation_plan_hash: changedProducer.body.plan_hash,
    });
    expect(state.commits[0].p_execution_plan.plan_hash).toBe(changedProducer.body.plan_hash);
  });
});
