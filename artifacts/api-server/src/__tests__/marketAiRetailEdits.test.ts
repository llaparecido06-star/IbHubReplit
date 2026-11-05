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
  it.each(["E os fabricantes?", "Por fabricante", "E as empresas?", "And the manufacturers?",
    "Y los fabricantes?", "Et les fabricants?", "E i produttori?"])(
    "changes only grouping and preserves the complete validated scope: %s", question => {
      const call = { tool: "get_retail_stats", group_by: "marca", result_kind: "ranking",
        top_n: 50, rank_by: "volume", sem_alcool: true, categoria: "VINHO", tipo: "VINHO BRANCO",
        fino_mesa: "Vinho Fino", nac_imp: "Importado", pais_origem: "CHILE", preco_min: 50, tam_garrafa: 750 };
      const base = { ...previous, execution: { ...previous.execution, tool_args: [call] } };
      const frozen = structuredClone(base);
      expect(materializeRetailEdit(question, base)?.calls).toEqual([{ ...call, group_by: "fabricante" }]);
      expect(selectRetailTemporalSource(question, base)).toMatchObject({ source: "monthly", year: 2026, month: 10 });
      expect(base).toEqual(frozen);
    });
  it("changes manufacturers back to brands without touching the existing restrictions", () => {
    const call = { tool: "get_retail_stats", group_by: "fabricante", sem_alcool: true, top_n: 15 };
    const base = { ...previous, execution: { ...previous.execution, tool_args: [call] } };
    expect(materializeRetailEdit("E as marcas?", base)?.calls).toEqual([{ ...call, group_by: "marca" }]);
  });
  it("does not discard explicit qualifiers or convert a product-price tool into an aggregate", () => {
    expect(retailScopeEdit("E os fabricantes nacionais?")).toBeNull();
    expect(materializeRetailEdit("E os fabricantes?", previous)).toBeNull();
  });
  it("recovers the original scope when a legacy group-only answer added restrictions", () => {
    const call = { tool: "get_retail_stats", group_by: "fabricante", result_kind: "ranking",
      top_n: 15, rank_by: "value", sem_alcool: true, categoria: "VINHO", nac_imp: "Nacional", fino_mesa: "Vinho Fino" };
    const base = { ...previous, question: "E os fabricantes?",
      execution: { ...previous.execution, tool_args: [call] } };
    const frozen = structuredClone(base);
    const result = materializeRetailEdit("E os fabricantes?", base, [
      { role: "user", content: "Quais as principais marcas de zero alcool do ultimo mes?" },
      { role: "user", content: "Confirmar e consultar (1 crédito)" },
      { role: "user", content: "E os fabricantes?" },
      { role: "user", content: "Confirmar e consultar (1 crédito)" },
    ]);
    expect(result?.calls).toEqual([{ tool: "get_retail_stats", group_by: "fabricante",
      result_kind: "ranking", rank_by: "value", top_n: 15, sem_alcool: true }]);
    expect(base).toEqual(frozen);
  });
  it("does not jump over a qualified question to discard legitimate restrictions", () => {
    const call = { tool: "get_retail_stats", group_by: "fabricante", pais_origem: "CHILE" };
    const base = { ...previous, question: "E os fabricantes?",
      execution: { ...previous.execution, tool_args: [call] } };
    expect(materializeRetailEdit("E as marcas?", base, [
      { role: "user", content: "Quais as principais marcas de zero alcool do ultimo mes?" },
      { role: "user", content: "Quais marcas do Chile?" },
      { role: "user", content: "E os fabricantes?" },
    ])?.calls).toEqual([{ ...call, group_by: "marca" }]);
  });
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
