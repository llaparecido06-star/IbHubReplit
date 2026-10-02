import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  new URL("../../../../supabase/migrations/v191_exp_argentina_aggregates_numeric_locale.sql", import.meta.url),
  "utf8",
);

describe("Argentina aggregate numeric compatibility", () => {
  it("uses the locale-aware parser for FOB and C9L, including eligibility", () => {
    expect(sql).toContain('public._mkt_num("U$S FOB"::text) AS fob');
    expect(sql).toContain('public._mkt_num("C9L"::text) AS cx9l');
    expect(sql).toContain('WHERE public._mkt_num("U$S FOB"::text) > 0');
    expect(sql).not.toMatch(/TRIM\("(?:U\$S FOB|C9L)"::text\)[\s\S]{0,30}::numeric/);
  });

  it("retains year, month and product bounds and weighted price", () => {
    expect(sql).toContain('public._mg_int("ANO"::text) >= p_ano_corte');
    expect(sql).toContain('public._mg_int("ANO"::text) <= p_ano_fim');
    expect(sql).toContain('public._mkt_mes("Data"::text) >= p_mes_min');
    expect(sql).toContain('public._mkt_mes("Data"::text) <= p_mes_max');
    expect(sql).toContain('TRIM("TIPO"::text) = ANY(p_produtos)');
    expect(sql).toContain("tf / NULLIF(tv, 0)");
  });

  it("preserves published output, signature, and existing roles without PUBLIC access", () => {
    expect(sql).toContain("total_entities bigint");
    expect(sql).toContain("market_avg_price numeric");
    expect(sql).toContain("total_fob numeric");
    expect(sql).toContain("p_country_val text DEFAULT NULL");
    expect(sql).toContain("SET search_path = pg_catalog, public");
    expect(sql).toContain(") FROM PUBLIC;");
    expect(sql).toContain(") TO anon, authenticated, service_role;");
  });

  it("validates real source formats without rewriting financial rows", () => {
    expect(sql).toContain("public._mkt_num('3.100,00') <> 3100");
    expect(sql).not.toMatch(/(?:UPDATE|DELETE FROM|INSERT INTO)\s+(?:public\.)?"EXP_ARGENTINA"/i);
    expect(sql.trim()).toMatch(/COMMIT;$/);
  });
});