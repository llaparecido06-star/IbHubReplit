import { describe, expect, it, vi } from "vitest";
import { applyRetailCatalogResolution, readRetailCatalog, resolveRetailCatalog,
  retailCatalogChoiceQuestion, retailCatalogWineClassQuestion, retailQuestionNeedsCatalog, type RetailCatalogEntry } from "../lib/marketAiRetailCatalog.js";
import { applyRetailScopeConstraints } from "../lib/marketAiRetailScope.js";

const entry = (field: RetailCatalogEntry["field"], value: string, source = "SCANTECH"): RetailCatalogEntry =>
  ({ field, value, source, period: "consolidated" });
const catalog = [entry("regiao", "BORDEAUX"), entry("uva", "CARMÉNÈRE"), entry("doc", "São Émilion")];
describe("Retail physical catalog resolution (offline fixtures)", () => {
  it.each(["Quais são principais vinhos de mesa no ultimo mes?", "Vinho de Mesa é categoria",
    "Quais os principais vinhos finos?", "Vinhos de mesa brancos nacionais"])(
    "does not interpret an analytical wine classification as a name: %s", question => {
      expect(retailQuestionNeedsCatalog(question)).toBe(false);
      expect(resolveRetailCatalog(question, [entry("marca", "MESA"), entry("regiao", "MESA")]))
        .toEqual({ filters: {}, choices: [] });
    });
  it("retains named brands alongside the classification", () => {
    const args: Record<string, any> = { marca: "MESA", fino_mesa: "Vinho Fino" };
    applyRetailScopeConstraints(args, "Vinhos de mesa da marca Mesa");
    expect(args).toMatchObject({ categoria: "VINHO", fino_mesa: "Vinho de Mesa", marca: "MESA" });
    const branded: Record<string, any> = { marca: "Vinho de Mesa" };
    applyRetailScopeConstraints(branded, "Marca: Vinho de Mesa");
    expect(branded.fino_mesa).toBeUndefined();
    expect(resolveRetailCatalog("Marca: MESA", [entry("marca", "MESA")]).filters.marca).toBe("MESA");
  });
  it("recovers the original monthly question from a legacy clarification loop", () => {
    const recovered = retailCatalogWineClassQuestion({ question: "Vinho de Mesa é categoria" },
      "Vinho de Mesa é categoria", [
        { role: "user", content: "Quais os principais vinhos de mesa no último mês?" },
        { role: "assistant", content: "Não identifiquei MESA..." },
        { role: "user", content: "Vinho de Mesa é categoria" },
      ]);
    expect(recovered).toContain("último mês");
    expect(recovered).toContain("classificação: Vinho de Mesa");
    expect(retailCatalogWineClassQuestion({ question: "Vinhos de Mesa" }, "Marca: MESA", [])).toBeUndefined();
  });
  it("discovers named clauses without forcing catalog reads on generic rankings or metric continuations", () => {
    for (const question of ["SKUs de Bordeaux", "Quais marcas de Carménère?", "E Bordeaux?"]) {
      expect(retailQuestionNeedsCatalog(question)).toBe(true);
    }
    for (const question of ["Quais os SKUs?", "Quais os vinhos mais vendidos?", "E por faturamento?",
      "SKUs da região Bordeaux", "Qual o preço médio do produto ALFA?", "Apenas importados"]) {
      expect(retailQuestionNeedsCatalog(question)).toBe(false);
    }
  });
  it("resolves an untyped region without a list of known wine regions", () => {
    expect(resolveRetailCatalog("Quais SKUs de Bordeaux?", catalog).filters).toEqual({ regiao: "BORDEAUX" });
    expect(resolveRetailCatalog("SKUs de Região Inventada", [entry("regiao", "Região Inventada")]).filters)
      .toEqual({ regiao: "Região Inventada" });
  });
  it("verifies orthographic aliases against actual spellings", () => {
    expect(resolveRetailCatalog("SKUs de carmenere", catalog).filters).toEqual({ uva: "CARMÉNÈRE" });
    expect(resolveRetailCatalog("SKUs de SAO-EMILION", catalog).filters).toEqual({ doc: "São Émilion" });
    expect(resolveRetailCatalog("SKUs de Burgundy", [entry("regiao", "BOURGOGNE")]).clarification)
      .toContain("Não identifiquei");
  });
  it("uses reviewed aliases only when their physical targets are present, retaining collisions", () => {
    expect(resolveRetailCatalog("SKUs de CYT", [entry("marca", "Concha y Toro")]).filters)
      .toEqual({ marca: "Concha y Toro" });
    expect(resolveRetailCatalog("SKUs de CYT", []).unmatched).toBe(true);
    const conflict = resolveRetailCatalog("SKUs de CYT", [
      entry("marca", "Concha y Toro"), entry("regiao", "CYT")]);
    expect(conflict.choices.map(choice => choice.field).sort()).toEqual(["marca", "regiao"]);
    // Fixture-only reviewed aliases are checked against physical targets too.
    const aliases = [{ alias: "Grape alias", field: "uva" as const, value: "CARMÉNÈRE" }];
    expect(resolveRetailCatalog("SKUs de Grape alias", catalog, {}, [], aliases).filters)
      .toEqual({ uva: "CARMÉNÈRE" });
    expect(resolveRetailCatalog("SKUs de Grape alias", [], {}, [], aliases).unmatched).toBe(true);
  });
  it("requires a free choice across brand, region and DOC, including different suppliers", () => {
    const result = resolveRetailCatalog("SKUs de Bordeaux", [...catalog,
      entry("marca", "Bordeaux", "VAREJO"), entry("doc", "BORDEAUX")]);
    expect(result.filters).toEqual({});
    expect(result.choices.map(choice => choice.field).sort()).toEqual(["doc", "marca", "regiao"]);
    expect(result.clarification).toContain("não consome crédito");
  });
  it("does not count repeated values in one dimension as an ambiguity", () => {
    expect(resolveRetailCatalog("SKUs de Bordeaux", [...catalog, entry("regiao", "Bordeaux", "VAREJO")])
      .filters).toEqual({ regiao: "BORDEAUX" });
  });
  it("explicit syntax wins even when absent from the requested physical column", () => {
    const args: Record<string, any> = {};
    const question = "SKUs da região Bordeaux";
    applyRetailScopeConstraints(args, question);
    const result = resolveRetailCatalog(question, [entry("marca", "BORDEAUX")], args);
    expect(result.clarification).toBeUndefined();
    expect(result.filters).toEqual({ regiao: "BORDEAUX" });
    expect(args.regiao).toBe("BORDEAUX");
  });
  it("does not recognize a substring or split a longer physical name", () => {
    expect(resolveRetailCatalog("SKUs de Bordeauxville", catalog).filters).toEqual({});
    expect(resolveRetailCatalog("SKUs de São Émilion", [...catalog, entry("marca", "Émilion")])
      .filters).toEqual({ doc: "São Émilion" });
  });
  it("unknown values clarify without claiming products do not exist", () => {
    const result = resolveRetailCatalog("SKUs de Atlântida", []);
    expect(result.clarification).toContain("não prova ausência do produto");
    expect(result.choices).toContainEqual({ field: "regiao", value: "ATLANTIDA" });
    expect(resolveRetailCatalog("SKUs de Portugal", [], {}, ["PORTUGAL"]).clarification).toBeUndefined();
  });
  it("does not guess grape components or translate geography from general knowledge", () => {
    expect(resolveRetailCatalog("SKUs de Cabernet", [entry("uva", "CABERNET / MERLOT")]).filters).toEqual({});
    expect(resolveRetailCatalog("SKUs de Shiraz", [entry("uva", "SYRAH")]).filters).toEqual({});
  });
  it("repairs wrong model fields before planning without removing independent filters", () => {
    const args = { marca: "Bordeaux", descricao: "Bordeaux", regiao: "old", pais_origem: "FRANCA", tipo: "VINHO TINTO" };
    applyRetailCatalogResolution(args, resolveRetailCatalog("SKUs de Bordeaux", catalog));
    expect(args).toEqual({ regiao: "BORDEAUX", pais_origem: "FRANCA", tipo: "VINHO TINTO" });
    const aliasGuess = { marca: "Concha y Toro", descricao: "Concha y Toro" };
    applyRetailCatalogResolution(aliasGuess, resolveRetailCatalog("SKUs de CYT", [entry("regiao", "CYT")]));
    expect(aliasGuess).toEqual({ regiao: "CYT" });
  });
  it("accepts only an unambiguous offered field and keeps the original scope", () => {
    const pending = { question: "SKUs de Bordeaux até R$ 80; em 10/2026",
      choices: [{ field: "regiao" as const, value: "BORDEAUX" }, { field: "doc" as const, value: "BORDEAUX" }] };
    expect(retailCatalogChoiceQuestion(pending, "Região: Bordeaux"))
      .toBe(`${pending.question}; Região: BORDEAUX`);
    expect(retailCatalogChoiceQuestion(pending, "sim")).toBeUndefined();
    expect(retailCatalogChoiceQuestion(pending, "Marca")).toBeUndefined();
  });
});

