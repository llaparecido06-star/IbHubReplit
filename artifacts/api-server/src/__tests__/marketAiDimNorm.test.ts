/**
 * marketAiDimNorm.test.ts
 *
 * Unit tests for normalizeDimForTable — the dimension name normalisation helper
 * used by queryDedicatedTimeSeries, get_filtered_data, and get_trending inside
 * the IA de Mercado feature.
 *
 * These tests guard against a class of silent regression where the AI sends
 * dimension="marca" and the RPC receives the wrong column name:
 *   - "marca"    → should become "rotulo"   (MARCA COMPLETA, the wine label the
 *                  consumer sees) for market_brasil_imports
 *   - "produtor" → should become "marca"    (MARCA RELATORIO, the exporting
 *                  company) for market_brasil_imports
 *   - All other tables must NOT be redirected (pass-through).
 *
 * No Supabase connection or HTTP server is required.
 */

import { describe, it, expect } from "vitest";
import { normalizeDimForTable } from "../lib/marketAiRouter.js";

// ── market_brasil_imports redirects ──────────────────────────────────────────

describe("normalizeDimForTable — market_brasil_imports", () => {
  const TABLE = "market_brasil_imports";

  it('maps "marca" → "rotulo" (MARCA COMPLETA = wine label visible to consumer)', () => {
    expect(normalizeDimForTable("marca", TABLE)).toBe("rotulo");
  });

  it('maps "produtor" → "marca" (MARCA RELATORIO = exporter/producer company)', () => {
    expect(normalizeDimForTable("produtor", TABLE)).toBe("marca");
  });

  it('leaves "rotulo" unchanged (already the physical column name)', () => {
    expect(normalizeDimForTable("rotulo", TABLE)).toBe("rotulo");
  });

  it('leaves "distribuidor" unchanged', () => {
    expect(normalizeDimForTable("distribuidor", TABLE)).toBe("distribuidor");
  });

  it('leaves "tipo" unchanged', () => {
    expect(normalizeDimForTable("tipo", TABLE)).toBe("tipo");
  });

  it('leaves "pais_origem" unchanged', () => {
    expect(normalizeDimForTable("pais_origem", TABLE)).toBe("pais_origem");
  });

  it('leaves "segmento" unchanged', () => {
    expect(normalizeDimForTable("segmento", TABLE)).toBe("segmento");
  });

  it('leaves "uva" unchanged', () => {
    expect(normalizeDimForTable("uva", TABLE)).toBe("uva");
  });

  it('leaves "regiao" unchanged', () => {
    expect(normalizeDimForTable("regiao", TABLE)).toBe("regiao");
  });
});

// ── Other tables must NOT redirect ───────────────────────────────────────────

describe("normalizeDimForTable — other tables pass through unchanged", () => {
  const OTHER_TABLES = [
    "EXP_BRASIL",
    "EXP_ARGENTINA",
    "EXP_CHILE",
    "EXP_URUGUAI",
    "IMP_COLOMBIA",
    "IMP_EQUADOR",
    "IMP_MEXICO",
    "IMP_PANAMA",
    "IMP_PERU",
    "IMP_REPDOMINICANA",
    "wine_imports",
    "market_global",
  ];

  for (const table of OTHER_TABLES) {
    it(`"marca" is NOT redirected for table "${table}"`, () => {
      expect(normalizeDimForTable("marca", table)).toBe("marca");
    });

    it(`"produtor" is NOT redirected for table "${table}"`, () => {
      expect(normalizeDimForTable("produtor", table)).toBe("produtor");
    });
  }
});

// ── Edge cases ───────────────────────────────────────────────────────────────

describe("normalizeDimForTable — edge cases", () => {
  it("handles an empty string dimension without throwing", () => {
    expect(normalizeDimForTable("", "market_brasil_imports")).toBe("");
  });

  it("handles an unknown table without throwing (pass-through)", () => {
    expect(normalizeDimForTable("marca", "unknown_table")).toBe("marca");
  });

  it("is case-sensitive — uppercase MARCA is NOT redirected for brasil_imports", () => {
    // The AI always sends lowercase; uppercase would be a usage error, not a
    // redirect target. Verify we don't accidentally match it.
    expect(normalizeDimForTable("MARCA", "market_brasil_imports")).toBe("MARCA");
  });
});
