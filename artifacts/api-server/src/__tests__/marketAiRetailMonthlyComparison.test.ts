import { describe, expect, it } from "vitest";
import { createRetailMonthlyContext, retailComparisonPeriods, selectRetailTemporalSource } from "../lib/marketAiRetailMonthly.js";
import { compareRetailMonthlyPrices } from "../lib/marketAiRetailMonthlyComparison.js";
import { RetailRowQuery } from "../lib/retailRowQuery.js";

const row = (month = "SETEMBRO", price: unknown = 100, extra = {}) => ({
  ANO: 2026, "MÊS": month, "Código Barras SKU": "7890000000001",
  "Nome SKU": "VINHO ALFA TINTO 750ML", "Marca SKU": "ALFA", EMPRESA: "EMPRESA",
  CATEGORIA: "VINHO", TIPO: "TINTO", ORIGEM: "BRASIL", "NACIONAL / IMPORTADO": "NACIONAL",
  FORMATO_EMBALAGEM: "GARRAFA", "TAM. EMBALAGEM (ML)": 750, "PREÇO": price,
  GARRAFAS: 10, LITROS: 7.5, CX9L: .83, FATURAMENTO: 1000, ...extra,
});
async function compare(rows: any[], args = {}, question = "Compare setembro e outubro de 2026") {
  const tables: string[] = [];
  const ctx = await createRetailMonthlyContext({ from: (table: string) => {
    tables.push(table);
    if (table !== "market_ai_brasil_retail_mensal") throw new Error("Historical read forbidden");
    return new RetailRowQuery(rows);
  } }, question);
  try {
    const answer = await ctx.execute(args, 1, async a => compareRetailMonthlyPrices(a));
    return { answer, tables, policy: ctx.policy, attempts: ctx.attempts };
  } finally { ctx.close(); }
}

