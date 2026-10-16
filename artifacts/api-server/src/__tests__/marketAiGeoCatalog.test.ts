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
  it.each([
    ["Bordeaux", "regiao"], ["Bourgogne", "regiao"], ["Toscana", "regiao"], ["Chablis", "doc"],
  ] as const)("repairs a geography-shaped producer using the physical %s catalog entry", (place, dimension) => {
    const input = ranking([
      { dim: "produtor", val: `REGIÃO DE ${place}` },
      { dim: "distribuidor", val: "CASA FLORA" }, { dim: "pais_origem", val: "FRANÇA" },
    ]);
    const original = JSON.stringify(input);
    const resolved = applyBrasilImportsGeographyCatalog(input,
      `Quais os distribuidores da região de ${place}?`, terms, []);
    expect(resolved.status).toBe("ready");
    expect(resolved.intent.dimension).toBe("distribuidor");
    expect(resolved.intent.filters).toEqual(expect.arrayContaining([
      { dim: dimension, val: place }, { dim: "distribuidor", val: "CASA FLORA" },
      { dim: "pais_origem", val: "FRANÇA" },
    ]));
    expect(resolved.intent.filters?.some(filter => filter.dim === "produtor")).toBe(false);
    expect(JSON.stringify(input)).toBe(original);
  });
  it("corrects a bare producer hallucination in an explicitly geographical question", () => {
    const result = applyBrasilImportsGeographyCatalog(ranking([{ dim: "produtor", val: "BORDEAUX" }]),
      "Quais distribuidores da região de Bordeaux?", terms, []);
    expect(result.intent.filters).toEqual([{ dim: "regiao", val: "Bordeaux" }]);
  });
  it("uses commercial catalog evidence for a bare ambiguous company name", () => {
    const input = ranking([{ dim: "produtor", val: "BORDEAUX" }]);
    const question = "Quais distribuidores de Bordeaux?";
    expect(applyBrasilImportsGeographyCatalog(input, question, terms, [{
      dimension: "produtor", display_value: "BORDEAUX", normalized_value: "bordeaux",
    }]).intent.filters).toEqual(input.filters);
    expect(applyBrasilImportsGeographyCatalog(input, question, terms, []).intent.filters)
      .toEqual([{ dim: "regiao", val: "Bordeaux" }]);
  });
  it("keeps a legitimate producer containing a place, while also applying an explicit region", () => {
    const result = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "produtor", val: "BORDEAUX TRADING" }, { dim: "distribuidor", val: "CASA FLORA" }]),
      "Quais rótulos do produtor Bordeaux Trading importados pelo distribuidor Casa Flora da região de Bordeaux?",
      terms, [],
    );
    expect(result.intent.filters).toEqual([
      { dim: "produtor", val: "BORDEAUX TRADING" }, { dim: "distribuidor", val: "CASA FLORA" },
      { dim: "regiao", val: "Bordeaux" },
    ]);
  });
  it("uses the requested output role instead of a different commercial role mentioned as a filter", () => {
    const result = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "distribuidor", val: "CASA FLORA" }]),
      "Quais os produtores do distribuidor Casa Flora da região de Bordeaux?", terms, [],
    );
    expect(result.intent.dimension).toBe("produtor");
    expect(result.intent.filters).toEqual([
      { dim: "distribuidor", val: "CASA FLORA" }, { dim: "regiao", val: "Bordeaux" },
    ]);
  });
  it("preserves an explicitly named producer even when its full name is a geographic phrase", () => {
    const result = applyBrasilImportsGeographyCatalog(
      ranking([{ dim: "produtor", val: "REGIÃO DE BORDEAUX" }]),
      "Quais rótulos do produtor Região de Bordeaux?", terms, [],
    );
    expect(result.intent.filters).toContainEqual({ dim: "produtor", val: "REGIÃO DE BORDEAUX" });
  });
  it("replaces a revised region while preserving actors, period, metric and the original object", () => {
    const input = { ...ranking([
      { dim: "produtor", val: "DOMAINE EXEMPLO" }, { dim: "distribuidor", val: "CASA FLORA" },
      { dim: "regiao", val: "Bordeaux" },
    ]), ano: 2025, rank_by: "volume" as const };
    const original = JSON.stringify(input);
    const result = applyBrasilImportsGeographyCatalog(input, "Troque a região para Bourgogne", terms, []);
    expect(result.intent).toMatchObject({ ano: 2025, rank_by: "volume" });
    expect(result.intent.filters).toEqual([
      { dim: "produtor", val: "DOMAINE EXEMPLO" }, { dim: "distribuidor", val: "CASA FLORA" },
      { dim: "regiao", val: "Bourgogne" },
    ]);
    expect(JSON.stringify(input)).toBe(original);
  });
  it("honors an explicit physical axis for names present as both region and DOC", () => {
    for (const [cue, dimension] of [["região", "regiao"], ["DOC", "doc"]] as const) {
      const result = applyBrasilImportsGeographyCatalog(
        ranking([{ dim: "produtor", val: "VALPOLICELLA" }]), `Rótulos da ${cue} Valpolicella`, terms, [],
      );
      expect(result.status).toBe("ready");
      expect(result.intent.filters).toEqual([{ dim: dimension, val: "Valpolicella" }]);
    }
  });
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