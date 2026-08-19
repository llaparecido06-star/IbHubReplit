import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEDICATED_FILTERED_RPC,
  FILTERED_RPC_DIMENSIONS,
  FILTERED_RPC_MONTH_TABLES,
} from "../lib/marketAiRouter.js";

const dedicatedSql = readFileSync(
  new URL("../../../ibhub/supabase/v145_filtered_rpcs_numeric_fix.sql", import.meta.url),
  "utf8",
);
const brasilSql = readFileSync(
  new URL("../../../../supabase/migrations/v152_brasil_imports_dmap_importador.sql", import.meta.url),
  "utf8",
);

function sorted(values: Iterable<string>): string[] {
  return [...values].sort();
}

function dedicatedSqlDimensions(tableName: string): string[] {
  const rpcName = DEDICATED_FILTERED_RPC[tableName];
  const rowStart = dedicatedSql.indexOf(`('${rpcName}', '${tableName}'`);
  expect(rowStart, `missing SQL wrapper row for ${tableName}`).toBeGreaterThan(-1);
  const jsonStart = dedicatedSql.indexOf("'{", rowStart);
  const jsonEnd = dedicatedSql.indexOf("'::jsonb", jsonStart);
  expect(jsonStart).toBeGreaterThan(rowStart);
  expect(jsonEnd).toBeGreaterThan(jsonStart);
  return Object.keys(JSON.parse(dedicatedSql.slice(jsonStart + 1, jsonEnd)));
}

describe("filtered RPC executable-dimension contract", () => {
  it("matches every dedicated-country map to the SQL function definition", () => {
    for (const tableName of Object.keys(DEDICATED_FILTERED_RPC)) {
      if (tableName === "market_brasil_imports" || !FILTERED_RPC_DIMENSIONS[tableName]) continue;
      expect(sorted(FILTERED_RPC_DIMENSIONS[tableName] ?? []))
        .toEqual(sorted(dedicatedSqlDimensions(tableName)));
    }
  });

  it("matches the Brazil import map to the latest SQL migration", () => {
    const match = brasilSql.match(/dmap jsonb := '(\{[\s\S]*?\})'::jsonb;/);
    expect(match, "missing Brazil dmap JSON").not.toBeNull();
    const sqlDimensions = Object.keys(JSON.parse(match![1]));
    expect(sorted(FILTERED_RPC_DIMENSIONS.market_brasil_imports))
      .toEqual(sorted(sqlDimensions));
  });

  it("does not claim month support for the Argentine wrapper that passes NULL", () => {
    const rowStart = dedicatedSql.indexOf(
      `('${DEDICATED_FILTERED_RPC.EXP_ARGENTINA}', 'EXP_ARGENTINA'`,
    );
    const rowEnd = dedicatedSql.indexOf("::jsonb)", rowStart);
    expect(dedicatedSql.slice(rowStart, rowEnd)).toMatch(/'ANO', NULL,/);
    expect(FILTERED_RPC_MONTH_TABLES.has("EXP_ARGENTINA")).toBe(false);
  });
});