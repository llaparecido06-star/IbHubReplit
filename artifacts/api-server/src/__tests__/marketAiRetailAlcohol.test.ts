import { describe, expect, it } from "vitest";
import { isRetailAlcoholFreeRequest, retailAlcoholFreeLabel } from "../lib/marketAiRetailAlcohol.js";
import { applyRetailScopeConstraints, matchesRetailScope } from "../lib/marketAiRetailScope.js";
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
});
