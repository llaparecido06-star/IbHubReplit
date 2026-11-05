import { describe, expect, it } from "vitest";
import { isRetailAlcoholFreeRequest, retailAlcoholFreeLabel, retailAlcoholBrandQuery, normalizeRetailAlcoholEdit } from "../lib/marketAiRetailAlcohol.js";
import { applyRetailScopeConstraints, matchesRetailScope, validateRetailScopeConstraints } from "../lib/marketAiRetailScope.js";
import { retailQuestionNeedsCatalog } from "../lib/marketAiRetailCatalog.js";
import { materializeRetailEdit } from "../lib/marketAiRetailEdits.js";
import { selectRetailTemporalSource } from "../lib/marketAiRetailMonthly.js";

describe("Retail source-proven alcohol-free classification", () => {
  it.each(["ZERO ALCOOL", "BRANCO SEM ALCOOL", "TINTO SEM ALCOOL", "ROSE SEM ÁLCOOL"])(
    "accepts the declared physical classification %s", value => {
      expect(retailAlcoholFreeLabel(value)).toBe(true);
    });
  it.each(["BRUT / EXTRA-BRUT", "SEC / DEMI-SEC", "BAIXO ALCOOL", "BRUT / ZERO ALCOOL", "", "NAO APLICADO"])(
    "does not infer alcohol content from %s", value => {
      expect(retailAlcoholFreeLabel(value)).toBe(false);
    });
  it("does not infer alcohol from a product description or brand", () => {
    expect(matchesRetailScope({ CATEGORIA: "ESPUMANTE", MARCA: "ZERO ALCOOL",
      "DESCRICAO COMPLETA": "ESPUMANTE ZERO ALCOOL", "TIPO ESPUMANTE": "BRUT" }, { sem_alcool: true })).toBe(false);
    expect(isRetailAlcoholFreeRequest("Marca: ZERO ALCOOL")).toBe(false);
  });
  it("avoids a named-entity clarification and a literal style query for zero alcohol", () => {
    const q = "Quais as principais marcas de zero alcool?";
    expect(retailQuestionNeedsCatalog(q)).toBe(false);
    const args: Record<string, any> = { tipo_espumante: "ZERO ALCOOL", marca: "ZERO ALCOOL" };
    applyRetailScopeConstraints(args, q);
    expect(args).toMatchObject({ sem_alcool: true });
    expect(args.marca).toBeUndefined();
    expect(args.tipo_espumante).toBeUndefined();
    expect(args.categoria).toBeUndefined();
  });
  it.each(["Sem alcool", "Ultimo mes Sem alcool", "Zero álcool no ultimo mes"])(
    "retains the frozen metric and scope for %s", question => {
      const previous = { mode: "retail", table_name: "market_brasil_retail", execution: {
        retail_data_policy: { preferred: "monthly", period: { year: 2026, month: 10 } },
        tool_args: [{ tool: "get_retail_stats", group_by: "marca", top_n: 50, rank_by: "volume",
          categoria: "ESPUMANTE", nac_imp: "Nacional" }],
      } };
      expect(materializeRetailEdit(question, previous)?.calls[0])
        .toEqual({ ...previous.execution.tool_args[0], sem_alcool: true });
      expect(selectRetailTemporalSource(question, previous).source).toBe("monthly");
    });
  it.each(["VINHO OUTROS", "VINHO BRANCO", "VINHO TINTO", "VINHO ROSE"])(
    "removes an unrequested model color %s from a fresh alcohol-free question", tipo => {
      const args = { group_by: "marca", tipo, sem_alcool: true };
      const question = "Quais as principais marcas de zero alcool?";
      expect(validateRetailScopeConstraints(question, args)).toContain("retail_scope_mismatch:tipo");
      applyRetailScopeConstraints(args, question);
      expect(args.tipo).toBeUndefined();
      expect(args.sem_alcool).toBe(true);
    });
  it("retains a requested white filter independently of alcohol classification", () => {
    const args: Record<string, any> = { tipo: "VINHO OUTROS" };
    applyRetailScopeConstraints(args, "Quais as principais marcas de vinhos brancos sem alcool?");
    expect(args).toMatchObject({ categoria: "VINHO", tipo: "VINHO BRANCO", sem_alcool: true });
    expect(validateRetailScopeConstraints("Quais as principais marcas de vinhos brancos sem alcool?", args)).toEqual([]);
  });
  it.each(["VINHO BRANCO", "VINHO OUTROS"])(
    "preserves an existing validated color %s when adding only alcohol classification", tipo => {
      const previous = { mode: "retail", table_name: "market_brasil_retail", execution: {
        tool_args: [{ tool: "get_retail_stats", group_by: "marca", top_n: 15, categoria: "VINHO", tipo }],
      } };
      const call = materializeRetailEdit("Sem alcool", previous)?.calls[0];
      expect(call).toMatchObject({ tipo, sem_alcool: true });
      expect(validateRetailScopeConstraints("Sem alcool", call!)).toEqual([]);
    });
  it("does not remove an explicitly selected OUTROS classification", () => {
    const args = { tipo: "VINHO OUTROS" };
    applyRetailScopeConstraints(args, "Quais marcas de zero alcool com tipo OUTROS?");
    expect(args.tipo).toBe("VINHO OUTROS");
  });
  it.each([
    "Quais as principais marcas de zero alcool?",
    "Quais são as principais marcas de zero álcool no último mês?",
    "Mostre as principais marcas sem álcool nos últimos 24 meses",
    "Principais marcas de sem alcool em 10/2026",
  ])("materializes a complete brand scope without model interpretation: %s", question => {
    expect(retailAlcoholBrandQuery(question)).toEqual({ tool: "get_retail_stats", group_by: "marca",
      top_n: 15, rank_by: "value", sem_alcool: true });
  });
  it.each([
    "Quais as principais marcas de zero alcool do Chile?",
    "Quais as principais marcas de espumantes brancos zero alcool?",
    "Quais as principais marcas de zero alcool abaixo de 50 reais?",
    "Quais as principais marcas de zero alcool da região X?",
  ])("does not silently discard an extra qualifier: %s", question => {
    expect(retailAlcoholBrandQuery(question)).toBeNull();
  });
  it("preserves explicit ranking size and metric in the closed grammar", () => {
    expect(retailAlcoholBrandQuery("Top 30 marcas de zero alcool por volume"))
      .toMatchObject({ top_n: 30, rank_by: "volume", sem_alcool: true });
  });
  it("rejects the full legacy unsolicited scope, not only one incorrect field", () => {
    expect(validateRetailScopeConstraints("Quais as principais marcas de zero alcool?", {
      group_by: "marca", result_kind: "ranking", top_n: 15, rank_by: "value",
      sem_alcool: true, categoria: "ESPUMANTE", tipo_espumante: "BRUT", fino_mesa: "Mesa",
    })).toEqual(expect.arrayContaining([
      "retail_scope_mismatch:categoria", "retail_scope_mismatch:tipo_espumante", "retail_scope_mismatch:fino_mesa",
    ]));
  });
  it.each(["ulltimo mes somente sem alcool", "Ultimo mês apenas zero álcool", "Somente sem alcool no ultimo mes"])(
    "recognizes the complete bounded correction %s", question => {
      expect(normalizeRetailAlcoholEdit(question)).toBe("Ultimo mes sem alcool");
      expect(selectRetailTemporalSource(question).source).toBe("monthly");
    });
  it("does not correct commercial names or discard an unrecognized qualifier", () => {
    expect(normalizeRetailAlcoholEdit("Marca: Ulltimo sem alcool")).toBeNull();
    expect(normalizeRetailAlcoholEdit("ulltimo mes somente sem alcool do Chile")).toBeNull();
  });
  it("rebuilds a new edit from the proven original question, not the legacy filters or fabricated split", () => {
    const root = "Quais as principais marcas de zero alcool?";
    const bad = { tool: "get_retail_stats", group_by: "marca", top_n: 15, sem_alcool: true,
      categoria: "ESPUMANTE", fino_mesa: "Mesa", tipo_espumante: "BRUT" };
    const previous = { mode: "retail", table_name: "market_brasil_retail",
      question: "ulltimo mes somente sem alcool", execution: {
        tool_args: [{ ...bad, nac_imp: "Nacional" }, { ...bad, nac_imp: "Importado" }],
      } };
    const frozen = structuredClone(previous);
    const result = materializeRetailEdit("ulltimo mes somente sem alcool", previous, [
      { role: "user", content: root }, { role: "assistant", content: "old check" },
      { role: "user", content: "Alterar pesquisa" },
      { role: "user", content: "ulltimo mes somente sem alcool" },
    ]);
    expect(result?.calls).toEqual([{ tool: "get_retail_stats", group_by: "marca", top_n: 15,
      rank_by: "value", sem_alcool: true, result_kind: "ranking" }]);
    expect(previous).toEqual(frozen);
  });
  it("does not erase legitimate white/national filters from a qualified original question", () => {
    const call = { tool: "get_retail_stats", group_by: "marca", top_n: 15,
      categoria: "VINHO", tipo: "VINHO BRANCO", nac_imp: "Nacional" };
    const previous = { mode: "retail", table_name: "market_brasil_retail",
      question: "Quais marcas de vinhos brancos nacionais?", execution: { tool_args: [call] } };
    expect(materializeRetailEdit("ulltimo mes somente sem alcool", previous)?.calls)
      .toEqual([{ ...call, sem_alcool: true }]);
  });
});
