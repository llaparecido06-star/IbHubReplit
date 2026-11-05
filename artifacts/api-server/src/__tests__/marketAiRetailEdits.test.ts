import { describe, expect, it } from "vitest";
import { deduplicateRetailCalls, materializeRetailEdit, retailScopeEdit } from "../lib/marketAiRetailEdits.js";
import { selectRetailTemporalSource } from "../lib/marketAiRetailMonthly.js";

const previous = {
  mode: "retail", table_name: "market_brasil_retail",
  execution: { retail_data_policy: { preferred: "monthly", period: { year: 2026, month: 10 }, fallback: "none" },
    tool_args: [{ tool: "search_retail_products", categoria: "ESPUMANTE", limit: 50,
      order_by: "volume_desc", pais_origem: "BRASIL", uva: "MOSCATO", tam_garrafa: 750 }] },
};
describe("Retail bounded field edits", () => {
  it("retains a verified brand Mesa and still-wine filter during a class-only correction", () => {
    const base = structuredClone(previous) as any;
    base.execution.tool_args[0] = { ...base.execution.tool_args[0], categoria: "VINHO",
      marca: "MESA", vinho_tranquilo: true, fino_mesa: "Vinho Fino" };
    expect(materializeRetailEdit("Vinho de Mesa é categoria", base)?.calls[0])
      .toEqual({ ...base.execution.tool_args[0], fino_mesa: "Vinho de Mesa" });
  });
  it.each(["tipo branco", "cor: branco", "brancos", "50 ranking",
    "por valor", "nacionais", "750ml"])("inherits the monthly period for %s", question => {
    expect(selectRetailTemporalSource(question, previous)).toMatchObject({ source: "monthly", year: 2026, month: 10 });
    expect(materializeRetailEdit(question, previous)?.calls).toHaveLength(1);
  });
  it("edits only color, keeping all frozen filters and metric without mutating the previous plan", () => {
    const original = structuredClone(previous);
    const edited = materializeRetailEdit("tipo branco", previous)!;
    expect(edited.calls[0]).toEqual({ ...previous.execution.tool_args[0], tipo: "BRANCO" });
    expect(previous).toEqual(original);
  });
  it("treats a pasted result label as a quantity edit, not a hidden dimension change", () => {
    expect(materializeRetailEdit("Resultado: Ranking por segmentos · 20", previous)).toBeNull();
  });
  it.each(["Ultimo mes", "Latest month", "Last month", "Último mes disponible", "Dernier mois", "Ultimo mese"])(
    "reselects the latest month instead of inheriting the older month: %s", question => {
      expect(selectRetailTemporalSource(question, previous)).toMatchObject({
        source: "monthly", year: undefined, month: undefined,
      });
    });
  it.each(["Vinhos Castelo Branco", "top 50 espumantes mais vendidos no ultimo mes", "nova consulta",
    "marcas de outros países", "50% de participação", "tipo branco e rosé"])("does not mistake a full or ambiguous question for a bounded edit: %s", q => {
    expect(retailScopeEdit(q)).toBeNull();
  });
  it("collapses only equivalent prefixes, keeping distinct scopes and composite dimensions", () => {
    const calls = [
      { tool: "get_retail_stats", group_by: "segmento", top_n: 15 },
      { top_n: 50, group_by: "segmento", tool: "get_retail_stats" },
      { tool: "get_retail_stats", group_by: "marca", top_n: 15 },
      { tool: "get_retail_stats", group_by: "segmento", top_n: 15, pais_origem: "BRASIL" },
    ];
    expect(deduplicateRetailCalls(calls)).toEqual([
      { tool: "get_retail_stats", group_by: "segmento", top_n: 50 }, calls[2], calls[3],
    ]);
    expect(calls[0].top_n).toBe(15);
  });
});
