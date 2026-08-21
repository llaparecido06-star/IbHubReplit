import { describe, expect, it } from "vitest";
import {
  applyBrasilImportsGeographyCatalog,
  normalizeBrasilImportsGeographyTerm,
  resolveBrasilImportsGeographyTerms,
  type BrasilImportsGeographyCatalogTerm,
} from "../lib/marketAiGeoCatalog.js";
import type { RawMarketQueryIntent } from "../lib/marketAiIntent.js";

const terms: BrasilImportsGeographyCatalogTerm[] = [
  { dimension: "regiao", display_value: "Bourgogne", normalized_value: "bourgogne" },
  { dimension: "doc", display_value: "Chablis", normalized_value: "chablis" },
  { dimension: "doc", display_value: "Petit Chablis", normalized_value: "petit chablis" },
  { dimension: "regiao", display_value: "Valpolicella", normalized_value: "valpolicella" },
  { dimension: "doc", display_value: "Valpolicella", normalized_value: "valpolicella" },
];

const ranking = (filters: Array<{ dim: string; val: string }> = []): RawMarketQueryIntent => ({
  action: "ranking",
  dimension: "rotulo",
  filters,
  rank_by: "value",
});

describe("Brasil Importação geography catalog", () => {
  it("normalizes accents and punctuation identically to catalog lookup", () => {
    expect(normalizeBrasilImportsGeographyTerm("  Château—Chablis! ")).toBe("chateau chablis");
  });

  it("keeps REGIAO and DOC as independent real dimensions", () => {
    expect(resolveBrasilImportsGeographyTerms("Top rótulos de Petit Chablis", terms))
      .toEqual([{ dimension: "doc", display_value: "Petit Chablis", normalized_value: "petit chablis" }]);
  });

  it("replaces the legacy sub-região model filter with the DOC constraint", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "subregiao", val: "CHABLIS" }]),
      "Quais rótulos de Chablis?",
      terms,
    );
    expect(resolved.status).toBe("ready");
    expect(resolved.intent.filters).toEqual([{ dim: "doc", val: "Chablis" }]);
  });

  it("asks for clarification when one real name exists in both columns", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      ranking(),
      "Top rótulos de Valpolicella",
      terms,
    );
    expect(resolved.status).toBe("ambiguous");
    expect(resolved.terms.map(term => term.dimension).sort()).toEqual(["doc", "regiao"]);
  });
});