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
const globalSql = readFileSync(
  new URL("../../../../supabase/migrations/v161_market_ai_global_shares_and_direction.sql", import.meta.url),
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
      if (tableName === "market_brasil_imports" || tableName === "market_global" || !FILTERED_RPC_DIMENSIONS[tableName]) continue;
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

  it("matches Global share dimensions and direction scope to the canonical migration", () => {
    expect(FILTERED_RPC_DIMENSIONS.market_global).toEqual([
      "pais_origem", "pais_base", "categoria_hts", "codigo_hts",
    ]);
    expect(FILTERED_RPC_MONTH_TABLES.has("market_global")).toBe(true);
    expect(globalSql).toContain("DROP FUNCTION %s");
    expect(globalSql).toContain("CREATE FUNCTION market_global_filtered(");
    expect(globalSql).toMatch(/WHEN 'categoria_hts' THEN 'DESCRICAO HTS'/);
    expect(globalSql).toMatch(/WHEN 'codigo_hts'\s+THEN 'Código HTS'/);
    expect(globalSql).toMatch(/upper\("IMP\/EXP"::text\) = upper\(\$5\)/);
  });

  it("applies an inclusive row-level FOB/CX9L price range before aggregation in Global", () => {
    expect(globalSql).toContain("CREATE FUNCTION market_ai_exact_trade_price_range(");
    expect(globalSql).toContain("'market_global','market_global','FOB','_mg_num','FOB US$','CX9L'");
    expect(globalSql).toContain('"categoria_hts":"DESCRICAO HTS","codigo_hts":"Código HTS"');
    expect(globalSql).toMatch(/AND %8\$s >= \$5 AND %8\$s <= \$6/);
    expect(globalSql).toMatch(/AND \(%10\$s\)/);
    expect(globalSql).toMatch(/SELECT ent,SUM\(amount\) AS amount,SUM\(cx\) AS cx FROM base GROUP BY ent/);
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