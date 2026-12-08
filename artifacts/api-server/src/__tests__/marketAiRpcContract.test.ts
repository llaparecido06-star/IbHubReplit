import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEDICATED_FILTERED_RPC,
  FILTERED_RPC_DIMENSIONS,
  FILTERED_RPC_MONTH_TABLES,
  listPaisesComDirecoes,
  normalizeMarketDirection,
  resolveTable,
} from "../lib/marketAiRouter.js";
import {
  buildBrasilImportsFilteredRpcParams,
  buildDedicatedTimeSeriesRpcParams,
  buildExactTradeTotalsRpcParams,
  buildExactAggregatePeriodArgs,
  canDisplayAbsoluteMetricsForScope,
  formatMarketEvolutionGrowthLine,
} from "../routes/marketAi.js";

const dedicatedSql = readFileSync(
  new URL("../../../ibhub/supabase/v145_filtered_rpcs_numeric_fix.sql", import.meta.url),
  "utf8",
);
const brasilSql = readFileSync(
  new URL("../../../../supabase/migrations/v163_brasil_imports_ten_filters.sql", import.meta.url),
  "utf8",
).replace('"subregiao":"SUBREGIAO"', '"doc":"DOC"');
const brasilImporterExclusionSql = readFileSync(
  new URL("../../../../supabase/migrations/v223_market_brasil_imports_importer_origin_exclusion.sql", import.meta.url),
  "utf8",
);
const globalBaseSql = readFileSync(
  new URL("../../../../supabase/migrations/v161_market_ai_global_shares_and_direction.sql", import.meta.url),
  "utf8",
);
const globalNormalizationSql = readFileSync(
  new URL("../../../../supabase/migrations/v166_market_ai_global_country_and_cx9l_normalization.sql", import.meta.url),
  "utf8",
);
const globalSql = `${globalBaseSql}\n${globalNormalizationSql}`;
const exactTotalsSql = readFileSync(
  new URL("../../../../supabase/migrations/v186_market_ai_exact_totals_rolling.sql", import.meta.url),
  "utf8",
);
const geoCatalogSql = readFileSync(
  new URL("../../../../supabase/migrations/v165_market_ai_brasil_imports_geo_catalog.sql", import.meta.url),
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

  it("derives separate REGIAO and DOC catalogs and updates all canonical trade RPCs", () => {
    expect(geoCatalogSql).toContain('trim("REGIAO"::text)');
    expect(geoCatalogSql).toContain('trim("DOC"::text)');
    expect(geoCatalogSql).toContain("'regiao', 'doc'");
    expect(geoCatalogSql).toContain('replace(definition, \'"subregiao":"SUBREGIAO"\', \'"doc":"DOC"\')');
    expect(geoCatalogSql).toContain("SELECT refresh_market_ai_brasil_imports_geography_catalog()");
    expect(geoCatalogSql).toContain("AFTER INSERT OR DELETE OR UPDATE OF \"REGIAO\", \"DOC\"");
    expect(geoCatalogSql).toContain("function_count <> 1");
  });

  it("removes every competing Brasil Importação signature before defining one canonical RPC", () => {
    expect(brasilSql).toContain("WHERE proname = 'market_brasil_imports_filtered'");
    expect(brasilSql).toContain("DROP FUNCTION %s");
    expect(brasilSql).toContain("CREATE FUNCTION market_brasil_imports_filtered(");
    expect(brasilSql).toContain("p_preco_min_usd numeric DEFAULT NULL");
    expect(brasilSql).toContain("p_preco_max_usd numeric DEFAULT NULL");
    expect((brasilSql.match(/CREATE FUNCTION market_brasil_imports_filtered/g) ?? [])).toHaveLength(1);
  });

  it("sends only parameter names accepted by the v163 canonical Brasil Importação RPC", () => {
    const params = buildBrasilImportsFilteredRpcParams({
      p_dimension: "marca",
      p_ano_corte: 2025,
      p_ano_fim: 2025,
      p_mes_min: 1,
      p_mes_max: 12,
      p_top_n: 10,
      p_rank_by: "fob",
      p_produtos: ["VINHO"],
      p_filter1_dim: "tipo",
      p_filter1_val: "TINTO",
      p_filter2_dim: "pais_origem",
      p_filter2_val: "PORTUGAL",
      p_filter3_dim: "descricao_ncm",
      p_filter3_val: "VINHOS",
      p_filter4_dim: "segmento",
      p_filter4_val: "C",
      p_filter5_dim: "seg",
      p_filter5_val: "PREMIUM",
      p_filter6_dim: "continente",
      p_filter6_val: "EUROPA",
      p_filter7_dim: "uva",
      p_filter7_val: "CABERNET SAUVIGNON",
      p_filter8_dim: "regiao",
      p_filter8_val: "VALE CENTRAL",
       p_filter9_dim: "doc",
      p_filter9_val: "MAIPO",
      p_filter10_dim: "formato_garrafa",
      p_filter10_val: "750 ML",
    });
    const payloadKeys = Object.keys(params).sort();
    expect(payloadKeys).toEqual([
       "p_ano_corte", "p_ano_fim", "p_dimension", "p_filter10_dim",
       "p_filter10_val", "p_filter1_dim", "p_filter1_val", "p_filter2_dim",
       "p_filter2_val", "p_filter3_dim", "p_filter3_val", "p_filter4_dim",
       "p_filter4_val", "p_filter5_dim", "p_filter5_val", "p_filter6_dim",
       "p_filter6_val", "p_filter7_dim", "p_filter7_val", "p_filter8_dim",
       "p_filter8_val", "p_filter9_dim", "p_filter9_val", "p_mes_max", "p_mes_min", "p_preco_max_usd",
      "p_preco_min_usd", "p_produtos", "p_rank_by", "p_top_n",
    ]);
    for (const key of payloadKeys) {
      expect(brasilSql).toMatch(new RegExp(`\\b${key}\\b`));
    }
  });

  it("adds a whole-importer origin exclusion to the canonical Brasil Importação RPC", () => {
    expect(brasilImporterExclusionSql).toContain("p_exclude_origin text DEFAULT NULL");
    expect(brasilImporterExclusionSql).toContain("NOT EXISTS");
    expect(brasilImporterExclusionSql).toContain('excluded."PAIS ORIGEM"');
    expect(brasilImporterExclusionSql).toContain('excluded."PROVÁVEL DISTRIBUIDOR"');
    expect(brasilImporterExclusionSql).toContain("_market_ai_fold_text(trim($8))");
    expect(brasilImporterExclusionSql).toContain("REVOKE ALL ON FUNCTION public.market_brasil_imports_filtered");
    expect(brasilImporterExclusionSql).toContain("GRANT EXECUTE ON FUNCTION public.market_brasil_imports_filtered");
  });

  it("raises the price-range path to the same ten-filter limit", () => {
    expect(brasilSql).toContain("EXIT WHEN filter_count >= 10;");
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
    expect(globalNormalizationSql).toContain("CREATE OR REPLACE FUNCTION _mg_country_name");
    expect(globalNormalizationSql).toContain("CREATE OR REPLACE FUNCTION _mg_global_cx9l");
    expect(globalNormalizationSql).toContain("fob / cx < 1");
    expect(globalNormalizationSql).toContain("_mg_country_name(%I::text)");
    expect(globalNormalizationSql).toContain('_mg_global_cx9l(("FOB US$")::text, ("CX9L")::text)');
    expect(globalNormalizationSql).toContain("CREATE OR REPLACE FUNCTION market_global_exact_trade_price_range");
    expect(globalNormalizationSql).toContain("CREATE OR REPLACE FUNCTION market_global_exact_trade_totals");
    expect(globalNormalizationSql).toMatch(/market_global_exact_trade_price_range[\s\S]*GROUP BY ent[\s\S]*LIMIT \$7/);
    expect(globalNormalizationSql).toMatch(/market_global_exact_trade_totals[\s\S]*_mg_global_cx9l/);
    expect(globalNormalizationSql.indexOf("SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent"))
      .toBeLessThan(globalNormalizationSql.indexOf("LIMIT $6"));
  });

  it("applies an inclusive row-level FOB/CX9L price range before aggregation in Global", () => {
    expect(globalSql).toContain("CREATE FUNCTION market_ai_exact_trade_price_range(");
    expect(globalSql).toContain("row_number() OVER (ORDER BY aggregate.%11$s DESC)::int");
    expect(globalSql).not.toContain("row_number() na OVER");
    expect(globalSql).toContain("'market_global','market_global','FOB','_mg_num','FOB US$','CX9L'");
    expect(globalSql).toContain('"categoria_hts":"DESCRICAO HTS","codigo_hts":"Código HTS"');
    expect(globalSql).toMatch(/AND %8\$s >= \$5 AND %8\$s <= \$6/);
    expect(globalSql).toMatch(/AND \(%10\$s\)/);
    expect(globalSql).toMatch(/SELECT ent,SUM\(amount\) AS amount,SUM\(cx\) AS cx FROM base GROUP BY ent/);
  });

  it("keeps every canonical Brasil filter available to exact price rankings", () => {
    expect(globalSql).toContain('"descricao_ncm":"DESCRICAO_NCM"');
    expect(globalSql).toContain('"formato_garrafa":"LITRO / GF"');
    expect(globalSql).toContain('"importador":"PROVÁVEL DISTRIBUIDOR"');
    expect(globalSql).toContain('"segmento":"SEG PREÇO FOB / C9L"');
  });

  it("does not claim month support for the Argentine wrapper that passes NULL", () => {
    const rowStart = dedicatedSql.indexOf(
      `('${DEDICATED_FILTERED_RPC.EXP_ARGENTINA}', 'EXP_ARGENTINA'`,
    );
    const rowEnd = dedicatedSql.indexOf("::jsonb)", rowStart);
    expect(dedicatedSql.slice(rowStart, rowEnd)).toMatch(/'ANO', NULL,/);
    expect(FILTERED_RPC_MONTH_TABLES.has("EXP_ARGENTINA")).toBe(false);
  });

  it("uses a source-row aggregate for absolute totals, not rounded ranking averages", () => {
    expect(exactTotalsSql).toContain("CREATE FUNCTION market_ai_exact_trade_totals(");
    expect(exactTotalsSql).toContain("SELECT COALESCE(SUM(fob), 0), COALESCE(SUM(cx), 0)");
    expect(exactTotalsSql).toContain("fob / NULLIF(cx, 0) >= $6");
    expect(exactTotalsSql).toContain("upper(%I::text) = ANY (ARRAY[%s])");
    expect(exactTotalsSql).toContain("market_brasil_imports");
    expect(exactTotalsSql).toContain("market_global");
    expect(exactTotalsSql).toContain("EXP_CHILE");
    expect(exactTotalsSql).toContain("IMP_MEXICO");
    expect(exactTotalsSql).not.toContain("avg_price_c9l");
    expect(exactTotalsSql).toContain("p_rolling_months int DEFAULT NULL");
    expect(exactTotalsSql).toMatch(/EXP_ARGENTINA[\s\S]*'_mkt_mes'[\s\S]*'Data'/);
  });

  it("keeps v164 historical and deploys rolling support only in v186", () => {
    const historical = readFileSync(
      new URL("../../../../supabase/migrations/v164_market_ai_exact_totals.sql", import.meta.url),
      "utf8",
    );
    expect(historical).not.toContain("p_rolling_months");
    expect(exactTotalsSql).toContain("p_rolling_months int DEFAULT NULL");
    expect(exactTotalsSql).toContain("REVOKE ALL ON FUNCTION %s FROM anon");
    expect(exactTotalsSql).toContain("REVOKE ALL ON FUNCTION %s FROM authenticated");
  });

  it("sends an exact-total RPC the same closed scope as a ranking period", () => {
    expect(buildExactTradeTotalsRpcParams(
      "market_brasil_imports",
      { ano: 2025, ano_fim: 2025, mes: 1, mes_fim: 1, preco_min_usd: 50, preco_max_usd: 70 },
      { produtos: ["VINHOS"] } as any,
      [
        { dim: "pais_origem", val: "Portugal" },
        { dim: "tipo", val: "TINTO" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    )).toEqual({
      p_base: "market_brasil_imports",
      p_ano_inicio: 2025,
      p_ano_fim: 2025,
      p_mes_min: 1,
      p_mes_max: 1,
      p_filters: [
        { dim: "pais_origem", val: "Portugal" },
        { dim: "tipo", val: "TINTO" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      p_produtos: ["VINHOS"],
      p_preco_min_usd: 50,
      p_preco_max_usd: 70,
      p_direcao: null,
    });
  });

  it("materializes Argentina YTD and rolling periods against source coverage", () => {
    expect(buildExactAggregatePeriodArgs(
      { ytd: true },
      { anoMax: 2025, ultimoMes: 6 },
    )).toMatchObject({
      ano: 2025,
      ano_fim: 2025,
      mes: 1,
      mes_fim: 6,
    });
    expect(buildExactAggregatePeriodArgs(
      { rolling_months: 12 },
      { anoMax: 2025, ultimoMes: 6 },
    )).toMatchObject({
      ano: 2024,
      ano_fim: 2025,
      mes: 7,
      mes_fim: 6,
      rolling_months: 12,
    });
  });

  it("blocks confidential Argentina actors before the exact-total RPC", () => {
    expect(canDisplayAbsoluteMetricsForScope("tipo", [{ dim: "exportador" }])).toBe(false);
    expect(canDisplayAbsoluteMetricsForScope("tipo", [{ dim: "marca" }])).toBe(false);
    expect(formatMarketEvolutionGrowthLine(
      { total_fob: 100, total_cx9l: 10 },
      { total_fob: 120, total_cx9l: 8 },
      "2024 → 2025",
    )).toContain("valor FOB +20.0%");
  });

  it("preserves Global direction, category, price, and period in exact totals", () => {
    expect(buildExactTradeTotalsRpcParams(
      "market_global",
      { ano: 2024, ano_fim: 2025, mes: 3, mes_fim: 9, preco_min_usd: 25, preco_max_usd: 80 },
      { direcao: "exportacao" } as any,
      [
        { dim: "pais_base", val: "BRASIL" },
        { dim: "categoria_hts", val: "ESPUMANTES" },
      ],
    )).toEqual({
      p_base: "market_global",
      p_ano_inicio: 2024,
      p_ano_fim: 2025,
      p_mes_min: 3,
      p_mes_max: 9,
      p_filters: [
        { dim: "pais_base", val: "BRASIL" },
        { dim: "categoria_hts", val: "ESPUMANTES" },
      ],
      p_produtos: null,
      p_preco_min_usd: 25,
      p_preco_max_usd: 80,
      p_direcao: "EXPORTACAO",
    });
  });

  it("treats a displayed entity as an exact-total scope filter", () => {
    expect(buildExactTradeTotalsRpcParams(
      "IMP_COLOMBIA",
      { ano: 2025 },
      {} as any,
      [{ dim: "pais_origem", val: "FRANÇA" }],
    )).toMatchObject({
      p_base: "IMP_COLOMBIA",
      p_ano_inicio: 2025,
      p_ano_fim: 2025,
      p_filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    });
    expect(buildExactTradeTotalsRpcParams(
      "market_global",
      { ano: 2025 },
      { direcao: "importacao" } as any,
      [{ dim: "pais_origem", val: "FRANÇA" }],
    )).toMatchObject({
      p_base: "market_global",
      p_direcao: "IMPORTACAO",
      p_filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    });
  });

  it("preserves a requested month range in dedicated ranking payloads", () => {
    expect(buildDedicatedTimeSeriesRpcParams("EXP_CHILE", {
      dimension: "tipo",
      ano: 2025,
      mes: 1,
      mesFim: 3,
      topN: 10,
      rankBy: "value",
      filters: [{ dim: "pais_destino", val: "Brasil" }],
    })).toMatchObject({
      p_ano: 2025,
      p_mes: 1,
      p_mes_fim: 3,
      p_filter_dim_1: "pais_destino",
      p_filter_val_1: "Brasil",
    });
  });

  it("preserves a requested month range for Brasil Importação too", () => {
    expect(buildDedicatedTimeSeriesRpcParams("market_brasil_imports", {
      dimension: "tipo",
      ano: 2025,
      mes: 4,
      mesFim: 6,
      topN: 10,
      rankBy: "fob",
      filters: [{ dim: "pais_origem", val: "Portugal" }],
    })).toMatchObject({
      p_ano_corte: 2025,
      p_ano_fim: 2025,
      p_mes_min: 4,
      p_mes_max: 6,
      p_filter1_dim: "pais_origem",
      p_filter1_val: "Portugal",
    });
  });
});

describe("Market AI client country contract", () => {
  it("exposes exactly the bases available in the web wizard, in web order", () => {
    expect(Object.keys(listPaisesComDirecoes())).toEqual([
      "Brasil",
      "Global",
      "Argentina",
      "Chile",
      "Colômbia",
      "Equador",
      "México",
      "Panamá",
      "Peru",
      "Rep. Dominicana",
      "Uruguai",
    ]);
    expect(listPaisesComDirecoes()).toEqual({
      Brasil: ["importacao", "exportacao", "retail", "ideal360"],
      Global: ["importacao"],
      Argentina: ["exportacao"],
      Chile: ["exportacao"],
      "Colômbia": ["importacao"],
      Equador: ["importacao"],
      "México": ["importacao"],
      "Panamá": ["importacao"],
      Peru: ["importacao"],
      "Rep. Dominicana": ["importacao"],
      Uruguai: ["exportacao"],
    });
    expect(listPaisesComDirecoes()).not.toHaveProperty("França");
    expect(listPaisesComDirecoes()).not.toHaveProperty("Itália");
  });

  it("normalizes the client direction labels before resolving a base", () => {
    expect(normalizeMarketDirection("Importação")).toBe("importacao");
    expect(normalizeMarketDirection("Exportações")).toBe("exportacao");
    expect(normalizeMarketDirection("Varejo")).toBe("retail");
    expect(normalizeMarketDirection("IdealBI 360")).toBe("ideal360");
    expect(resolveTable("Brasil", "Preço Retail")).toBe("market_brasil_retail");
    expect(resolveTable("Brasil", "IdealBI 360")).toBe("_ideal360");
    expect(resolveTable("Colômbia", "Importação")).toBe("IMP_COLOMBIA");
  });
});