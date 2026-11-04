import { describe, expect, it } from "vitest";
import { explicitRetailCategory, retailBeverageCategory, retailCategoryQueryPattern } from "../lib/marketAiRetailCategories.js";
import { applyRetailScopeConstraints, matchesRetailScope, validateRetailScopeConstraints } from "../lib/marketAiRetailScope.js";

describe("Independent Retail beverage categories", () => {
  it.each([
    ["ESPUMANTE", "ESPUMANTE ALFA BRUT", "ESPUMANTE"],
    ["ESPUMANTE", "ESPUMANTE ALFA FILTRADO 660ML", "FILTRADO"],
    ["VINHO", "FILTRADO DOCE ALFA", "FILTRADO"],
    ["ESPUMANTE", "SIDRA ALFA", "SIDRA"],
    ["SIDRA", "SIDRA ALFA", "SIDRA"],
    ["ESPUMANTE", "FRISANTE ALFA", "FRISANTE"],
  ])("separates %s / %s without modifying the source", (category, description, expected) => {
    const row = { CATEGORIA: category, "DESCRICAO COMPLETA": description };
    const original = structuredClone(row);
    expect(retailBeverageCategory(row)).toBe(expected);
    expect(matchesRetailScope(row, { categoria: "ESPUMANTE" })).toBe(expected === "ESPUMANTE");
    expect(matchesRetailScope(row, { categoria: expected })).toBe(true);
    expect(row).toEqual(original);
  });
  it("uses physical classification fields, never brand as a beverage classifier", () => {
    expect(retailBeverageCategory({ CATEGORIA: "ESPUMANTE", MARCA: "SIDRA", "FINO / MESA": "ESPUMANTE" })).toBe("ESPUMANTE");
    expect(retailBeverageCategory({ CATEGORIA: "ESPUMANTE", "FINO / MESA": "SIDRA" })).toBe("SIDRA");
    expect(retailBeverageCategory({ CATEGORIA: "ESPUMANTE", TIPO: "FILTRADO DOCE" })).toBe("FILTRADO");
  });
  it("does not invent a category for a conflicting or absent identity", () => {
    const row = { CATEGORIA: "SIDRA", "DESCRICAO COMPLETA": "FILTRADO ALFA" };
    expect(retailBeverageCategory(row)).toBeUndefined();
    expect(matchesRetailScope(row, { categoria: "SIDRA" })).toBe(false);
    expect(matchesRetailScope(row, { categoria: "FILTRADO" })).toBe(false);
    expect(retailBeverageCategory({})).toBeUndefined();
  });
  it("does not confuse unfiltered wine with the filtrado beverage category", () => {
    expect(retailBeverageCategory({ CATEGORIA: "VINHO", "DESCRICAO COMPLETA": "VINHO NAO FILTRADO ALFA" })).toBe("VINHO");
    expect(explicitRetailCategory("Quais os vinhos não filtrados?")).toBeUndefined();
  });
  it.each(["sidras", "filtrados"])("overrides a wrong model category for %s and clears inherited wine-only scope", word => {
    const args: Record<string, any> = { categoria: "ESPUMANTE", tipo: "VINHO BRANCO", fino_mesa: "Vinho Fino", marca: "ALFA", preco_max: 100 };
    const question = `E os ${word}?`;
    expect(validateRetailScopeConstraints(question, args)).toContain("retail_scope_mismatch:categoria");
    applyRetailScopeConstraints(args, question);
    expect(args).toMatchObject({ categoria: word === "sidras" ? "SIDRA" : "FILTRADO", marca: "ALFA", preco_max: 100 });
    expect(args.tipo).toBeUndefined();
    expect(args.fino_mesa).toBeUndefined();
    expect(validateRetailScopeConstraints(question, args)).toEqual([]);
  });
  it("does not turn exclusion wording into a sidra/filtrado request", () => {
    expect(explicitRetailCategory("Espumantes nacionais sem sidra e filtrados")).toBe("ESPUMANTE");
    expect(explicitRetailCategory("Espumantes excluindo os filtrados")).toBe("ESPUMANTE");
    expect(explicitRetailCategory("Comparar espumantes e sidras")).toBeUndefined();
  });
  it("does not apply an exact source category predicate to differently labelled filtrados", () => {
    expect(retailCategoryQueryPattern("ESPUMANTE")).toBe("ESPUMANTE");
    expect(retailCategoryQueryPattern("FILTRADO")).toBeUndefined();
    expect(retailCategoryQueryPattern("SIDRA")).toBeUndefined();
  });
});
