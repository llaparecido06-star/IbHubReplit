import { describe, expect, it } from "vitest";
import {
  applyBrasilImportsGeographyCatalog,
  applyBrasilImportsGeographyChoice,
  inferBrasilImportsGeographyChoice,
  normalizeBrasilImportsGeographyTerm,
  replaceStaleBrasilImportsGeographyOnFollowUp,
  resolveBrasilImportsGeographyTerms,
  type BrasilImportsGeographyCatalogTerm,
} from "../lib/marketAiGeoCatalog.js";
import { validateMarketQueryIntent, type RawMarketQueryIntent } from "../lib/marketAiIntent.js";

const terms: BrasilImportsGeographyCatalogTerm[] = [
  { dimension: "regiao", display_value: "Bourgogne", normalized_value: "bourgogne" },
  { dimension: "regiao", display_value: "Bordeaux", normalized_value: "bordeaux" },
  { dimension: "regiao", display_value: "Languedoc", normalized_value: "languedoc" },
  { dimension: "doc", display_value: "Chablis", normalized_value: "chablis" },
  { dimension: "doc", display_value: "Petit Chablis", normalized_value: "petit chablis" },
  { dimension: "regiao", display_value: "Alentejo", normalized_value: "alentejo" },
  { dimension: "regiao", display_value: "Toscana", normalized_value: "toscana" },
  { dimension: "doc", display_value: "Brunello", normalized_value: "brunello" },
  { dimension: "regiao", display_value: "Valpolicella", normalized_value: "valpolicella" },
  { dimension: "doc", display_value: "Valpolicella", normalized_value: "valpolicella" },
];

const ranking = (filters: Array<{ dim: string; val: string }> = []): RawMarketQueryIntent => ({
  action: "ranking",
  dimension: "rotulo",
  filters,
  rank_by: "value",
  confidence: 1,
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

  it("keeps Bordeaux in REGIAO and never relabels it as DOC", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "doc", val: "BORDEAUX" }]),
      "Ranking de rótulos de Bordeaux",
      terms,
    );
    expect(resolved.status).toBe("ready");
    expect(resolved.intent.filters).toEqual([{ dim: "regiao", val: "Bordeaux" }]);
  });

  it("uses a named REGIAO only as a scope when the user requests labels", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "regiao", val: "LANGUEDOC" }]),
      "Quais os rótulos da região de Languedoc?",
      terms,
    );

    expect(resolved.status).toBe("ready");
    expect(resolved.intent).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "regiao", val: "Languedoc" }],
    });
    expect(validateMarketQueryIntent(resolved.intent, "market_brasil_imports").status).toBe("ready");
  });

  it("uses a named DOC only as a scope when the user requests labels", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "doc", val: "CHABLIS" }]),
      "Quais os rótulos do DOC Chablis?",
      terms,
    );

    expect(resolved.status).toBe("ready");
    expect(resolved.intent).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "doc", val: "Chablis" }],
    });
  });

  it.each([
    ["quais as DOC da Toscana?", "doc"],
    ["quais os tipos de vinho da Toscana?", "tipo"],
    ["Ranquear os principais DOC da região da Toscana", "doc"],
  ])("ranks DOC within a recognized Região for: %s", (question, mistakenFilterDimension) => {
    const resolved = applyBrasilImportsGeographyCatalog(
      {
        action: "ranking",
        dimension: mistakenFilterDimension,
        dimensions: [mistakenFilterDimension],
        filters: [{ dim: mistakenFilterDimension, val: "TOSCANA" }],
        rank_by: "value",
        confidence: 1,
      },
      question,
      terms,
    );

    expect(resolved.status).toBe("ready");
    expect(resolved.intent).toMatchObject({
      action: "ranking",
      dimension: "doc",
      dimensions: ["doc"],
      filters: [{ dim: "regiao", val: "Toscana" }],
    });
    expect(validateMarketQueryIntent(resolved.intent, "market_brasil_imports").status).toBe("ready");
  });

  it.each([
    ["Em quais regiões aparecem vinhos do DOC Brunello?", "Brunello"],
    ["Quais as principais regiões do DOC Brunello?", "Brunello"],
  ])("ranks Região within a recognized DOC for: %s", (question, doc) => {
    const resolved = applyBrasilImportsGeographyCatalog(
      {
        action: "ranking",
        dimension: "regiao",
        dimensions: ["regiao"],
        filters: [{ dim: "regiao", val: doc.toUpperCase() }],
        rank_by: "value",
        confidence: 1,
      },
      question,
      terms,
    );

    expect(resolved.status).toBe("ready");
    expect(resolved.intent).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [{ dim: "doc", val: doc }],
    });
    expect(validateMarketQueryIntent(resolved.intent, "market_brasil_imports").status).toBe("ready");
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

  it("uses the user's free geography choice instead of the model's initial axis", () => {
    const options = inferBrasilImportsGeographyChoice(
      ranking([{ dim: "doc", val: "Valpolicella" }]),
      "Top rótulos de Valpolicella",
    );
    expect(options.map(option => option.dimension)).toEqual(["regiao", "doc"]);

    const selected = applyBrasilImportsGeographyChoice(
      ranking([{ dim: "doc", val: "Valpolicella" }]),
      "Top rótulos de Valpolicella",
      options[0],
    );
    expect(selected).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "regiao", val: "Valpolicella" }],
    });
    expect(selected.remove_filter_dimensions).toContain("doc");
    expect(validateMarketQueryIntent(selected, "market_brasil_imports").status).toBe("ready");
  });

  it("does not ask again when the user already said Região or DOC", () => {
    expect(inferBrasilImportsGeographyChoice(
      ranking([{ dim: "regiao", val: "Languedoc" }]),
      "Top rótulos da região de Languedoc",
    )).toEqual([]);
  });

  it("replaces a stale geographic scope on a short follow-up", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      ranking([
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "doc", val: "BORDEAUX" },
      ]),
      "E do Alentejo?",
      terms,
    );
    expect(resolved.intent.filters).toEqual([
      { dim: "pais_origem", val: "PORTUGAL" },
      { dim: "regiao", val: "Alentejo" },
    ]);
  });

  it("does not turn TORO inside the producer Concha y Toro into a region filter", () => {
    const resolved = applyBrasilImportsGeographyCatalog(
      {
        action: "ranking",
        dimension: "distribuidor",
        filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
      },
      "Quais os importadores da Concha y Toro?",
      [{ dimension: "regiao", display_value: "TORO", normalized_value: "toro" }],
    );

    expect(resolved.status).toBe("none");
    expect(resolved.intent.filters).toEqual([
      { dim: "produtor", val: "CONCHA Y TORO" },
    ]);
  });

  it("clears the other geographic axis before the catalog migration is available", () => {
    const resolved = replaceStaleBrasilImportsGeographyOnFollowUp(
      ranking([
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "doc", val: "BORDEAUX" },
        { dim: "regiao", val: "Alentejo" },
      ]),
      ranking([{ dim: "regiao", val: "Alentejo" }]),
      "E do Alentejo?",
    );
    expect(resolved.filters).toEqual([
      { dim: "pais_origem", val: "PORTUGAL" },
      { dim: "regiao", val: "Alentejo" },
    ]);
  });
});