/** Simulated PostgREST, with no credentials, provider calls or credit operations. */
function fixtureDb(rows: Array<Record<string, any>>, fail = false) {
  const reads: any[] = [];
  return { reads, from: (table: string) => {
    const filters: Record<string, any> = {};
    let range = [0, 1000];
    const chain: any = {
      select: (columns: string) => { reads.push({ table, columns, filters }); return chain; },
      eq: (key: string, value: any) => { filters[key.replaceAll('"', "")] = value; return chain; },
      in: (key: string, value: any) => { filters[key] = value; return chain; },
      order: () => chain,
      range: (start: number, end: number) => { range = [start, end + 1]; return chain; },
      abortSignal: () => chain,
      then: (resolve: any) => Promise.resolve({ error: fail ? new Error("fixture read failure") : null,
        data: rows.filter(row => Object.entries(filters).every(([key, value]) =>
          Array.isArray(value) ? value.includes(row[key]) : value === row[key])).slice(...range) }).then(resolve),
    };
    return chain;
  } };
}
describe("Retail catalog source and period boundaries", () => {
  it("projects only physical fields, pages every supplier, ignores descriptions and placeholders", async () => {
    const db = fixtureDb([
      ...Array.from({ length: 1001 }, (_, id) => ({ id, FONTE: "SCANTECH", REGIAO: "OUTROS", MARCA: "ALFA",
        "DESCRICAO COMPLETA": "BORDEAUX CARMENERE" })),
      { id: 1002, FONTE: "SCANTECH", REGIAO: "BORDEAUX", UVA: null },
      { id: 1003, FONTE: "VAREJO", DOC: "BORDEAUX" },
    ]);
    const entries = await readRetailCatalog(db, { source: "consolidated", period: null });
    expect(entries).toHaveLength(3);
    expect(entries.some(entry => entry.field === "uva")).toBe(false);
    expect(db.reads).toHaveLength(3);
    expect(db.reads.every(read => !read.columns.includes("DESCRICAO") && !read.columns.includes("PRECO"))).toBe(true);
    expect(resolveRetailCatalog("SKUs de Bordeaux", entries).choices).toHaveLength(2);
  });
  it("uses only the selected month and source spellings (no historical enrichment)", async () => {
    const db = fixtureDb([
      { ANO: 2026, "MÊS": "SETEMBRO", REGIAO: "BORDEAUX", "Marca SKU": "ALFA" },
      { ANO: 2026, "MÊS": "OUTUBRO", DOC: "BORDEAUX", "Marca SKU": "BETA" },
      { ANO: 2025, "MÊS": "OUTUBRO", UVA: "BORDEAUX" },
    ]);
    const entries = await readRetailCatalog(db, { source: "monthly",
      period: { year: 2026, month: 10, labels: ["OUTUBRO"] } });
    expect(resolveRetailCatalog("SKUs de Bordeaux", entries).filters).toEqual({ doc: "BORDEAUX" });
    expect(entries.every(entry => entry.source === "MENSAL" && entry.period === "2026-10")).toBe(true);
    expect(db.reads).toHaveLength(1);
  });
  it("reads catalog values only from the requested YTD JAN-NOV snapshot", async () => {
    const db = fixtureDb([
      { ANO: 2026, "MÊS": "JAN-NOV", DATA: "2026-11-01", REGIAO: "YTD REGION", "Marca SKU": "YTD BRAND" },
      { ANO: 2026, "MÊS": "OUTUBRO", DATA: "202610", DOC: "MONTHLY ONLY" },
      { ANO: 2025, "MÊS": "JAN-NOV", DATA: "2025-11-01", UVA: "OLD YTD" },
    ]);
    const entries = await readRetailCatalog(db, { source: "ytd", period: null,
      ytdPeriod: { year: 2026, label: "JAN-NOV", data: "2026-11-01" } });
    expect(resolveRetailCatalog("SKUs de YTD Region", entries).filters).toEqual({ regiao: "YTD REGION" });
    expect(entries.every(entry => entry.source === "YTD" && entry.period === "JAN-NOV/2026")).toBe(true);
    expect(db.reads).toHaveLength(1);
  });
  it("does not consult another period when the selected month is absent", async () => {
    const db = fixtureDb([]);
    expect(await readRetailCatalog(db, { source: "monthly", period: null })).toEqual([]);
    expect(db.reads).toEqual([]);
  });
  it("propagates failed reads instead of allowing a guessed classification", async () => {
    await expect(readRetailCatalog(fixtureDb([], true), { source: "consolidated", period: null }))
      .rejects.toThrow("retail_catalog_unavailable");
  });
  it("does not accept a partially read second supplier", async () => {
    const db = fixtureDb([{ FONTE: "SCANTECH", REGIAO: "BORDEAUX" }]);
    const original = db.from;
    db.from = vi.fn((table: string) => db.reads.length ? fixtureDb([], true).from(table) : original(table));
    await expect(readRetailCatalog(db, { source: "consolidated", period: null })).rejects.toThrow();
  });
});
