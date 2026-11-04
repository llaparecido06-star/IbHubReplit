import { describe, expect, it } from "vitest";
import { applyRetailScopeConstraints, inheritRetailScope, matchesRetailScope, retailHasExplicitVolume, previousRetailScopePlan, validateRetailScopeConstraints, validateRetailScopeExecution } from "../lib/marketAiRetailScope.js";

describe("Retail wine color and scope double check", () => {
  it.each([["brancos", "BRANCO"], ["tintos", "TINTO"], ["rosés", "ROSE"]])(
    "materializes %s independently of a wrong model type", (word, color) => {
      const args = { tipo: "VINHO", marca: "ALFA", pais_origem: "CHILE" };
      const question = `Quais são os vinhos ${word} mais vendidos?`;
      expect(validateRetailScopeConstraints(question, args)).toContain("retail_scope_mismatch:tipo");
      applyRetailScopeConstraints(args, question);
      expect(args).toMatchObject({ tipo: `VINHO ${color}`, categoria: "VINHO", marca: "ALFA", pais_origem: "CHILE" });
      expect(validateRetailScopeConstraints(question, args)).toEqual([]);
    },
  );
  it.each(["BRANCO", "VINHO BRANCO", "BRANCO SECO", "BRANCO SUAVE", "BRANCO DEMI SEC"])(
    "accepts physical color variant %s without using the description", type => {
      expect(matchesRetailScope(row({ TIPO: type, "DESCRICAO COMPLETA": "PRODUTO ALFA" }),
        { tipo: "VINHO BRANCO", categoria: "VINHO" })).toBe(true);
    },
  );
  it.each(["VINHO TINTO", "ROSE", "BRANCO E TINTO", "OUTROS", "", null])(
    "never infers white from product text for type %s", type => {
      expect(matchesRetailScope(row({ TIPO: type, "DESCRICAO COMPLETA": "VINHO BRANCO ALFA" }),
        { tipo: "VINHO BRANCO", categoria: "VINHO" })).toBe(false);
    },
  );
  it("separates wine and sparkling even when their color matches", () => {
    expect(matchesRetailScope(row({ CATEGORIA: "ESPUMANTE", TIPO: "BRANCO BRUT",
      "DESCRICAO COMPLETA": "ESPUMANTE ALFA" }), { categoria: "VINHO", tipo: "VINHO BRANCO" })).toBe(false);
  });
  it("does not classify a commercial name as color", () => {
    const args = { marca: "Castelo Branco" };
    applyRetailScopeConstraints(args, "Quais são os SKUs de Castelo Branco?");
    expect(args).toEqual({ marca: "Castelo Branco" });
    applyRetailScopeConstraints(args, "Quais os vinhos da empresa Castelo Branco mais vendidos?");
    expect(args).toEqual({ marca: "Castelo Branco" });
  });
  it("detects lost color, changed price, and changed commercial scope after execution", () => {
    const plan = { tipo: "VINHO BRANCO", marca: "ALFA", preco_max: 100 };
    expect(validateRetailScopeExecution(plan, { ...plan, _retailPeriod: "09/2026" })).toEqual([]);
    expect(validateRetailScopeExecution(plan, { tipo: "VINHO TINTO", marca: "BETA", preco_max: 200 }))
      .toEqual(expect.arrayContaining(["retail_execution_mismatch:tipo", "retail_execution_mismatch:marca", "retail_execution_mismatch:preco_max"]));
  });
});

const row = (extra: Record<string, unknown> = {}) => ({
  "PRECO RETAIL": "305,50", "TAM. EMBALAGEM": "750", "SEG PRECO RETAIL": "J",
  "FINO / MESA": "Vinho Fino", "NAC / IMP": "Nacional", "PAIS DE ORIGEM": "BRASIL",
  CATEGORIA: "VINHO", TIPO: "VINHO TINTO", "DESCRICAO COMPLETA": "VINHO TINTO EXEMPLO 750ML",
  ...extra,
});

