import { describe, it, expect } from "vitest";
import { applyRetailScopeConstraints, inheritRetailScope, matchesRetailScope,
  validateRetailScopeConstraints, validateRetailScopeExecution } from "../lib/marketAiRetailScope.js";
import { normalizeMonthlyRetailRows } from "../lib/marketAiRetailMonthly.js";

describe("standardized Retail dimension contract", () => {
  it.each([
    ["Principais regiões dos vinhos franceses", "regiao"],
    ["Ranking de DOCs", "doc"], ["Quais são as principais uvas?", "uva"],
    ["Principais estilos de espumantes", "tipo_espumante"],
    ["Principais formatos de embalagem", "formato_embalagem"],
    ["Principais empresas", "fabricante"],
  ])("protects the dimension for %s", (question, group) => {
    const args: any = { group_by: "segmento" };
    applyRetailScopeConstraints(args, question);
    expect(args.group_by).toBe(group);
    expect(validateRetailScopeConstraints(question, args)).toEqual([]);
  });
  it.each([
    ["SKUs da região de Bordeaux", "regiao", "BORDEAUX"],
    ["Marcas da DOC Chablis", "doc", "CHABLIS"],
    ["Vinhos da uva Malbec entre R$50 e R$100", "uva", "MALBEC"],
    ["Produtos no formato de embalagem BAG IN BOX", "formato_embalagem", "BAG IN BOX"],
  ])("uses typed syntax, not a price band for %s", (question, key, value) => {
    const args: any = { group_by: "marca", marca: value, segmento: value };
    applyRetailScopeConstraints(args, question);
    expect(args[key]).toBe(value);
    expect(args.segmento).toBeUndefined();
    expect(args.marca).toBeUndefined();
  });
  it("never infers region/DOC from a commercial name and respects accent/case", () => {
    const row = { "PRECO RETAIL": 70, REGIAO: "BORGONHA", DOC: "CHABLIS",
      "DESCRICAO COMPLETA": "VINHO BORDEAUX", MARCA: "BORDEAUX" };
    expect(matchesRetailScope(row, { regiao: "BORDEAUX" })).toBe(false);
    expect(matchesRetailScope(row, { doc: "Chablis" })).toBe(true);
    expect(matchesRetailScope({ ...row, REGIAO: "DÃO" }, { regiao: "dao" })).toBe(true);
    expect(matchesRetailScope({ ...row, REGIAO: undefined }, { regiao: "BORDEAUX" })).toBe(false);
  });
  it("retains all dimensions on a metric continuation and checks both dispatch boundaries", () => {
    const scope = { regiao: "BORDEAUX", doc: "MEDOC", uva: "MERLOT",
      formato_embalagem: "MAGNUM", tipo_espumante: "BRUT" };
    const previous = { mode: "retail", table_name: "market_brasil_retail",
      execution: { tool_args: [{ tool: "search_retail_products", ...scope, order_by: "volume_desc" }] } };
    expect(inheritRetailScope("get_retail_stats", {}, "E por volume?", previous).args).toMatchObject(scope);
    expect(validateRetailScopeExecution(scope, { ...scope, regiao: undefined })).toContain("retail_execution_mismatch:regiao");
  });
  it("keeps monthly physical dimensions and grouped style labels without borrowing history", () => {
    const raw = { ANO: 2026, "MÊS": "OUTUBRO", "Código Barras SKU": "1234567890123",
      "Nome SKU": "FIXTURE", "TAM. EMBALAGEM (ML)": "750", "PREÇO": "70",
      GARRAFAS: "10", LITROS: "7.5", CX9L: "0.833", FATURAMENTO: "700",
      REGIAO: "PIEMONTE", DOC: "ASTI", UVA: "MOSCATO",
      "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT", FORMATO_EMBALAGEM: "GARRAFA PADRAO (750ML)" };
    const rows = normalizeMonthlyRetailRows([raw], { year: 2026, month: 10, labels: ["OUTUBRO"] });
    expect(rows[0]).toMatchObject({ REGIAO: "PIEMONTE", DOC: "ASTI", UVA: "MOSCATO",
      "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT", "FORMATO EMBALAGEM": "GARRAFA PADRAO (750ML)" });
    expect(matchesRetailScope(rows[0], { tipo_espumante: "BRUT" })).toBe(true);
    expect(matchesRetailScope(rows[0], { tipo_espumante: "NATURE" })).toBe(false);
  });
});