describe("Retail own-month matched prices, isolated fixtures only", () => {
  it.each(["Compare setembro e outubro de 2026", "Compare 09/2026 e 10/2026",
    "Compare 2026-10 e 2026-09", "Compare September and October 2026"])("materializes the two periods: %s", q => {
    expect(retailComparisonPeriods(q)).toEqual([{ year: 2026, month: 9 }, { year: 2026, month: 10 }]);
    expect(selectRetailTemporalSource(q)).toMatchObject({ source: "monthly", comparison: true });
  });
  it("retains each year, orders chronologically, rejects repeated or underspecified periods", () => {
    expect(retailComparisonPeriods("dezembro de 2025 e janeiro de 2026"))
      .toEqual([{year:2025,month:12},{year:2026,month:1}]);
    expect(retailComparisonPeriods("09/2026 e 09/2026")).toEqual([]);
    expect(retailComparisonPeriods("setembro e outubro")).toEqual([]);
  });
  it("inherits the frozen pair for a continuation, not for a fresh question", () => {
    const previous = { execution: { retail_data_policy: { preferred: "monthly",
      comparison_periods: [{year:2026,month:9},{year:2026,month:10}] } } };
    expect(selectRetailTemporalSource("E da marca ALFA?", previous)).toMatchObject({comparison:true,comparisonPeriods:previous.execution.retail_data_policy.comparison_periods});
    expect(selectRetailTemporalSource("Quais produtos da marca BETA?", previous).comparison).toBe(false);
  });
  it("computes exact paired price change and never reads consolidated metrics", async () => {
    const rows = [row(), row("OUTUBRO", 120, { GARRAFAS: 999, FATURAMENTO: 999999 })];
    const original = structuredClone(rows);
    const result = await compare(rows);
    expect(result.answer).toContain("R$ 100,00 → 10/2026: R$ 120,00");
    expect(result.answer).toContain("+20,00 R$ (+20,00%)");
    expect(result.answer).not.toContain("999999");
    expect(result.answer).toContain("não variação de preço nem de vendas");
    expect(result.policy.fallback).toBe("none");
    expect(result.attempts).toHaveLength(2);
    expect(rows).toEqual(original);
    expect(new Set(result.tables)).toEqual(new Set(["market_ai_brasil_retail_mensal"]));
  });
  it.each([
    [{"Marca SKU":"OUTRA"}, "identidade comercial"],
    [{"Nome SKU":"OUTRO VINHO"}, "identidade comercial"],
    [{"Marca SKU":""}, "identidade comercial"],
    [{"TAM. EMBALAGEM (ML)":375}, "embalagem"],
    [{FORMATO_EMBALAGEM:"PACK"}, "embalagem"],
    [{FORMATO_EMBALAGEM:""}, "embalagem"],
    [{FONTE:"OUTRA FONTE"}, "proveniência"],
    [{REGIAO:"OUTRA REGIAO"}, "classificação"],
    [{"PREÇO":0}, "inválida"],
  ])("excludes incompatible evidence without inventing a price pair: %j", async (extra, reason) => {
    const { answer } = await compare([row(), row("OUTUBRO", 120, extra)]);
    expect(answer).toContain("0 pares comparáveis");
    expect(answer).toContain(reason);
    expect(answer).not.toContain("R$ 100,00");
  });
  it("checks duplicate siblings even when a brand filter would hide the conflict", async () => {
    const {answer} = await compare([row(),row("SETEMBRO",90,{"Marca SKU":"BETA"}),row("OUTUBRO",120)], {marca:"ALFA"});
    expect(answer).toContain("múltiplas observações");
    expect(answer).not.toContain("R$ 100,00");
  });
  it("keeps invalid observations visible in a filtered cohort without comparing fabricated metrics", async () => {
    const {answer} = await compare([row("SETEMBRO","inválido"),row("OUTUBRO",120)],{marca:"ALFA"});
    expect(answer).toContain("1 códigos candidatos");
    expect(answer).toContain("observação mensal inválida");
    expect(answer).not.toContain("R$ 1,00");
  });
  it("rejects GTIN-14 packaging even when its digits or displayed format appear plausible", async () => {
    const code = {"Código Barras SKU":"12345678901231"};
    const {answer} = await compare([row("SETEMBRO",100,code),row("OUTUBRO",120,code)]);
    expect(answer).toContain("unidade de preço não comprovadamente compatível");
    expect(answer).not.toContain("R$ 120,00");
  });
  it("preserves physical month aliases, excludes other months and never deduplicates alias siblings", async () => {
    const result = await compare([row("09"),row("October",120),row("NOVEMBRO",999)]);
    expect(result.answer).toContain("+20,00 R$ (+20,00%)");
    expect(result.answer).not.toContain("999");
    const conflicting = await compare([row("09"),row("SETEMBRO"),row("10",120)]);
    expect(conflicting.answer).toContain("múltiplas observações");
  });
  it("reports missing matches and cohort membership changes separately from price changes", async () => {
    const {answer} = await compare([row(), row("OUTUBRO", 120),
      row("OUTUBRO", 50, {"Código Barras SKU":"7890000000002"}),
      row("SETEMBRO", 70, {"Código Barras SKU":"7890000000003"})], {preco_max:110});
    expect(answer).toContain("fora do recorte em um dos meses");
    expect(answer).toContain("sem observação em 09/2026");
    expect(answer).toContain("sem observação em 10/2026");
    expect(answer).not.toContain("variação de preço:");
  });
  it("preserves grouped classifications and warns that they cannot be split", async () => {
    const extra = {"TIPO ESPUMANTE":"BRUT / EXTRA-BRUT", CATEGORIA:"ESPUMANTE", TIPO:"BRANCO"};
    const {answer} = await compare([row("SETEMBRO",100,extra),row("OUTUBRO",90,extra)], {tipo_espumante:"BRUT"});
    expect(answer).toContain("BRUT / EXTRA-BRUT");
    expect(answer).toContain("estilos não podem ser separados");
    expect(answer).toContain("-10,00 R$ (-10,00%)");
  });
  it("does not borrow a missing month or manufacture a series from the consolidated base", async () => {
    const result = await compare([row()]);
    expect(result.answer).toMatch(/^ℹ️ NÃO ENCONTRADO NA BASE/);
    expect(result.answer).toContain("séries mensais próprias");
    expect(result.tables).not.toContain("market_brasil_retail");
    const refusal = await compare([row()], {}, "Compare o consolidado de 24 meses com outubro de 2026");
    expect(refusal.tables).toEqual([]);
  });
  it("limits the display, not the evaluated matching cohort", async () => {
    const {answer} = await compare([row(),row("OUTUBRO",100),
      row("SETEMBRO",200,{"Código Barras SKU":"7890000000002"}),
      row("OUTUBRO",200,{"Código Barras SKU":"7890000000002"})],{limit:1});
    expect(answer).toContain("Exibidos 1 de 2 pares");
    expect(answer).toContain("0,00 R$ (0,00%)");
  });
});