describe("Retail authoritative price and category scope", () => {
  it.each([300,301,305])("keeps the exact lower bound %s instead of segment J", min => {
    const args = { segmento: "J", preco_max: 299 } as Record<string, any>;
    applyRetailScopeConstraints(args, `Marcas de vinhos finos tranquilos a partir de R$${min}, apenas garrafas 750ml`);
    expect(args).toMatchObject({ preco_min: min, categoria: "VINHO", fino_mesa: "Vinho Fino", vinho_tranquilo: true, tam_garrafa: 750 });
    expect(args).not.toHaveProperty("segmento");
    expect(args).not.toHaveProperty("preco_max");
    expect(matchesRetailScope(row({ "PRECO RETAIL": 29.39 }), args)).toBe(false);
    expect(matchesRetailScope(row(), args)).toBe(true);
  });
  it.each(["300,50", "300.50"])("parses decimal money %s", value => {
    const args: Record<string, any> = {};
    applyRetailScopeConstraints(args, `A partir de R$${value}`);
    expect(args.preco_min).toBe(300.5);
  });
  it("numeric intervals override contradictory model and letter filters", () => {
    const args: Record<string, any> = { segmento: "C", preco_min: 0, preco_max: 300 };
    applyRetailScopeConstraints(args, "vinhos no segmento C entre 50 e 64,99");
    expect(args).toMatchObject({ preco_min: 50, preco_max: 64.99 });
    expect(args).not.toHaveProperty("segmento");
  });
  it("handles punctuation immediately after decimal bounds", () => {
    const args = {};
    applyRetailScopeConstraints(args, "vinhos entre 75 e 99,99, apenas 750ml");
    expect(args).toMatchObject({ preco_min: 75, preco_max: 99.99 });
  });
  it("does not interpret source decimals as thousands when enforcing bounds", () => {
    expect(matchesRetailScope(row({ "PRECO RETAIL": "1.234" }), { preco_min: 300 })).toBe(false);
    expect(matchesRetailScope(row({ "TAM. EMBALAGEM": "750.000" }), { tam_garrafa: 750 })).toBe(true);
  });
  it("upper bounds replace the complete inherited interval", () => {
    const args: Record<string, any> = { preco_min: 300, preco_max: 400 };
    applyRetailScopeConstraints(args, "apenas até R$50");
    expect(args.preco_max).toBe(50);
    expect(args).not.toHaveProperty("preco_min");
  });
  it.each(["apenas garrafas 750ml", "até 50 produtos", "até 12 meses"])("does not confuse units with price: %s", q => {
    const args = {};
    applyRetailScopeConstraints(args, q);
    expect(args).not.toHaveProperty("preco_max");
    expect(args).not.toHaveProperty("preco_min");
  });
  it("applies exclusive price operators", () => {
    const args = {};
    applyRetailScopeConstraints(args, "acima de R$305,50");
    expect(matchesRetailScope(row(), args)).toBe(false);
    expect(matchesRetailScope(row({ "PRECO RETAIL": 306 }), args)).toBe(true);
  });
  it("checks segment-only and bottle-size constraints on source rows", () => {
    expect(matchesRetailScope(row(), { segmento: "J", tam_garrafa: 750 })).toBe(true);
    expect(matchesRetailScope(row({ "SEG PRECO RETAIL": "C" }), { segmento: "J" })).toBe(false);
    expect(matchesRetailScope(row({ "TAM. EMBALAGEM": "1500" }), { tam_garrafa: 750 })).toBe(false);
  });
  it("rejects cocktails and sparkling wine without company-specific rules", () => {
    const args = {};
    applyRetailScopeConstraints(args, "apenas vinho tranquilo fino, jurupinga não é vinho");
    expect(matchesRetailScope(row(), args)).toBe(true);
    expect(matchesRetailScope(row({ TIPO: "OUTROS", "DESCRICAO COMPLETA": "COQUETEL EXEMPLO" }), args)).toBe(false);
    expect(matchesRetailScope(row({ CATEGORIA: "ESPUMANTE", TIPO: "ESPUMANTE" }), args)).toBe(false);
    expect(matchesRetailScope(row({ "FINO / MESA": "Mesa" }), args)).toBe(false);
  });
  it("an explicit new category replaces a conflicting model category", () => {
    const args = { categoria: "VINHO", vinho_tranquilo: true, fino_mesa: "Vinho Fino" };
    applyRetailScopeConstraints(args, "apenas espumantes");
    expect(args).toEqual({ categoria: "ESPUMANTE" });
  });
  it("honors a user-declared non-wine exclusion even when source metadata is wrong", () => {
    const args = {};
    applyRetailScopeConstraints(args, "apenas vinho tranquilo fino, produto exemplo não é vinho");
    expect(matchesRetailScope(row({ MARCA: "PRODUTO EXEMPLO", TIPO: "VINHO BRANCO" }), args)).toBe(false);
    expect(args).toMatchObject({ exclude_entities: ["PRODUTO EXEMPLO"] });
  });
  it("maintains the scope while changing from brands to items", () => {
    const previous = { mode: "retail", table_name: "market_brasil_retail", execution: { tool_args: [{
      tool: "get_retail_stats", group_by: "marca", preco_min: 75, preco_max: 99.99,
      nac_imp: "Nacional", categoria: "VINHO", fino_mesa: "Vinho Fino", tam_garrafa: 750,
      rank_by: "volume",
    }] } };
    const call = inheritRetailScope("get_retail_stats", { group_by: "marca" }, "quais os itens?", previous);
    expect(call.name).toBe("search_retail_products");
    expect(call.args).toMatchObject({ preco_min: 75, preco_max: 99.99, nac_imp: "Nacional", tam_garrafa: 750, order_by: "volume_desc" });
    expect(call.args).not.toHaveProperty("group_by");
    expect(call.preserveOrder).toBe(true);
  });
  it("does not inherit another base or an unrelated new question", () => {
    const previous = { mode: "standard", table_name: "market_brasil_imports", execution: { tool_args: [{ preco_min: 300 }] } };
    expect(inheritRetailScope("get_retail_stats", {}, "apenas nacionais", previous).args).toEqual({});
    expect(inheritRetailScope("get_retail_stats", {}, "Marcas da Itália", { ...previous, mode: "retail", table_name: "market_brasil_retail" }).args).toEqual({});
  });
  it("recovers explicit filters from an old question without rewriting its paid execution", () => {
    const previous = { mode: "retail", table_name: "market_brasil_retail", plan_hash: "unchanged",
      question: "vinhos finos tranquilos nacionais entre 75 e 99,99, garrafas 750ml",
      execution: { tool_args: [{ tool: "get_retail_stats", group_by: "marca", segmento: "G" }] } };
    const snapshot = JSON.stringify(previous);
    const call = inheritRetailScope("get_retail_stats", {}, "quais os itens?", previous);
    expect(call.args).toMatchObject({ preco_min: 75, preco_max: 99.99, nac_imp: "Nacional", tam_garrafa: 750, categoria: "VINHO" });
    expect(call.args).not.toHaveProperty("segmento");
    expect(JSON.stringify(previous)).toBe(snapshot);
  });
  it("uses a valid empty-search scope until a newer paid turn supersedes it", () => {
    const paid = { plan_hash: "paid" };
    const empty = { plan_hash: "empty", mode: "retail", table_name: "market_brasil_retail" };
    const filters = { _lastMarketAiExecutionPlan: paid, _marketAiValidationReceipts: [
      { charged: true }, { charged: false, plan_hash: "empty", retail_scope_plan: empty },
    ] };
    expect(previousRetailScopePlan(filters)).toBe(empty);
    filters._marketAiValidationReceipts.push({ charged: true });
    expect(previousRetailScopePlan(filters)).toBe(paid);
  });
  it("does not choose an arbitrary scope from a multi-block comparison", () => {
    const previous = { mode: "retail", table_name: "market_brasil_retail", execution: { tool_args: [
      { pais_origem: "ESPANHA", nac_imp: "Nacional" }, { pais_origem: "ESPANHA", nac_imp: "Importado" },
    ] } };
    expect(inheritRetailScope("get_retail_stats", {}, "quais os itens?", previous).args).toMatchObject({ pais_origem: "ESPANHA" });
    expect(inheritRetailScope("get_retail_stats", {}, "quais os itens?", previous).args).not.toHaveProperty("nac_imp");
  });
  it("distinguishes package size from an explicit volume ordering", () => {
    expect(retailHasExplicitVolume("apenas garrafas de 750ml")).toBe(false);
    expect(retailHasExplicitVolume("por quantidade de garrafas de 750ml")).toBe(true);
  });
  it("uses Gran Reserva as a description filter and keeps the requested grouping", () => {
    const args: Record<string, any> = { segmento: "Gran Reserva", group_by: "fabricante" };
    applyRetailScopeConstraints(args, "quais as marcas Gran Reserva?");
    expect(args).toMatchObject({ descricao: "Gran Reserva", group_by: "marca", result_kind: "ranking" });
    expect(args).not.toHaveProperty("segmento");
    expect(matchesRetailScope(row({ "DESCRICAO COMPLETA": "VINHO EXEMPLO GRAN RESERVA 750ML" }), args)).toBe(true);
    expect(matchesRetailScope(row(), args)).toBe(false);
    expect(matchesRetailScope(row(), { segmento: "Gran Reserva" })).toBe(false);
  });
  it("recovers a legacy designation for a new follow-up without mutating its historical hash", () => {
    const previous = {
      mode: "retail", table_name: "market_brasil_retail", plan_hash: "historical",
      question: "quais as marcas Gran Reserva?",
      execution: { tool_args: [{ tool: "query_retail_stats", group_by: "marca", segmento: "Gran Reserva", rank_by: "volume" }] },
    };
    const before = JSON.stringify(previous);
    const next = inheritRetailScope("get_retail_stats", {}, "apenas Chile", previous);
    expect(next).toMatchObject({ name: "get_retail_stats", args: {
      descricao: "Gran Reserva", group_by: "marca", result_kind: "ranking", rank_by: "volume",
    } });
    expect(next.args).not.toHaveProperty("segmento");
    expect(JSON.stringify(previous)).toBe(before);
  });
  it("keeps explicit mean-price questions distinct from brand-ranking requests", () => {
    const args = {};
    applyRetailScopeConstraints(args, "Qual o preço médio do vinho Gran Reserva?");
    expect(args).toMatchObject({ descricao: "Gran Reserva", result_kind: "price" });
  });
});
