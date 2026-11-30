import { describe, expect, it, vi } from "vitest";
import { queryIndependentRetailSources, RETAIL_PRODUCT_SOURCE_POLICY, type RetailSourceAttempt } from "../lib/marketAiRetailSources.js";
import { createMarketAiExecutionPlan } from "../lib/marketAiPaidTurn.js";

describe("Retail independent source execution, single ranked presentation", () => {
  it("queries both physical source values, records stable outcomes and renders once", async () => {
    const attempts: RetailSourceAttempt[] = [];
    const query = vi.fn(async (args: Record<string, any>) => ({
      status: "data" as const,
      rows: [{ FONTE: args._retailSource, "CODIGO BARRA": "7890000000001", price: args._retailSource === "VAREJO" ? 200 : 100 }],
    }));
    const render = vi.fn(rows => `R$ ${rows.map((row: any) => row.price).join("; R$ ")}`);
    const result = await queryIndependentRetailSources({ _retailSourceAttempts: attempts }, query, "EMPTY", render);
    expect(query.mock.calls.map(([args]) => args._retailSource)).toEqual(["SCANTECH", "VAREJO"]);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][0]).toHaveLength(2);
    expect(attempts.map(attempt => [attempt.label, attempt.status, attempt.result_count]))
      .toEqual([["Conjunto A", "data", 1], ["Conjunto B", "data", 1]]);
    expect(result).not.toMatch(/SCANTECH|VAREJO|FONTE/);
  });
  it("times out and aborts just the stalled source, retaining the valid one", async () => {
    const attempts: RetailSourceAttempt[] = [];
    let stalledSignal: AbortSignal | undefined;
    const result = await queryIndependentRetailSources({ _retailSourceAttempts: attempts }, async args => {
      if (args._retailSource === "SCANTECH") {
        stalledSignal = args._retailSignal;
        return new Promise(() => {});
      }
      return { status: "data", rows: [{ "CODIGO BARRA": "7890000000001" }] };
    }, "EMPTY", () => "Preço R$ 100", 5);
    expect(stalledSignal?.aborted).toBe(true);
    expect(result).toContain("R$ 100");
    expect(result).toContain("Conjunto A: indisponível por falha técnica");
    expect(result.indexOf("Resultado parcial")).toBeLessThan(result.indexOf("Preço R$ 100"));
    expect(result).not.toMatch(/FALHA NA CONSULTA|Nenhum crédito|SCANTECH|VAREJO/);
    expect(attempts.map(attempt => attempt.status)).toEqual(["technical_failure", "data"]);
  });
  it("never interprets a thrown provider error as data or leaks its internal message", async () => {
    const render = vi.fn();
    const result = await queryIndependentRetailSources({}, async () => {
      throw new Error("SCANTECH internal provider details");
    }, "EMPTY", render);
    expect(result).toMatch(/^⚠️ FALHA NA CONSULTA/);
    expect(result).not.toMatch(/SCANTECH|provider details/);
    expect(render).not.toHaveBeenCalled();
  });
  it("returns a plain empty result, never calls render, when both sources are empty", async () => {
    const render = vi.fn();
    expect(await queryIndependentRetailSources({}, async () => ({ status: "empty" }), "EMPTY", render)).toBe("EMPTY");
    expect(render).not.toHaveBeenCalled();
  });
  it("runs YTD product searches only against YTD and labels the cumulative period", async () => {
    const attempts: RetailSourceAttempt[] = [];
    const query = vi.fn(async (args: Record<string, any>) => ({
      status: "data" as const, rows: [{ FONTE: args._retailSource, price: 100 }],
    }));
    const result = await queryIndependentRetailSources({ _retailYtdRows: [{ FONTE: "YTD" }],
      _retailSourceAttempts: attempts }, query, "EMPTY", rows => `R$ ${rows[0].price}`);
    expect(query.mock.calls.map(([args]) => args._retailSource)).toEqual(["YTD"]);
    expect(result).toContain("fonte acumulada JAN-NOV");
    expect(result).not.toContain("consolidado");
    expect(attempts.map(attempt => attempt.label)).toEqual(["YTD JAN-NOV"]);
  });
  it("hashes the actual single-ranking policy only for Retail, without weakening other modes", () => {
    const plan = createMarketAiExecutionPlan({ tableName: "market_brasil_retail", mode: "retail",
      question: "Top produtos por volume", execution: { required_blocks: ["1:search_retail_products"], tool_args: [{ tool: "search_retail_products" }] } });
    expect(plan.execution).toMatchObject({ product_source_policy: RETAIL_PRODUCT_SOURCE_POLICY });
    expect(plan.canonical_payload).toContain("single_ranking_separate_records");
    expect(createMarketAiExecutionPlan({ tableName: "market_global", mode: "global", question: "ranking",
      execution: { required_blocks: ["1:test"] } }).canonical_payload).not.toContain("product_source_policy");
    expect(createMarketAiExecutionPlan({ tableName: "market_brasil_retail", mode: "retail", question: "marcas",
      execution: { required_blocks: ["1:get_retail_stats"], tool_args: [{ tool: "get_retail_stats", group_by: "marca" }] } })
      .canonical_payload).not.toContain("product_source_policy");
  });
  it("binds a YTD product plan to the YTD-only source policy", () => {
    const plan = createMarketAiExecutionPlan({ tableName: "market_brasil_retail", mode: "retail",
      question: "SKUs no acumulado YTD", execution: {
        retail_data_policy: { preferred: "ytd" },
        required_blocks: ["1:search_retail_products"], tool_args: [{ tool: "search_retail_products" }],
      } });
    expect(plan.execution).toMatchObject({
      product_source_policy: { sources: ["YTD"], availability: "ytd_only", merge_periods: false },
    });
  });
});
