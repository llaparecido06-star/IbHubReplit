import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  applyBrasilImportsEntityCatalog,
  applyConfirmedBrasilImportsQuestionMatches,
  brasilImportsEntitySimilarity,
  normalizeBrasilImportsEntityTerm,
  resolveBrasilImportsEntityFilter,
  resolveBrasilImportsQuestionAgainstCatalog,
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
  { dimension: "distribuidor", display_value: "VCT", normalized_value: "vct" },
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

  it("corrects a misspelled producer after its role is identified", () => {
    expect(resolveBrasilImportsEntityFilter(
      { dim: "produtor", val: "Conha y toro" },
      terms,
    )).toEqual({ dim: "produtor", val: "CONCHA Y TORO" });
  });

  it("does not guess short or uncertain values", () => {
    expect(resolveBrasilImportsEntityFilter(
      { dim: "doc", val: "Bar" },
      terms,
    )).toEqual({ dim: "doc", val: "Bar" });
  });

  it("canonicalizes a unique commercial name with a trailing country qualifier", () => {
    expect(resolveBrasilImportsEntityFilter(
      { dim: "distribuidor", val: "VCT Brasil" },
      terms,
    )).toEqual({ dim: "distribuidor", val: "VCT" });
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

  it("does not turn a single catalog producer into an AND restriction on two explicit alternatives", () => {
    const resolution = resolveBrasilImportsQuestionAgainstCatalog(
      "Quais os rótulos do produtor CONCHA Y TORO ou GRUPO FAYAT?",
      [...terms, { dimension: "rotulo", display_value: "CONCHA Y TORO", normalized_value: "concha y toro" }],
    );
    const intent = applyConfirmedBrasilImportsQuestionMatches({
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      or_filters: [
        { dim: "produtor", val: "CONCHA Y TORO" },
        { dim: "produtor", val: "GRUPO FAYAT" },
      ],
    }, resolution);
    expect(intent.filters).toEqual([{ dim: "pais_origem", val: "CHILE" }]);
    expect(intent.or_filters).toHaveLength(2);
  });

  it("finds confirmed aliases in the question before model interpretation", () => {
    const resolution = resolveBrasilImportsQuestionAgainstCatalog(
      "Evolução dos DOCs da Itália do supermercado Zona Sul",
      terms,
    );
    expect(resolution.matches).toEqual([
      expect.objectContaining({
        dimension: "distribuidor",
        display_value: "ZONA SUL",
      }),
      expect.objectContaining({
        dimension: "pais_origem",
        display_value: "ITALIA",
      }),
    ]);
    expect(resolution.prompt_context).toContain("FATOS CONFIRMADOS NO CATÁLOGO");
  });

  it("restores confirmed filters if the model changes their dimensions", () => {
    const resolution = resolveBrasilImportsQuestionAgainstCatalog(
      "DOCs da Itália do importador Zona Sul",
      terms,
    );
    expect(applyConfirmedBrasilImportsQuestionMatches({
      action: "ranking",
      dimension: "doc",
      filters: [
        { dim: "pais_origem", val: "FRANCA" },
        { dim: "produtor", val: "ZONA SUL" },
      ],
    }, resolution).filters).toEqual([
      { dim: "pais_origem", val: "ITALIA" },
      { dim: "distribuidor", val: "ZONA SUL" },
    ]);
  });

  it("does not scan commercial names without a dimension cue", () => {
    expect(resolveBrasilImportsQuestionAgainstCatalog(
      "Quero saber mais sobre Concha y Toro",
      terms,
    ).matches).toEqual([]);
  });
});
