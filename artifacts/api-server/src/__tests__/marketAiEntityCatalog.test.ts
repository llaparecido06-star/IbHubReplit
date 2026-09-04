import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  applyBrasilImportsEntityCatalog,
  brasilImportsEntitySimilarity,
  normalizeBrasilImportsEntityTerm,
  resolveBrasilImportsEntityFilter,
  type BrasilImportsEntityCatalogTerm,
} from "../lib/marketAiEntityCatalog.js";

const terms: BrasilImportsEntityCatalogTerm[] = [
  { dimension: "pais_origem", display_value: "ITALIA", normalized_value: "italia" },
  {
    dimension: "distribuidor",
    display_value: "ZONA SUL",
    normalized_value: "zona sul",
    match_values: ["supermercado zona sul", "importador zona sul"],
  },
  { dimension: "doc", display_value: "BRUNELLO", normalized_value: "brunello" },
  { dimension: "doc", display_value: "BAROLO", normalized_value: "barolo" },
  { dimension: "produtor", display_value: "CONCHA Y TORO", normalized_value: "concha y toro" },
];

describe("Brasil Importação entity catalog", () => {
  it("defines all six source dimensions and service-role-only refresh", () => {
    const migration = readFileSync(
      new URL("../../../../supabase/migrations/v170_market_ai_brasil_imports_entity_catalog.sql", import.meta.url),
      "utf8",
    );
    for (const physicalColumn of [
      '"PAIS ORIGEM"', '"PROVÁVEL DISTRIBUIDOR"', '"REGIAO"',
      '"DOC"', '"MARCA RELATORIO"', '"MARCA COMPLETA"',
    ]) {
      expect(migration).toContain(physicalColumn);
    }
    expect(migration).toContain("market_ai_brasil_imports_entity_aliases");
    expect(migration).toContain("REVOKE ALL ON FUNCTION refresh_market_ai_brasil_imports_entity_catalog() FROM PUBLIC");
    expect(migration).toContain("SELECT refresh_market_ai_brasil_imports_entity_catalog()");
  });

  it("normalizes accents, punctuation and whitespace", () => {
    expect(normalizeBrasilImportsEntityTerm("  ITÁLIA—Sul! ")).toBe("italia sul");
  });

  it("canonicalizes aliases without changing their dimension", () => {
    expect(resolveBrasilImportsEntityFilter(
      { dim: "importador", val: "Supermercado Zona-Sul" },
      terms,
    )).toEqual({ dim: "distribuidor", val: "ZONA SUL" });
  });

  it("corrects a unique high-confidence spelling variation", () => {
    expect(brasilImportsEntitySimilarity("Brunelo", "Brunello")).toBeGreaterThanOrEqual(0.87);
    expect(resolveBrasilImportsEntityFilter(
      { dim: "doc", val: "Brunelo" },
      terms,
    )).toEqual({ dim: "doc", val: "BRUNELLO" });
  });

  it("does not guess short or uncertain values", () => {
    expect(resolveBrasilImportsEntityFilter(
      { dim: "doc", val: "Bar" },
      terms,
    )).toEqual({ dim: "doc", val: "Bar" });
  });

  it("canonicalizes regular and OR filters while preserving the intent", () => {
    expect(applyBrasilImportsEntityCatalog({
      action: "ranking",
      dimension: "doc",
      filters: [
        { dim: "pais_origem", val: "Itália" },
        { dim: "distribuidor", val: "importador zona sul" },
      ],
      or_filters: [{ dim: "doc", val: "Brunelo" }],
    }, terms)).toMatchObject({
      action: "ranking",
      dimension: "doc",
      filters: [
        { dim: "pais_origem", val: "ITALIA" },
        { dim: "distribuidor", val: "ZONA SUL" },
      ],
      or_filters: [{ dim: "doc", val: "BRUNELLO" }],
    });
  });
});
